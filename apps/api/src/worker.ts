import 'reflect-metadata';
import { writeFileSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import { WorkerModule } from './app.module.js';
import { loadConfig } from './config/env.js';
import { JobsService } from './common/jobs/jobs.service.js';
import { createLogger, PinoNestLogger } from './common/logging/logger.js';
import { OutboxService } from './modules/system/index.js';

/**
 * Worker process: consumes BullMQ queues and runs periodic tasks.
 * Same image as the API, different command (DECISIONS.md ADR-004).
 */
process.env.SERVICE_NAME ??= 'worker';
const config = loadConfig();
const logger = createLogger(config.LOG_LEVEL, !config.isProduction && process.stdout.isTTY);

if (!config.REDIS_URL) {
  logger.fatal('REDIS_URL is required for the worker process');
  process.exit(1);
}

const app = await NestFactory.createApplicationContext(WorkerModule.forRoot(config, logger), {
  logger: new PinoNestLogger(logger),
});

const jobs = app.get(JobsService);
const outbox = app.get(OutboxService);
jobs.startWorkers(Number(process.env.WORKER_CONCURRENCY ?? 5));

// Outbox safety net: dispatch anything the post-commit "kick" missed.
const HEARTBEAT_FILE = '/tmp/worker-heartbeat';
const tick = async () => {
  try {
    while ((await outbox.dispatchBatch()) > 0) {
      /* drain */
    }
    writeFileSync(HEARTBEAT_FILE, String(Date.now()));
  } catch (err) {
    logger.error({ err }, 'Outbox poll failed');
  }
};
const timer = setInterval(() => void tick(), 5_000);
void tick();

const shutdown = async (signal: string) => {
  logger.info({ signal }, 'Worker shutting down');
  clearInterval(timer);
  await app.close();
  process.exit(0);
};
process.once('SIGTERM', () => void shutdown('SIGTERM'));
process.once('SIGINT', () => void shutdown('SIGINT'));
logger.info('Cozomia worker started');
