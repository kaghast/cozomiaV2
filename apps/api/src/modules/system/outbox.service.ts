import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { type Logger } from 'pino';
import { JobsService } from '../../common/jobs/jobs.service.js';
import { LOGGER } from '../../common/logging/logger.js';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service.js';

export interface DomainEvent<T = Record<string, unknown>> {
  aggregateType: string;
  aggregateId: string;
  /** e.g. `identity.user.registered` */
  type: string;
  payload: T;
}

export type OutboxHandler = (event: DomainEvent & { id: string; createdAt: Date }) => Promise<void>;

export const OUTBOX_DISPATCH_JOB = 'system.outbox.dispatch';

/**
 * Transactional outbox. `add()` must be called with the transaction that performs the state
 * change, so the event exists iff the change committed. The dispatcher (worker) delivers
 * events to subscribed handlers at least once — handlers must be idempotent.
 */
@Injectable()
export class OutboxService implements OnModuleInit {
  private readonly handlers = new Map<string, OutboxHandler[]>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  onModuleInit() {
    this.jobs.register({
      queue: 'system',
      name: OUTBOX_DISPATCH_JOB,
      attempts: 1,
      logCompleted: false,
      handler: async () => {
        await this.dispatchBatch();
      },
    });
  }

  subscribe(type: string, handler: OutboxHandler): void {
    this.handlers.set(type, [...(this.handlers.get(type) ?? []), handler]);
  }

  async add(tx: Tx, event: DomainEvent): Promise<void> {
    await tx.outboxEvent.create({
      data: {
        aggregateType: event.aggregateType,
        aggregateId: event.aggregateId,
        type: event.type,
        payload: event.payload as never,
      },
    });
  }

  /** Nudge the dispatcher right after commit (the worker also polls on an interval). */
  async kick(): Promise<void> {
    await this.jobs.enqueue(OUTBOX_DISPATCH_JOB, {});
  }

  /**
   * Claims up to `limit` undispatched events with SKIP LOCKED (safe with several workers),
   * runs handlers, marks them dispatched. Failing events are retried on the next batch.
   */
  async dispatchBatch(limit = 20): Promise<number> {
    // Handlers run their own queries/transactions while the claim is held: allow time for them.
    return this.prisma.$transaction(async (tx) => {
      const events = await tx.$queryRaw<
        { id: string; aggregate_type: string; aggregate_id: string; type: string; payload: Record<string, unknown>; created_at: Date }[]
      >`SELECT id, aggregate_type, aggregate_id, type, payload, created_at FROM outbox_events
        WHERE dispatched_at IS NULL AND attempts < 20
        ORDER BY created_at LIMIT ${limit} FOR UPDATE SKIP LOCKED`;

      for (const e of events) {
        const event = {
          id: e.id,
          aggregateType: e.aggregate_type,
          aggregateId: e.aggregate_id,
          type: e.type,
          payload: e.payload,
          createdAt: e.created_at,
        };
        try {
          for (const handler of this.handlers.get(e.type) ?? []) await handler(event);
          await tx.outboxEvent.update({ where: { id: e.id }, data: { dispatchedAt: new Date(), attempts: { increment: 1 } } });
        } catch (err) {
          this.logger.error({ err, eventId: e.id, type: e.type }, 'Outbox handler failed');
          await tx.outboxEvent.update({
            where: { id: e.id },
            data: { attempts: { increment: 1 }, lastError: err instanceof Error ? err.message.slice(0, 2000) : String(err) },
          });
        }
      }
      return events.length;
    }, { timeout: 60_000, maxWait: 10_000 });
  }
}
