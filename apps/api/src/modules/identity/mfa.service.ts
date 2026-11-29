import { ERROR_CODES, STAFF_ROLES, type SystemRole } from '@cozomia/shared';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import QRCode from 'qrcode';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { AppException } from '../../common/http/app-exception.js';
import { MailJobs } from '../../common/mail/mail.service.js';
import { mfaChangedMail } from '../../common/mail/templates.js';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service.js';
import { dataKey, decryptField, encryptField, randomToken, sha256 } from '../../common/security/crypto.js';
import {
  generateRecoveryCodes,
  generateTotpSecret,
  normalizeRecoveryCode,
  otpauthUri,
  verifyTotp,
} from '../../common/security/totp.js';
import { AuditService } from '../system/index.js';
import { AccessService } from './access.service.js';
import { PasswordService } from './password.service.js';
import { SessionService } from './session.service.js';

const CHALLENGE_TTL_MS = 5 * 60_000;
const CHALLENGE_ATTEMPTS = 5;

export interface MfaFactor {
  code?: string;
  recoveryCode?: string;
}

const invalidCode = () =>
  new AppException(ERROR_CODES.MFA_INVALID, 'Doğrulama kodu hatalı veya süresi geçmiş.', HttpStatus.UNPROCESSABLE_ENTITY, [
    { path: 'code', message: 'Doğrulama kodu hatalı veya süresi geçmiş.' },
  ]);

export const isStaffRole = (roles: readonly SystemRole[]) => roles.some((r) => STAFF_ROLES.includes(r));

/**
 * Two-step verification with an authenticator app (TOTP) plus ten one-time recovery codes
 * (ADR-036). The secret is stored encrypted; codes are single-use (last accepted time step is
 * remembered); login challenges allow five attempts within five minutes.
 */
@Injectable()
export class MfaService {
  private readonly key: Buffer;

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly sessions: SessionService,
    private readonly passwords: PasswordService,
    private readonly audit: AuditService,
    private readonly mail: MailJobs,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {
    this.key = dataKey(config);
  }

  async isEnabled(userId: string): Promise<boolean> {
    const row = await this.prisma.userMfa.findUnique({ where: { userId }, select: { enabledAt: true } });
    return Boolean(row?.enabledAt);
  }

  async status(userId: string, roles: readonly SystemRole[]) {
    const [row, left] = await Promise.all([
      this.prisma.userMfa.findUnique({ where: { userId } }),
      this.prisma.mfaRecoveryCode.count({ where: { userId, usedAt: null } }),
    ]);
    return {
      enabled: Boolean(row?.enabledAt),
      enabledAt: row?.enabledAt ?? null,
      recoveryCodesLeft: row?.enabledAt ? left : 0,
      required: this.config.staffMfaRequired && isStaffRole(roles),
    };
  }

