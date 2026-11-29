import { type PermissionKey, type SystemRole } from '@cozomia/shared';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service.js';

export interface AccessContext {
  userId: string;
  email: string;
  status: 'PENDING' | 'ACTIVE' | 'SUSPENDED';
  roles: SystemRole[];
  permissions: ReadonlySet<PermissionKey>;
  isSuperAdmin: boolean;
  /** Two-step verification is on. */
  mfaEnabled: boolean;
}

const TTL_MS = 30_000;

/**
 * Resolves a user's current roles, permissions and status from the database.
 * Cached per process for 30 s and invalidated locally on changes; with several api replicas
 * a role change propagates within the TTL. (Redis pub/sub invalidation is listed as debt.)
 */
@Injectable()
export class AccessService {
  private readonly cache = new Map<string, { at: number; ctx: AccessContext | null }>();

  constructor(private readonly prisma: PrismaService) {}

  async forUser(userId: string): Promise<AccessContext | null> {
    const hit = this.cache.get(userId);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.ctx;

    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: {
        id: true,
        email: true,
        status: true,
        mfa: { select: { enabledAt: true } },
        roles: {
          select: {
            role: { select: { key: true, permissions: { select: { permission: { select: { key: true } } } } } },
          },
        },
      },
    });
    const ctx: AccessContext | null = user
      ? {
          userId: user.id,
          email: user.email,
          status: user.status,
          roles: user.roles.map((r) => r.role.key as SystemRole),
          permissions: new Set(
            user.roles.flatMap((r) => r.role.permissions.map((p) => p.permission.key as PermissionKey)),
          ),
          isSuperAdmin: user.roles.some((r) => r.role.key === 'SUPER_ADMIN'),
          mfaEnabled: Boolean(user.mfa?.enabledAt),
        }
      : null;
    this.cache.set(userId, { at: Date.now(), ctx });
    return ctx;
  }

  invalidateUser(userId: string): void {
    this.cache.delete(userId);
  }

  can(ctx: Pick<AccessContext, 'isSuperAdmin' | 'permissions'>, required: PermissionKey[]): boolean {
    return ctx.isSuperAdmin || required.every((p) => ctx.permissions.has(p));
  }
}
