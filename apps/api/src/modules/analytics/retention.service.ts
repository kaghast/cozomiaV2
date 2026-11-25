import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { type Logger } from 'pino';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { LOGGER } from '../../common/logging/logger.js';
import { JobsService } from '../../common/jobs/jobs.service.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';

const RUN_EVERY_MS = 6 * 3600_000;
const BATCH = 5_000;

/**
 * Deletes raw web analytics older than ANALYTICS_RETENTION_DAYS (ADR-028): sessions (their
 * events cascade), stray events, and anonymous visitors not seen since. Visitors linked to a
 * CRM contact keep their row (it carries no personal data); their old events still go.
 * Batched so a large backlog never holds long locks.
 *
 * Runs in the worker; the api runs it only in inline-jobs mode (dev, no worker). Deletes are
 * idempotent, so two workers sweeping at once only waste a little work.
 */
@Injectable()
export class AnalyticsRetention implements OnApplicationBootstrap, OnModuleDestroy {
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  onApplicationBootstrap() {
    if (this.config.APP_ENV === 'test') return;
    const isWorker = process.env.SERVICE_NAME === 'worker';
    if (!isWorker && this.jobs.mode !== 'inline') return;
    const run = () =>
      void this.sweep().catch((err: unknown) =>
        this.logger.error({ err }, 'Analytics retention failed'),
      );
    setTimeout(run, 60_000).unref();
    this.timer = setInterval(run, RUN_EVERY_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async sweep(now = new Date()): Promise<{ sessions: number; events: number; visitors: number }> {
    const cutoff = new Date(now.getTime() - this.config.ANALYTICS_RETENTION_DAYS * 86400_000);
    const sessions = await this.batched(
      () =>
        this.prisma
          .$executeRaw`DELETE FROM visitor_sessions WHERE id IN (SELECT id FROM visitor_sessions WHERE last_seen_at < ${cutoff} LIMIT ${BATCH})`,
    );
    const events = await this.batched(
      () =>
        this.prisma
          .$executeRaw`DELETE FROM analytics_events WHERE id IN (SELECT id FROM analytics_events WHERE occurred_at < ${cutoff} LIMIT ${BATCH})`,
    );
    const visitors = await this.batched(
      () =>
        this.prisma.$executeRaw`DELETE FROM visitors WHERE id IN (
            SELECT v.id FROM visitors v WHERE v.last_seen_at < ${cutoff} AND v.contact_id IS NULL AND v.user_id IS NULL
              AND NOT EXISTS (SELECT 1 FROM visitor_sessions s WHERE s.visitor_id = v.id) LIMIT ${BATCH})`,
    );
    if (sessions || events || visitors)
      this.logger.info({ sessions, events, visitors, cutoff }, 'Analytics retention sweep');
    return { sessions, events, visitors };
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