  /** Starts (or restarts) enrolment: a fresh secret, shown once as a QR code and as text. */
  async beginSetup(userId: string, email: string) {
    if (await this.isEnabled(userId))
      throw new AppException(ERROR_CODES.CONFLICT, 'İki adımlı doğrulama zaten açık.', HttpStatus.CONFLICT);
    const secret = generateTotpSecret();
    const enc = encryptField(secret, this.key);
    await this.prisma.userMfa.upsert({
      where: { userId },
      create: { userId, secret: enc },
      update: { secret: enc, enabledAt: null, lastUsedStep: null },
    });
    const uri = otpauthUri(secret, email, this.config.MFA_ISSUER);
    const qrSvg = await QRCode.toString(uri, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
    return { secret: secret.match(/.{1,4}/g)!.join(' '), otpauthUri: uri, qrSvg };
  }

  /** Confirms enrolment with the first code; returns the recovery codes (shown once). Other sessions are signed out. */
  async enable(userId: string, currentFamilyId: string, code: string, email: string) {
    const row = await this.prisma.userMfa.findUnique({ where: { userId } });
    if (!row || row.enabledAt)
      throw new AppException(ERROR_CODES.CONFLICT, 'Önce kurulumu başlatın.', HttpStatus.CONFLICT);
    const step = verifyTotp(decryptField(row.secret, this.key), code);
    if (step === null) throw invalidCode();
    const codes = generateRecoveryCodes();
    await this.prisma.$transaction(async (tx) => {
      await tx.userMfa.update({ where: { userId }, data: { enabledAt: new Date(), lastUsedStep: step } });
      await this.replaceRecoveryCodes(tx, userId, codes);
      await this.sessions.revokeAllForUser(userId, 'MFA_ENABLED', currentFamilyId, tx);
      await this.audit.record({ actorUserId: userId, action: 'auth.mfa.enable', entityType: 'user', entityId: userId }, tx);
    });
    this.access.invalidateUser(userId);
    await this.mail.queue(mfaChangedMail(email, true));
    return { recoveryCodes: codes };
  }

  async disable(userId: string, password: string, code: string, email: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await this.passwords.verify(user.passwordHash, password)))
      throw new AppException(ERROR_CODES.INVALID_CREDENTIALS, 'Şifreniz hatalı.', HttpStatus.UNPROCESSABLE_ENTITY, [
        { path: 'password', message: 'Şifreniz hatalı.' },
      ]);
    if (!(await this.verifyFactor(userId, { code }))) throw invalidCode();
    await this.prisma.$transaction(async (tx) => {
      await tx.userMfa.delete({ where: { userId } });
      await tx.mfaRecoveryCode.deleteMany({ where: { userId } });
      await this.audit.record({ actorUserId: userId, action: 'auth.mfa.disable', entityType: 'user', entityId: userId }, tx);
    });
    this.access.invalidateUser(userId);
    await this.mail.queue(mfaChangedMail(email, false));
  }

  async regenerateRecoveryCodes(userId: string, code: string) {
    if (!(await this.isEnabled(userId)) || !(await this.verifyFactor(userId, { code }))) throw invalidCode();
    const codes = generateRecoveryCodes();
    await this.prisma.$transaction(async (tx) => {
      await this.replaceRecoveryCodes(tx, userId, codes);
      await this.audit.record({ actorUserId: userId, action: 'auth.mfa.recovery_codes', entityType: 'user', entityId: userId }, tx);
    });
    return { recoveryCodes: codes };
  }

  /** Lost device: an administrator removes the second factor; the user's sessions end and they enrol again. */
  async resetByAdmin(actorId: string, userId: string) {
    const target = await this.prisma.user.findFirst({ where: { id: userId, deletedAt: null } });
    if (!target) throw AppException.notFound('Kullanıcı bulunamadı.');
    await this.prisma.$transaction(async (tx) => {
      await tx.userMfa.deleteMany({ where: { userId } });
      await tx.mfaRecoveryCode.deleteMany({ where: { userId } });
      await this.sessions.revokeAllForUser(userId, 'MFA_RESET', undefined, tx);
      await this.audit.record({ actorUserId: actorId, action: 'auth.mfa.reset', entityType: 'user', entityId: userId }, tx);
    });
    this.access.invalidateUser(userId);
    await this.mail.queue(mfaChangedMail(target.email, false));
  }

  /** Verifies a TOTP code (single use) or consumes a recovery code. */
  async verifyFactor(userId: string, factor: MfaFactor): Promise<boolean> {
    const row = await this.prisma.userMfa.findUnique({ where: { userId } });
    if (!row?.enabledAt) return false;
    if (factor.code) {
      const step = verifyTotp(decryptField(row.secret, this.key), factor.code, { usedStep: row.lastUsedStep });
      if (step === null) return false;
      // Conditional update: two concurrent uses of the same code cannot both pass.
      const claimed = await this.prisma.userMfa.updateMany({
        where: { userId, OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: step } }] },
        data: { lastUsedStep: step },
      });
      return claimed.count === 1;
    }
    if (factor.recoveryCode) {
      const hash = sha256(normalizeRecoveryCode(factor.recoveryCode));
      const used = await this.prisma.mfaRecoveryCode.updateMany({
        where: { userId, codeHash: hash, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (used.count === 1)
        await this.audit.record({ actorUserId: userId, action: 'auth.mfa.recovery_code_used', entityType: 'user', entityId: userId });
      return used.count === 1;
    }
    return false;
  }

  // ── login challenge ──

  async createChallenge(userId: string, client: 'WEB' | 'MOBILE') {
    const token = randomToken();
    const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS);
    await this.prisma.mfaChallenge.create({ data: { userId, client, tokenHash: sha256(token), expiresAt } });
    return { challengeToken: token, expiresAt };
  }

  /** Returns the user id when the challenge is valid and the factor matches. Burns the challenge on success or after 5 failures. */
  async completeChallenge(token: string, factor: MfaFactor): Promise<string> {
    const expired = new AppException(
      ERROR_CODES.TOKEN_INVALID,
      'Doğrulama süresi doldu. Lütfen yeniden giriş yapın.',
      HttpStatus.UNAUTHORIZED,
    );
    const ch = await this.prisma.mfaChallenge.findUnique({ where: { tokenHash: sha256(token) } });
    if (!ch || ch.usedAt || ch.expiresAt <= new Date() || ch.attempts >= CHALLENGE_ATTEMPTS) throw expired;
    // Count the attempt first (atomically), so parallel guesses cannot exceed the limit.
    const counted = await this.prisma.mfaChallenge.updateMany({
      where: { id: ch.id, usedAt: null, attempts: { lt: CHALLENGE_ATTEMPTS } },
      data: { attempts: { increment: 1 } },
    });
    if (counted.count !== 1) throw expired;
    if (!(await this.verifyFactor(ch.userId, factor))) {
      if (ch.attempts + 1 >= CHALLENGE_ATTEMPTS) throw expired;
      throw invalidCode();
    }
    const claimed = await this.prisma.mfaChallenge.updateMany({ where: { id: ch.id, usedAt: null }, data: { usedAt: new Date() } });
    if (claimed.count !== 1) throw expired;
    return ch.userId;
  }

  private async replaceRecoveryCodes(tx: Tx, userId: string, codes: string[]) {
    await tx.mfaRecoveryCode.deleteMany({ where: { userId } });
    await tx.mfaRecoveryCode.createMany({
      data: codes.map((c) => ({ userId, codeHash: sha256(normalizeRecoveryCode(c)) })),
    });
  }
}
