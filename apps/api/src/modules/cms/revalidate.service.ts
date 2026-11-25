import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { type Logger } from 'pino';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { JobsService } from '../../common/jobs/jobs.service.js';
import { LOGGER } from '../../common/logging/logger.js';

export const REVALIDATE_JOB = 'cms.revalidate';

/**
 * Tells the web app to drop its cached (ISR) public pages after content changes.
 * Runs as a background job so a web outage never fails an editor's publish request;
 * pages also expire on their own after the ISR window as a safety net.
 */
@Injectable()
export class RevalidateService implements OnModuleInit {
  constructor(
    private readonly jobs: JobsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  onModuleInit() {
    this.jobs.register<{ reason: string }>({
      queue: 'system',
      name: REVALIDATE_JOB,
      attempts: 4,
      handler: async ({ reason }) => {
        const token = this.config.INTERNAL_API_TOKEN;
        const base = this.config.WEB_INTERNAL_URL ?? this.config.WEB_ORIGIN;
        if (!token) {
          this.logger.warn('INTERNAL_API_TOKEN not set — skipping web revalidation');
          return;
        }
        const res = await fetch(`${base.replace(/\/$/, '')}/api/revalidate`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-internal-token': token },
          body: JSON.stringify({ tag: 'cms', reason }),
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) throw new Error(`Revalidation failed: HTTP ${res.status}`);
      },
    });
  }

  async trigger(reason: string): Promise<void> {
    if (this.config.APP_ENV === 'test') return;
    await this.jobs.enqueue(REVALIDATE_JOB, { reason }).catch((err: unknown) => this.logger.warn({ err }, 'Could not enqueue revalidation'));
  }
}
