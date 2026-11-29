import { Inject, Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { type Logger } from 'pino';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { JobsService } from '../../common/jobs/jobs.service.js';
import { LOGGER } from '../../common/logging/logger.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { StorageService } from '../../common/storage/storage.service.js';

const RUN_EVERY_MS = 6 * 3600_000;
const BATCH = 2_000;
const DAY = 86400_000;

export type RetentionResult = Record<string, number>;

/**
 * KVKK retention sweep (SECURITY.md §4.7, ADR-036). Periods come from env and must be
 * confirmed by counsel; 0 keeps the data. Analytics has its own sweep (AnalyticsRetention).
 * - closed chats whose last message is older than RETENTION_CHAT_DAYS (messages cascade)
 * - CRM timeline activities older than RETENTION_CRM_ACTIVITY_DAYS
 * - notifications older than RETENTION_NOTIFICATION_DAYS
 * - content restore points beyond the newest RETENTION_CONTENT_REVISIONS per translation
 *   (published/scheduled snapshots are always kept — public pages are served from them)
 * - expired KVKK export files, finished MFA challenges, used/expired e-mail links, dead sessions
 * Batched deletes; runs in the worker (or in the api in inline-jobs mode).
 */
@Injectable()
export class PrivacyRetention implements OnApplicationBootstrap, OnModuleDestroy {
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly jobs: JobsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  onApplicationBootstrap() {
    if (this.config.APP_ENV === 'test') return;
    const isWorker = process.env.SERVICE_NAME === 'worker';
    if (!isWorker && this.jobs.mode !== 'inline') return;
    const run = () => void this.sweep().catch((err: unknown) => this.logger.error({ err }, 'Privacy retention failed'));
    setTimeout(run, 90_000).unref();
    this.timer = setInterval(run, RUN_EVERY_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async sweep(now = new Date()): Promise<RetentionResult> {
    const c = this.config;
    const before = (days: number) => new Date(now.getTime() - days * DAY);
    const out: RetentionResult = {};

    if (c.RETENTION_CHAT_DAYS > 0) {
      const cut = before(c.RETENTION_CHAT_DAYS);
      out.conversations = await this.batched(
        () => this.prisma.$executeRaw`DELETE FROM conversations WHERE id IN (
          SELECT id FROM conversations WHERE status = 'CLOSED' AND last_message_at < ${cut} LIMIT ${BATCH})`,
      );
    }
    if (c.RETENTION_CRM_ACTIVITY_DAYS > 0) {
      const cut = before(c.RETENTION_CRM_ACTIVITY_DAYS);
      out.crmActivities = await this.batched(
        () => this.prisma.$executeRaw`DELETE FROM crm_activities WHERE id IN (
          SELECT id FROM crm_activities WHERE occurred_at < ${cut} LIMIT ${BATCH})`,
      );
    }
    if (c.RETENTION_NOTIFICATION_DAYS > 0) {
      const cut = before(c.RETENTION_NOTIFICATION_DAYS);
      out.notifications = await this.batched(
        () => this.prisma.$executeRaw`DELETE FROM notifications WHERE id IN (
          SELECT id FROM notifications WHERE created_at < ${cut} LIMIT ${BATCH})`,
      );
    }
    out.contentRevisions = await this.batched(
      () => this.prisma.$executeRaw`DELETE FROM content_revisions WHERE id IN (
        SELECT id FROM (
          SELECT id, row_number() OVER (PARTITION BY entity_type, translation_id ORDER BY created_at DESC) AS rn
          FROM content_revisions WHERE kind = 'RESTORE_POINT'
        ) r WHERE r.rn > ${c.RETENTION_CONTENT_REVISIONS} LIMIT ${BATCH})`,
    );

    const exports = await this.prisma.dataRequest.findMany({
      where: { exportKey: { not: null }, exportExpiresAt: { lt: now } },
      select: { id: true, exportKey: true },
      take: 500,
    });
    for (const e of exports) {
      await this.storage.delete(e.exportKey!).catch((err: unknown) => this.logger.warn({ err, id: e.id }, 'export delete failed'));
      await this.prisma.dataRequest.update({ where: { id: e.id }, data: { exportKey: null } });
    }
    out.exports = exports.length;

    out.mfaChallenges = (await this.prisma.mfaChallenge.deleteMany({ where: { expiresAt: { lt: before(1) } } })).count;
    out.verificationTokens = (
      await this.prisma.verificationToken.deleteMany({ where: { OR: [{ usedAt: { lt: before(30) } }, { expiresAt: { lt: before(30) } }] } })
    ).count;
    out.sessions = await this.batched(
      () => this.prisma.$executeRaw`DELETE FROM sessions WHERE id IN (
        SELECT id FROM sessions WHERE (revoked_at < ${before(90)}) OR (family_expires_at < ${before(90)}) LIMIT ${BATCH})`,
    );

    const total = Object.values(out).reduce((a, b) => a + b, 0);
    if (total) this.logger.info({ ...out }, 'Privacy retention sweep');
    return out;
  }

  private async batched(step: () => Promise<number>): Promise<number> {
    let total = 0;
    for (;;) {
      const n = await step();
      total += n;
      if (n < BATCH) return total;
    }
  }
}
