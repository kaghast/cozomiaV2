import { type SystemRole } from '@cozomia/shared';
import { type ListUsersQuery } from '@cozomia/validation';
import { Injectable } from '@nestjs/common';
import { type Request } from 'express';
import { AppException } from '../../common/http/app-exception.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { AuditService, pageMeta } from '../system/index.js';
import { AccessService } from './access.service.js';
import { type AuthUser } from './auth.decorators.js';
import { MfaService } from './mfa.service.js';
import { SessionService } from './session.service.js';

const userSelect = {
  id: true,
  email: true,
  status: true,
  emailVerifiedAt: true,
  lastLoginAt: true,
  createdAt: true,
  profile: { select: { firstName: true, lastName: true, phone: true } },
  roles: { select: { role: { select: { key: true, name: true } } } },
  mfa: { select: { enabledAt: true } },
} as const;

type Row = { roles: { role: { key: string; name: string } }[]; mfa: { enabledAt: Date | null } | null } & Record<string, unknown>;
const present = <T extends Row>(u: T) => {
  const { mfa, ...rest } = u;
  return { ...rest, roles: u.roles.map((r) => r.role.key as SystemRole), mfaEnabled: Boolean(mfa?.enabledAt) };
};

/** Admin user management. Every mutation is audited and enforces escalation rules server-side. */
@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly access: AccessService,
    private readonly sessions: SessionService,
    private readonly mfa: MfaService,
  ) {}

  async list(q: ListUsersQuery) {
    const where = {
      deletedAt: null,
      ...(q.status ? { status: q.status } : {}),
      ...(q.role ? { roles: { some: { role: { key: q.role } } } } : {}),
      ...(q.q
        ? {
            OR: [
              { email: { contains: q.q, mode: 'insensitive' as const } },
              { profile: { firstName: { contains: q.q, mode: 'insensitive' as const } } },
              { profile: { lastName: { contains: q.q, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
    };
    const sortField = q.sort?.replace(/^-/, '');
    const orderBy =
      sortField === 'email' || sortField === 'lastLoginAt' || sortField === 'createdAt'
        ? { [sortField]: q.sort!.startsWith('-') ? 'desc' : 'asc' }
        : { createdAt: 'desc' as const };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({ where, orderBy, skip: (q.page - 1) * q.pageSize, take: q.pageSize, select: userSelect }),
    ]);
    return { data: rows.map(present), meta: pageMeta(q, total) };
  }

  async get(id: string) {
    const u = await this.prisma.user.findFirst({ where: { id, deletedAt: null }, select: userSelect });
    if (!u) throw AppException.notFound('Kullanıcı bulunamadı.');
    return present(u);
  }

  async setRoles(actor: AuthUser, userId: string, roles: SystemRole[], req: Request) {
    const target = await this.get(userId);
    const next = [...new Set(roles)];
    const touchesSuperAdmin = next.includes('SUPER_ADMIN') !== target.roles.includes('SUPER_ADMIN');
    if (touchesSuperAdmin && !actor.isSuperAdmin) {
      throw AppException.forbidden('Süper Yönetici rolünü yalnızca bir Süper Yönetici değiştirebilir.');
    }

    await this.prisma.$transaction(async (tx) => {
      if (target.roles.includes('SUPER_ADMIN') && !next.includes('SUPER_ADMIN')) {
        const remaining = await tx.userRole.count({
          where: { role: { key: 'SUPER_ADMIN' }, userId: { not: userId }, user: { deletedAt: null, status: 'ACTIVE' } },
        });
        if (remaining === 0) throw AppException.conflict('Sistemde en az bir aktif Süper Yönetici kalmalıdır.');
      }
      const roleRows = await tx.role.findMany({ where: { key: { in: next } }, select: { id: true, key: true } });
      await tx.userRole.deleteMany({ where: { userId } });
      if (roleRows.length) {
        await tx.userRole.createMany({ data: roleRows.map((r) => ({ userId, roleId: r.id, grantedBy: actor.id })) });
      }
      await this.audit.record(
        { actorUserId: actor.id, action: 'users.roles.update', entityType: 'user', entityId: userId, before: { roles: target.roles }, after: { roles: next }, req },
        tx,
      );
    });
    this.access.invalidateUser(userId);
    return this.get(userId);
  }

  async setStatus(actor: AuthUser, userId: string, status: 'ACTIVE' | 'SUSPENDED', req: Request) {
    if (actor.id === userId) throw AppException.conflict('Kendi hesabınızın durumunu değiştiremezsiniz.');
    const target = await this.get(userId);
    if (target.roles.includes('SUPER_ADMIN') && !actor.isSuperAdmin) {
      throw AppException.forbidden('Süper Yönetici hesapları yalnızca bir Süper Yönetici tarafından değiştirilebilir.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { status } });
      if (status === 'SUSPENDED') await this.sessions.revokeAllForUser(userId, 'SUSPENDED', undefined, tx);
      await this.audit.record(
        { actorUserId: actor.id, action: 'users.status.update', entityType: 'user', entityId: userId, before: { status: target.status }, after: { status }, req },
        tx,
      );
    });
    this.access.invalidateUser(userId);
    return this.get(userId);
  }

  /** Lost authenticator: removes the user's second factor (they enrol again at next login). */
  async resetMfa(actor: AuthUser, userId: string) {
    if (actor.id === userId) throw AppException.conflict('Kendi doğrulamanızı Hesabım → Güvenlik bölümünden yönetin.');
    const target = await this.get(userId);
    if (target.roles.includes('SUPER_ADMIN') && !actor.isSuperAdmin) {
      throw AppException.forbidden('Süper Yönetici hesapları yalnızca bir Süper Yönetici tarafından değiştirilebilir.');
    }
    await this.mfa.resetByAdmin(actor.id, userId);
    return this.get(userId);
  }

  async revokeSessions(actor: AuthUser, userId: string, req: Request) {
    await this.get(userId);
    await this.sessions.revokeAllForUser(userId, 'ADMIN_REVOKED');
    await this.audit.record({ actorUserId: actor.id, action: 'users.sessions.revoke', entityType: 'user', entityId: userId, req });
  }

  async roles() {
    const roles = await this.prisma.role.findMany({
      orderBy: { createdAt: 'asc' },
      include: {
        permissions: { select: { permission: { select: { key: true } } } },
        _count: { select: { users: true } },
      },
    });
    return roles.map((r) => ({
      id: r.id,
      key: r.key,
      name: r.name,
      isSystem: r.isSystem,
      userCount: r._count.users,
      permissions: r.permissions.map((p) => p.permission.key).sort(),
    }));
  }
}
