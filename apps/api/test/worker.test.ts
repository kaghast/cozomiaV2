import { NestFactory } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { WorkerModule } from '../src/app.module.js';
import { loadConfig } from '../src/config/env.js';
import { JobsService } from '../src/common/jobs/jobs.service.js';
import { createLogger } from '../src/common/logging/logger.js';
import { OutboxService } from '../src/modules/system/index.js';

/**
 * The worker runs a different module graph from the HTTP app (no IdentityModule, no
 * controllers). A missing provider there only shows up when the worker container starts, and
 * then it restarts forever — so its dependency graph is checked here.
 */
describe('worker process', () => {
  it('resolves every provider of the worker module graph', async () => {
    const config = loadConfig({
      APP_ENV: 'test',
      NODE_ENV: 'test',
      DATABASE_URL: process.env.TEST_DATABASE_URL!,
      DATABASE_POOL_MAX: '2',
      JWT_SECRET: 'test-secret-test-secret-test-secret-123',
      HASH_PEPPER: 'test-pepper-test-pepper',
      MAIL_TRANSPORT: 'memory',
      LOG_LEVEL: 'fatal',
      WEB_ORIGIN: 'http://localhost:3000',
      STORAGE_LOCAL_DIR: process.env.TEST_STORAGE_DIR ?? '../../.local/test-storage',
    });
    const logger = createLogger('fatal');
    const app = await NestFactory.createApplicationContext(WorkerModule.forRoot(config, logger), { logger: false, abortOnError: false });
    try {
      expect(app.get(JobsService)).toBeDefined();
      expect(app.get(OutboxService)).toBeDefined();
    } finally {
      await app.close();
    }
  });
});
