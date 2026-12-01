import { ERROR_CODES } from '@cozomia/shared';
import {
  type ChangePasswordInput,
  type LoginInput,
  type RegisterInput,
  type ResetPasswordInput,
} from '@cozomia/validation';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { type Logger } from 'pino';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { AppException } from '../../common/http/app-exception.js';
import { LOGGER } from '../../common/logging/logger.js';
import { MailJobs } from '../../common/mail/mail.service.js';
import {
  accountExistsMail,
  passwordChangedMail,
  passwordResetMail,
  verifyEmailMail,
} from '../../common/mail/templates.js';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service.js';
import { randomToken, sha256 } from '../../common/security/crypto.js';
import { AuditService, OutboxService } from '../system/index.js';
import { AccessService } from './access.service.js';
import { type GoogleProfile } from './google-oauth.service.js';
import { type MfaFactor, MfaService } from './mfa.service.js';
import { PasswordService } from './password.service.js';
import { type ClientInfo, SessionService } from './session.service.js';
import { TokenService } from './token.service.js';

const EMAIL_VERIFY_TTL_MS = 24 * 3600_000;
const PASSWORD_RESET_TTL_MS = 30 * 60_000;

export interface IssuedTokens {
  accessToken: string;
  accessTokenExpiresAt: Date;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
}

/**
 * Account lifecycle. Responses never reveal whether an e-mail is registered:
 * register / forgot-password / resend always answer the same way and differ only in which
 * e-mail is sent to the address owner.
 */
