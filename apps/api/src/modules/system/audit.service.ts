import { Inject, Injectable } from '@nestjs/common';
import { type Request } from 'express';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service.js';
import { pepperedHash } from '../../common/security/crypto.js';

export interface AuditEntry {
  actorUserId?: string | null;
  /** Permission-style action key, e.g. `users.roles.update`. */
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  req?: Request & { id?: unknown };
}

/** Append-only audit trail for sensitive operations (SECURITY.md §2). */
@Injectable()
export class AuditService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async record(entry: AuditEntry, tx: Tx = this.prisma): Promise<void> {
    await tx.auditLog.create({
      data: {
        actorUserId: entry.actorUserId ?? null,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        before: (entry.before ?? undefined) as never,
        after: (entry.after ?? undefined) as never,
        ipHash: entry.req?.ip ? pepperedHash(entry.req.ip, this.config.HASH_PEPPER) : null,
        requestId: typeof entry.req?.id === 'string' ? entry.req.id : null,
      },
    });
  }
}
