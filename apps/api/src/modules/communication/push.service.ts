import { type PushSubscriptionInput } from '@cozomia/validation';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { type Logger } from 'pino';
import webpush from 'web-push';
import { JobsService } from '../../common/jobs/jobs.service.js';
import { LOGGER } from '../../common/logging/logger.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';

export const PUSH_SEND_JOB = 'push.send';
const MAX_SUBSCRIPTIONS_PER_USER = 10;

export interface PushPayload {
  title: string;
  body?: string | null;
  /** Relative web path opened on click. */
  url?: string | null;
}

/** Sends one push; resolves with the push service's HTTP status (tests replace `send`). */
export interface PushTransport {
  send(sub: { endpoint: string; keys: { p256dh: string; auth: string } }, payload: string): Promise<number>;
}

/**
 * Web push (VAPID). Off until both keys are configured. A notification becomes one job per user;
 * subscriptions the push service reports gone (404/410) are deleted.
 */
@Injectable()
export class PushService implements OnModuleInit {
  transport: PushTransport;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {
    const vapid = { subject: config.VAPID_SUBJECT, publicKey: config.VAPID_PUBLIC_KEY ?? '', privateKey: config.VAPID_PRIVATE_KEY ?? '' };
    this.transport = {
      send: async (sub, payload) => (await webpush.sendNotification(sub, payload, { TTL: 86_400, vapidDetails: vapid, timeout: 10_000 })).statusCode,
    };
  }

  get enabled() {
    return Boolean(this.config.VAPID_PUBLIC_KEY && this.config.VAPID_PRIVATE_KEY);
  }

  get publicKey() {
    return this.enabled ? this.config.VAPID_PUBLIC_KEY! : null;
  }

  onModuleInit() {
    this.jobs.register<{ userId: string; payload: PushPayload }>({ queue: 'system', name: PUSH_SEND_JOB, attempts: 2, logCompleted: false, handler: (p) => this.deliver(p.userId, p.payload) });
  }

  async subscribe(userId: string, input: PushSubscriptionInput, userAgent: string | undefined) {
    if (!this.enabled) return;
    const data = { userId, p256dh: input.keys.p256dh, auth: input.keys.auth, userAgent: userAgent?.slice(0, 120) ?? null };
    await this.prisma.pushSubscription.upsert({ where: { endpoint: input.endpoint }, create: { endpoint: input.endpoint, ...data }, update: data });
    const extra = await this.prisma.pushSubscription.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, skip: MAX_SUBSCRIPTIONS_PER_USER, select: { id: true } });
    if (extra.length) await this.prisma.pushSubscription.deleteMany({ where: { id: { in: extra.map((e) => e.id) } } });
  }

  async unsubscribe(userId: string, endpoint: string) {
    await this.prisma.pushSubscription.deleteMany({ where: { userId, endpoint } });
  }

  async count(userId: string) {
    return this.prisma.pushSubscription.count({ where: { userId } });
  }

  /** Queue a push to every browser the user subscribed (no-op without subscriptions). */
  async queue(userId: string, payload: PushPayload) {
    if (!this.enabled || !(await this.count(userId))) return;
    await this.jobs.enqueue(PUSH_SEND_JOB, { userId, payload });
  }

  async deliver(userId: string, payload: PushPayload) {
    const subs = await this.prisma.pushSubscription.findMany({ where: { userId } });
    const body = JSON.stringify({ title: payload.title.slice(0, 120), body: payload.body?.slice(0, 300) ?? '', url: payload.url ?? '/hesabim/bildirimler' });
    for (const s of subs) {
      try {
        await this.transport.send({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body);
        await this.prisma.pushSubscription.update({ where: { id: s.id }, data: { lastUsedAt: new Date() } });
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await this.prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => undefined);
        else this.logger.warn({ err, status }, 'Web push failed');
      }
    }
  }
}