@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly tokens: TokenService,
    private readonly access: AccessService,
    private readonly mfa: MfaService,
    private readonly mail: MailJobs,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  /** `input` is the parsed schema output (phone normalized to +90…). */
  async register(input: RegisterInput & { marketingEmailConsent: boolean }): Promise<void> {
    const existing = await this.prisma.user.findFirst({ where: { email: input.email, deletedAt: null } });
    if (existing) {
      await this.mail.queue(
        accountExistsMail(input.email, `${this.config.WEB_ORIGIN}/giris`, `${this.config.WEB_ORIGIN}/sifremi-unuttum`),
      );
      return;
    }

    const passwordHash = await this.passwords.hash(input.password);
    const policyVersion = await this.policyVersion();
    const token = randomToken();

    try {
      await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: input.email,
            passwordHash,
            status: 'PENDING',
            profile: { create: { firstName: input.firstName, lastName: input.lastName, phone: input.phone } },
            roles: { create: { role: { connect: { key: 'STUDENT' } } } },
          },
        });
        await tx.consentRecord.createMany({
          data: [
            { userId: user.id, purpose: 'PRIVACY_NOTICE_ACK', granted: true, policyVersion, source: 'REGISTRATION' },
            {
              userId: user.id,
              purpose: 'COMMUNICATION_EMAIL',
              granted: input.marketingEmailConsent,
              policyVersion,
              source: 'REGISTRATION',
            },
          ],
        });
        await this.createVerificationToken(tx, user.id, 'EMAIL_VERIFY', token, EMAIL_VERIFY_TTL_MS);
        await this.outbox.add(tx, {
          aggregateType: 'user',
          aggregateId: user.id,
          type: 'identity.user.registered',
          payload: { userId: user.id, marketingEmailConsent: input.marketingEmailConsent },
        });
      });
    } catch (err) {
      // Concurrent registration with the same address hit the partial unique index.
      if ((err as { code?: string }).code === 'P2002') return;
      throw err;
    }
    await this.mail.queue(verifyEmailMail(input.email, input.firstName, this.link('/eposta-dogrula', token)));
    await this.outbox.kick();
  }

  async verifyEmail(token: string): Promise<void> {
    const record = await this.consumeToken(token, 'EMAIL_VERIFY');
    await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUniqueOrThrow({ where: { id: record.userId } });
      if (!user.emailVerifiedAt) {
        await tx.user.update({
          where: { id: user.id },
          data: { emailVerifiedAt: new Date(), status: user.status === 'PENDING' ? 'ACTIVE' : user.status },
        });
        await this.outbox.add(tx, {
          aggregateType: 'user',
          aggregateId: user.id,
          type: 'identity.user.email_verified',
          payload: { userId: user.id },
        });
      }
    });
    this.access.invalidateUser(record.userId);
    await this.outbox.kick();
  }

  async resendVerification(email: string): Promise<void> {
    const user = await this.prisma.user.findFirst({
      where: { email, deletedAt: null, emailVerifiedAt: null },
      include: { profile: true },
    });
    if (!user) return;
    const token = randomToken();
    await this.prisma.$transaction((tx) =>
      this.createVerificationToken(tx, user.id, 'EMAIL_VERIFY', token, EMAIL_VERIFY_TTL_MS),
    );
    await this.mail.queue(verifyEmailMail(user.email, user.profile?.firstName ?? '', this.link('/eposta-dogrula', token)));
  }

  /**
   * Password step. With two-step verification on, no session is created yet: a short-lived
   * challenge is returned and `completeMfaLogin` finishes the login.
   */
  async login(
    input: LoginInput,
    info: ClientInfo,
  ): Promise<{ userId: string; tokens: IssuedTokens } | { mfaRequired: true; challengeToken: string; expiresAt: Date }> {
    const user = await this.prisma.user.findFirst({ where: { email: input.email, deletedAt: null } });
    const valid = await this.passwords.verify(user?.passwordHash, input.password);
    if (!user || !valid) {
      throw new AppException(ERROR_CODES.INVALID_CREDENTIALS, 'E-posta adresi veya şifre hatalı.', HttpStatus.UNAUTHORIZED);
    }
    if (user.status === 'SUSPENDED') {
      throw new AppException(ERROR_CODES.ACCOUNT_SUSPENDED, 'Hesabınız askıya alınmış. Lütfen bizimle iletişime geçin.', HttpStatus.FORBIDDEN);
    }
    if (!user.emailVerifiedAt) {
      throw new AppException(ERROR_CODES.EMAIL_NOT_VERIFIED, 'Giriş yapmadan önce e-posta adresinizi doğrulamanız gerekiyor.', HttpStatus.FORBIDDEN);
    }
    if (await this.mfa.isEnabled(user.id)) {
      const ch = await this.mfa.createChallenge(user.id, info.client);
      return { mfaRequired: true, ...ch };
    }
    return this.startSession(user.id, info);
  }

  /**
   * "Sign in with Google" (ADR-053): logs in the account linked to this Google identity, links it
   * to the account with the same (Google-verified) e-mail, or creates a new account. Same result
   * shape as `login`: two-step verification still applies.
   */
  async loginWithGoogle(
    profile: GoogleProfile,
    info: ClientInfo,
  ): Promise<{ userId: string; tokens: IssuedTokens; created: boolean } | { mfaRequired: true; challengeToken: string; expiresAt: Date }> {
    if (!profile.emailVerified) {
      throw new AppException(ERROR_CODES.EMAIL_NOT_VERIFIED, 'Google hesabınızın e-posta adresi doğrulanmamış.', HttpStatus.FORBIDDEN);
    }
    const key = { provider_providerAccountId: { provider: 'google', providerAccountId: profile.subject } };
    let created = false;
    let user = (await this.prisma.oAuthAccount.findUnique({ where: key, include: { user: true } }))?.user ?? null;
    if (user?.deletedAt) user = null;

    if (!user) {
      const existing = await this.prisma.user.findFirst({ where: { email: profile.email, deletedAt: null } });
      if (existing) {
        user = await this.linkGoogle(existing, profile);
      } else {
        try {
          user = await this.createFromGoogle(profile);
          created = true;
        } catch (err) {
          // A parallel round trip created it first: use that account.
          if ((err as { code?: string }).code !== 'P2002') throw err;
          user = (await this.prisma.oAuthAccount.findUnique({ where: key, include: { user: true } }))?.user ?? null;
          if (!user) throw err;
        }
        await this.outbox.kick();
      }
    }

    if (user.status === 'SUSPENDED') {
      throw new AppException(ERROR_CODES.ACCOUNT_SUSPENDED, 'Hesabınız askıya alınmış. Lütfen bizimle iletişime geçin.', HttpStatus.FORBIDDEN);
    }
    if (await this.mfa.isEnabled(user.id)) {
      const ch = await this.mfa.createChallenge(user.id, info.client);
      return { mfaRequired: true, ...ch };
    }
    return { ...(await this.startSession(user.id, info)), created };
  }

  /**
   * Links Google to an existing account with the same address. Google has verified the address,
   * so an account still waiting for e-mail verification becomes active — and its password is
   * dropped and its sessions ended, because whoever registered it never proved they own the
   * address (pre-hijacking defence). They can set a new password with "Şifremi unuttum".
   */
  private async linkGoogle(existing: { id: string; emailVerifiedAt: Date | null; status: string }, profile: GoogleProfile) {
    const unverified = !existing.emailVerifiedAt;
    const user = await this.prisma.$transaction(async (tx) => {
      await tx.oAuthAccount.create({ data: { userId: existing.id, provider: 'google', providerAccountId: profile.subject } });
      const updated = unverified
        ? await tx.user.update({
            where: { id: existing.id },
            data: { emailVerifiedAt: new Date(), passwordHash: null, status: existing.status === 'PENDING' ? 'ACTIVE' : undefined },
          })
        : await tx.user.findUniqueOrThrow({ where: { id: existing.id } });
      if (unverified) {
        await this.sessions.revokeAllForUser(existing.id, 'OAUTH_LINK_UNVERIFIED', undefined, tx);
        await tx.verificationToken.updateMany({ where: { userId: existing.id, usedAt: null }, data: { usedAt: new Date() } });
        await this.outbox.add(tx, { aggregateType: 'user', aggregateId: existing.id, type: 'identity.user.email_verified', payload: { userId: existing.id } });
      }
      await this.audit.record(
        { actorUserId: existing.id, action: 'auth.oauth.link', entityType: 'user', entityId: existing.id, after: { provider: 'google', verifiedByProvider: unverified } },
        tx,
      );
      return updated;
    });
    this.access.invalidateUser(user.id);
    if (unverified) await this.outbox.kick();
    return user;
  }

  /**
   * New account from a Google identity: active and verified, no password. The sign-up page states
   * that continuing with Google acknowledges the privacy notice; marketing e-mail stays off
   * until the user opts in.
   */
  private async createFromGoogle(profile: GoogleProfile) {
    const policyVersion = await this.policyVersion();
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: profile.email,
          passwordHash: null,
          status: 'ACTIVE',
          emailVerifiedAt: new Date(),
          profile: { create: { firstName: profile.firstName, lastName: profile.lastName } },
          roles: { create: { role: { connect: { key: 'STUDENT' } } } },
          oauthAccounts: { create: { provider: 'google', providerAccountId: profile.subject } },
        },
      });
      await tx.consentRecord.createMany({
        data: [
          { userId: user.id, purpose: 'PRIVACY_NOTICE_ACK', granted: true, policyVersion, source: 'REGISTRATION' },
          { userId: user.id, purpose: 'COMMUNICATION_EMAIL', granted: false, policyVersion, source: 'REGISTRATION' },
        ],
      });
      await this.audit.record({ actorUserId: user.id, action: 'auth.oauth.register', entityType: 'user', entityId: user.id, after: { provider: 'google' } }, tx);
      await this.outbox.add(tx, { aggregateType: 'user', aggregateId: user.id, type: 'identity.user.registered', payload: { userId: user.id, marketingEmailConsent: false } });
      await this.outbox.add(tx, { aggregateType: 'user', aggregateId: user.id, type: 'identity.user.email_verified', payload: { userId: user.id } });
      return user;
    });
  }

  async completeMfaLogin(challengeToken: string, factor: MfaFactor, info: ClientInfo) {
    const userId = await this.mfa.completeChallenge(challengeToken, factor);
    const ctx = await this.access.forUser(userId);
    if (!ctx || ctx.status === 'SUSPENDED') throw AppException.unauthenticated();
    return this.startSession(userId, info);
  }

  private async startSession(userId: string, info: ClientInfo): Promise<{ userId: string; tokens: IssuedTokens }> {
    const user = { id: userId };
    const refresh = await this.prisma.$transaction(async (tx) => {
      const issued = await this.sessions.create(user.id, info, tx);
      await tx.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
      await this.outbox.add(tx, {
        aggregateType: 'user',
        aggregateId: user.id,
        type: 'identity.user.logged_in',
        payload: { userId: user.id, client: info.client },
      });
      return issued;
    });
    void this.outbox.kick().catch((err: unknown) => this.logger.warn({ err }, 'outbox kick failed'));
    return { userId: user.id, tokens: await this.withAccess(user.id, refresh) };
  }

  async refresh(refreshToken: string, info: ClientInfo): Promise<IssuedTokens> {
    const rotated = await this.sessions.rotate(refreshToken, info);
    const ctx = await this.access.forUser(rotated.userId);
    if (!ctx || ctx.status === 'SUSPENDED') {
      await this.sessions.revokeFamily(rotated.familyId, 'USER_INACTIVE');
      throw AppException.unauthenticated();
    }
    return this.withAccess(rotated.userId, rotated);
  }

  async logout(refreshToken: string | undefined, familyId?: string, userId?: string): Promise<void> {
    if (refreshToken) await this.sessions.revokeByToken(refreshToken);
    else if (familyId) await this.sessions.revokeFamily(familyId, 'LOGOUT');
    if (userId) {
      await this.outbox.add(this.prisma, { aggregateType: 'user', aggregateId: userId, type: 'identity.user.logged_out', payload: { userId } });
      void this.outbox.kick().catch(() => undefined);
    }
  }

  async forgotPassword(email: string): Promise<void> {
    const user = await this.prisma.user.findFirst({ where: { email, deletedAt: null } });
    if (!user || user.status === 'SUSPENDED') return;
    const token = randomToken();
    await this.prisma.$transaction((tx) =>
      this.createVerificationToken(tx, user.id, 'PASSWORD_RESET', token, PASSWORD_RESET_TTL_MS),
    );
    await this.mail.queue(passwordResetMail(user.email, this.link('/sifre-sifirla', token)));
  }

  async resetPassword(input: ResetPasswordInput): Promise<void> {
    const record = await this.consumeToken(input.token, 'PASSWORD_RESET');
    const passwordHash = await this.passwords.hash(input.password);
    const user = await this.prisma.$transaction(async (tx) => {
      const current = await tx.user.findUniqueOrThrow({ where: { id: record.userId } });
      const updated = await tx.user.update({
        where: { id: current.id },
        data: {
          passwordHash,
          // Following the e-mailed link proves ownership of the address.
          emailVerifiedAt: current.emailVerifiedAt ?? new Date(),
          status: current.status === 'PENDING' ? 'ACTIVE' : current.status,
        },
      });
      await this.sessions.revokeAllForUser(current.id, 'PASSWORD_RESET', undefined, tx);
      await this.audit.record({ actorUserId: current.id, action: 'auth.password.reset', entityType: 'user', entityId: current.id }, tx);
      await this.outbox.add(tx, { aggregateType: 'user', aggregateId: current.id, type: 'identity.user.password_reset', payload: { userId: current.id } });
      return updated;
    });
    this.access.invalidateUser(user.id);
    await this.mail.queue(passwordChangedMail(user.email));
    await this.outbox.kick();
  }

  async changePassword(userId: string, currentFamilyId: string, input: ChangePasswordInput): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await this.passwords.verify(user.passwordHash, input.currentPassword))) {
      throw new AppException(ERROR_CODES.INVALID_CREDENTIALS, 'Mevcut şifreniz hatalı.', HttpStatus.UNPROCESSABLE_ENTITY, [
        { path: 'currentPassword', message: 'Mevcut şifreniz hatalı.' },
      ]);
    }
    const passwordHash = await this.passwords.hash(input.newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { passwordHash } });
      await this.sessions.revokeAllForUser(userId, 'PASSWORD_CHANGE', currentFamilyId, tx);
      await this.audit.record({ actorUserId: userId, action: 'auth.password.change', entityType: 'user', entityId: userId }, tx);
    });
    await this.mail.queue(passwordChangedMail(user.email));
  }

  private async withAccess(userId: string, refresh: { refreshToken: string; familyId: string; expiresAt: Date }): Promise<IssuedTokens> {
    const access = await this.tokens.signAccess({ sub: userId, sid: refresh.familyId });
    return {
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt,
      refreshToken: refresh.refreshToken,
      refreshTokenExpiresAt: refresh.expiresAt,
    };
  }

  private async createVerificationToken(
    tx: Tx,
    userId: string,
    purpose: 'EMAIL_VERIFY' | 'PASSWORD_RESET',
    token: string,
    ttlMs: number,
  ) {
    // Only the newest link of each purpose stays valid.
    await tx.verificationToken.updateMany({ where: { userId, purpose, usedAt: null }, data: { usedAt: new Date() } });
    await tx.verificationToken.create({
      data: { userId, purpose, tokenHash: sha256(token), expiresAt: new Date(Date.now() + ttlMs) },
    });
  }

  /** Single-use: the conditional update guarantees two concurrent uses cannot both succeed. */
  private async consumeToken(token: string, purpose: 'EMAIL_VERIFY' | 'PASSWORD_RESET') {
    const invalid = new AppException(
      ERROR_CODES.TOKEN_INVALID,
      'Bağlantı geçersiz veya süresi dolmuş. Lütfen yeni bir bağlantı isteyin.',
      HttpStatus.BAD_REQUEST,
    );
    const record = await this.prisma.verificationToken.findUnique({ where: { tokenHash: sha256(token) } });
    if (!record || record.purpose !== purpose || record.usedAt || record.expiresAt <= new Date()) throw invalid;
    const claimed = await this.prisma.verificationToken.updateMany({
      where: { id: record.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (claimed.count !== 1) throw invalid;
    return record;
  }

  private link(path: string, token: string) {
    return `${this.config.WEB_ORIGIN}${path}?token=${encodeURIComponent(token)}`;
  }

  private async policyVersion(): Promise<string> {
    const s = await this.prisma.setting.findUnique({ where: { key: 'privacy.policyVersion' } });
    return typeof s?.value === 'string' ? s.value : 'unversioned';
  }
}
