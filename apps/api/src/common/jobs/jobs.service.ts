import {
  Global,
  Inject,
  Injectable,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { Queue, Worker, type Job } from 'bullmq';
import { type Logger } from 'pino';
import { LOGGER } from '../logging/logger.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RedisService } from '../redis/redis.module.js';

export const QUEUES = ['mail', 'system'] as const;
export type QueueName = (typeof QUEUES)[number];

export interface JobDefinition<T = unknown> {
  queue: QueueName;
  /** Unique job name, e.g. `mail.send`. */
  name: string;
  handler: (data: T, job: { id: string; attempt: number }) => Promise<void>;
  attempts?: number;
  /** Write a BackgroundJobLog row on success too (failures are always logged). */
  logCompleted?: boolean;
}

export interface EnqueueOptions {
  delayMs?: number;
  /** Deduplication id: a second enqueue with the same id is ignored while the first exists. */
  jobId?: string;
}

/**
 * Background job facade.
 * - `bullmq` mode (REDIS_URL set): API process only produces; the worker process consumes.
 * - `inline` mode (no Redis; dev/test only): handlers run in-process after the response,
 *   with the same retry/logging semantics. Production config refuses to boot without Redis.
 */
@Injectable()
export class JobsService implements OnApplicationShutdown {
  private readonly definitions = new Map<string, JobDefinition<never>>();
  private readonly queues = new Map<QueueName, Queue>();
  private readonly workers: Worker[] = [];
  private readonly pending = new Set<Promise<void>>();
  readonly mode: 'bullmq' | 'inline';

  constructor(
    private readonly redis: RedisService,
    private readonly prisma: PrismaService,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {
    this.mode = redis.client ? 'bullmq' : 'inline';
  }

  register<T>(definition: JobDefinition<T>): void {
    if (this.definitions.has(definition.name)) return;
    this.definitions.set(definition.name, definition as JobDefinition<never>);
  }

  async enqueue<T>(name: string, data: T, options: EnqueueOptions = {}): Promise<void> {
    const def = this.definitions.get(name);
    if (!def) throw new Error(`Unknown job "${name}" — register it before enqueueing`);

    if (this.mode === 'inline') {
      const run = (async () => {
        if (options.delayMs) await new Promise((r) => setTimeout(r, options.delayMs));
        await this.runWithRetries(def, data as never, options.jobId ?? crypto.randomUUID());
      })();
      this.pending.add(run);
      void run.finally(() => this.pending.delete(run));
      return;
    }

    await this.queue(def.queue).add(name, data, {
      attempts: def.attempts ?? 5,
      backoff: { type: 'exponential', delay: 5_000 },
      delay: options.delayMs,
      jobId: options.jobId,
      removeOnComplete: { age: 24 * 3600, count: 1000 },
      removeOnFail: { age: 14 * 24 * 3600 },
    });
  }

  /** Worker process only: start consuming every queue. */
  startWorkers(concurrency = 5): void {
    if (this.mode !== 'bullmq') throw new Error('Workers require REDIS_URL');
    for (const queueName of QUEUES) {
      const worker = new Worker(queueName, (job) => this.process(job), {
        connection: this.redis.duplicate(),
        concurrency,
      });
      worker.on('failed', (job, err) => {
        if (!job) return;
        const def = this.definitions.get(job.name);
        const final = job.attemptsMade >= (def?.attempts ?? 5);
        this.logger.error({ queue: queueName, job: job.name, jobId: job.id, err }, 'Job failed');
        if (final) void this.logRun(queueName, job.id ?? '?', job.name, 'FAILED', job.attemptsMade, 0, err);
      });
      this.workers.push(worker);
    }
    this.logger.info({ queues: QUEUES }, 'Workers started');
  }

  /** Tests/dev: wait until in-process jobs finished. */
  async drain(): Promise<void> {
    while (this.pending.size) await Promise.allSettled([...this.pending]);
  }

  private async process(job: Job): Promise<void> {
    const def = this.definitions.get(job.name);
    if (!def) throw new Error(`No handler registered for job "${job.name}"`);
    const started = Date.now();
    await def.handler(job.data as never, { id: job.id ?? '?', attempt: job.attemptsMade + 1 });
    if (def.logCompleted !== false)
      await this.logRun(def.queue, job.id ?? '?', job.name, 'COMPLETED', job.attemptsMade + 1, Date.now() - started);
  }

  private async runWithRetries(def: JobDefinition<never>, data: never, jobId: string) {
    const attempts = def.attempts ?? 3;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      const started = Date.now();
      try {
        await def.handler(data, { id: jobId, attempt });
        if (def.logCompleted !== false)
          await this.logRun(def.queue, jobId, def.name, 'COMPLETED', attempt, Date.now() - started);
        return;
      } catch (err) {
        this.logger.error({ job: def.name, attempt, err }, 'Inline job failed');
        if (attempt === attempts) {
          await this.logRun(def.queue, jobId, def.name, 'FAILED', attempt, Date.now() - started, err);
          return;
        }
        await new Promise((r) => setTimeout(r, 50 * 2 ** attempt));
      }
    }
  }

  private async logRun(
    queue: string,
    jobId: string,
    name: string,
    status: 'COMPLETED' | 'FAILED',
    attempts: number,
    durationMs: number,
    err?: unknown,
  ) {
    try {
      await this.prisma.backgroundJobLog.create({
        data: {
          queue,
          jobId,
          name,
          status,
          attempts,
          durationMs,
          error: err instanceof Error ? `${err.name}: ${err.message}`.slice(0, 2000) : undefined,
        },
      });
    } catch (logErr) {
      this.logger.warn({ err: logErr }, 'Could not write background job log');
    }
  }

  private queue(name: QueueName): Queue {
    let q = this.queues.get(name);
    if (!q) {
      q = new Queue(name, { connection: this.redis.client! });
      this.queues.set(name, q);
    }
    return q;
  }

  async onApplicationShutdown(): Promise<void> {
    // Let active jobs finish (Docker stop_grace_period covers this).
    await Promise.allSettled(this.workers.map((w) => w.close()));
    await Promise.allSettled([...this.queues.values()].map((q) => q.close()));
    await this.drain();
  }
}

@Global()
@Module({ providers: [JobsService], exports: [JobsService] })
export class JobsModule {}
