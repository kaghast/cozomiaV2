import { ERROR_CODES } from '@cozomia/shared';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { AppException } from '../../common/http/app-exception.js';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service.js';
import { pepperedHash, randomToken, sha256 } from '../../common/security/crypto.js';
import { AccessService } from './access.service.js';

export interface ClientInfo {
  client: 'WEB' | 'MOBILE';
  userAgent?: string;
  ip?: string;
}

export interface IssuedRefresh {
  refreshToken: string;
  familyId: string;
  expiresAt: Date;
}

/** A rotated token presented again within this window is treated as a benign race (two tabs). */
const ROTATION_GRACE_MS = 10_000;

/**
 * Refresh-token sessions with rotation and reuse detection.
 * Each refresh token is single-use; using an already-rotated token outside the grace window
 * means it was copied, so the whole family (every token descended from that login) is revoked.
 */
@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async create(userId: string, info: ClientInfo, tx: Tx = this.prisma): Promise<IssuedRefresh> {
    const familyId = crypto.randomUUID();
    const now = Date.now();
    const familyExpiresAt = new Date(now + this.config.SESSION_MAX_AGE_DAYS * 86_400_000);
    return this.issue(tx, userId, familyId, familyExpiresAt, info);
  }

  async rotate(refreshToken: string, info: ClientInfo): Promise<IssuedRefresh & { userId: string }> {
    const tokenHash = sha256(refreshToken);
    const invalid = () =>
      new AppException(ERROR_CODES.TOKEN_INVALID, 'Oturumunuzun süresi doldu. Lütfen tekrar giriş yapın.', HttpStatus.UNAUTHORIZED);

    // Reuse check happens outside the rotation transaction: throwing inside it would roll the revocation back.
    const existing = await this.prisma.session.findUnique({ where: { refreshTokenHash: tokenHash } });
    if (!existing || existing.revokedAt) throw invalid();
    if (existing.rotatedAt) {
      if (Date.now() - existing.rotatedAt.getTime() > ROTATION_GRACE_MS) {
        await this.revokeFamily(existing.familyId, 'REFRESH_REUSE');
        throw new AppException(ERROR_CODES.SESSION_REVOKED, 'Güvenlik nedeniyle oturumunuz sonlandırıldı. Lütfen tekrar giriş yapın.', HttpStatus.UNAUTHORIZED);
      }
      throw invalid();
    }

    return this.prisma.$transaction(async (tx) => {
      const current = await tx.session.findUnique({ where: { refreshTokenHash: tokenHash } });
      if (!current || current.revokedAt || current.rotatedAt) throw invalid();

      const now = new Date();
      if (current.expiresAt <= now || current.familyExpiresAt <= now) throw invalid();

      // Conditional update makes concurrent rotations of the same token mutually exclusive.
      const claimed = await tx.session.updateMany({
        where: { id: current.id, rotatedAt: null, revokedAt: null },
        data: { rotatedAt: now, lastUsedAt: now },
      });
      if (claimed.count !== 1) throw invalid();

      const issued = await this.issue(tx, current.userId, current.familyId, current.familyExpiresAt, info);
      return { ...issued, userId: current.userId };
    });
  }

  /** Revoke the family a refresh token belongs to (logout). Unknown tokens are ignored. */
  async revokeByToken(refreshToken: string): Promise<void> {
    const s = await this.prisma.session.findUnique({ where: { refreshTokenHash: sha256(refreshToken) } });
    if (s) await this.revokeFamily(s.familyId, 'LOGOUT');
  }

  async revokeFamily(familyId: string, reason: string): Promise<void> {
    await this.prisma.$transaction((tx) => this.revokeFamilyTx(tx, familyId, reason));
  }

  async revokeAllForUser(userId: string, reason: string, exceptFamilyId?: string, tx: Tx = this.prisma) {
    await tx.session.updateMany({
      where: { userId, revokedAt: null, ...(exceptFamilyId ? { familyId: { not: exceptFamilyId } } : {}) },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
    this.access.invalidateUser(userId);
  }

  /** Active logins: the live (unrotated, unrevoked, unexpired) token of each family. */
  async listActive(userId: string) {
    return this.prisma.session.findMany({
      where: { userId, revokedAt: null, rotatedAt: null, expiresAt: { gt: new Date() } },
      select: { familyId: true, client: true, userAgent: true, createdAt: true, lastUsedAt: true, expiresAt: true },
      orderBy: { lastUsedAt: 'desc' },
    });
  }

  async isFamilyActive(familyId: string): Promise<boolean> {
    const live = await this.prisma.session.findFirst({
      where: { familyId, revokedAt: null, familyExpiresAt: { gt: new Date() } },
      select: { id: true },
    });
    return Boolean(live);
  }

  private async revokeFamilyTx(tx: Tx, familyId: string, reason: string) {
    const rows = await tx.session.findMany({ where: { familyId }, select: { userId: true }, take: 1 });
    await tx.session.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
    if (rows[0]) this.access.invalidateUser(rows[0].userId);
  }

  private async issue(tx: Tx, userId: string, familyId: string, familyExpiresAt: Date, info: ClientInfo): Promise<IssuedRefresh> {
    const refreshToken = randomToken(32);
    const slidingExpiry = new Date(Date.now() + this.config.REFRESH_TOKEN_TTL_DAYS * 86_400_000);
    const expiresAt = slidingExpiry < familyExpiresAt ? slidingExpiry : familyExpiresAt;
    await tx.session.create({
      data: {
        userId,
        familyId,
        refreshTokenHash: sha256(refreshToken),
        client: info.client,
        userAgent: info.userAgent?.slice(0, 512),
        ipHash: info.ip ? pepperedHash(info.ip, this.config.HASH_PEPPER) : undefined,
        expiresAt,
        familyExpiresAt,
      },
    });
    return { refreshToken, familyId, expiresAt };
  }
}
