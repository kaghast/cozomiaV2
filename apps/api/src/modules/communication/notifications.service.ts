import { NOTIFICATION_CHANNELS, NOTIFICATION_EVENT_KEYS, NOTIFICATION_EVENTS, type NotificationChannel, type NotificationEvent, type NotificationPreferencesInput } from '@cozomia/validation';
import { Inject, Injectable } from '@nestjs/common';
import { type Logger } from 'pino';
import { LOGGER } from '../../common/logging/logger.js';
import { MailJobs, type MailMessage } from '../../common/mail/mail.service.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { PushService } from './push.service.js';
import { RealtimeService, rooms } from './realtime.service.js';

export interface NotifyInput {
  userId: string;
  event: NotificationEvent;
  title: string;
  body?: string | null;
  /** Relative web path ("/hesabim/...") opened from the bell. */
  link?: string | null;
  payload?: Record<string, unknown>;
  /** E-mail copy; sent unless the user turned this event's e-mail off (locked channels always send). */
  mail?: MailMessage | null;
}

/**
 * Notification center (ADR-034): one call writes the in-app notification, pushes it to the
 * user's open tabs/apps over `/user`, and queues the e-mail copy — each channel respecting the
 * user's preferences. Never throws into the business flow that triggered it.
 */
@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailJobs,
    private readonly realtime: RealtimeService,
    private readonly push: PushService,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  async notify(input: NotifyInput): Promise<void> {
    try {
      const prefs = await this.channelsFor(input.userId, input.event);
      if (prefs.IN_APP) {
        const n = await this.prisma.notification.create({
          data: { userId: input.userId, type: input.event, title: input.title.slice(0, 200), body: input.body?.slice(0, 1000) ?? null, link: input.link ?? null, payload: (input.payload ?? undefined) as object | undefined },
        });
        const unread = await this.unreadCount(input.userId);
        this.realtime.emit('/user', rooms.user(input.userId), 'notification:new', { notification: view(n), unread });
      }
      if (input.mail && prefs.EMAIL) await this.mail.queue(input.mail);
      if (prefs.PUSH) await this.push.queue(input.userId, { title: input.title, body: input.body ?? null, url: input.link ?? null });
    } catch (err) {
      this.logger.warn({ err, event: input.event }, 'Notification failed');
    }
  }

  async notifyMany(items: NotifyInput[]) {
    for (const i of items) await this.notify(i);
  }

  /** Effective channels for one user and event (defaults on; locked channels can't be turned off). */
  async channelsFor(userId: string, event: NotificationEvent): Promise<Record<NotificationChannel, boolean>> {
    const def = NOTIFICATION_EVENTS[event];
    const rows = await this.prisma.notificationPreference.findMany({ where: { userId, eventKey: event } });
    const pref = (c: NotificationChannel) => (def.locked as readonly string[]).includes(c) || (rows.find((r) => r.channel === c)?.enabled ?? true);
    return { IN_APP: pref('IN_APP'), EMAIL: def.email && pref('EMAIL'), PUSH: pref('PUSH') };
  }

  /* ───────────── inbox ───────────── */

  async list(userId: string, q: { unread: boolean; before?: Date; limit: number }) {
    const rows = await this.prisma.notification.findMany({
      where: { userId, ...(q.unread ? { readAt: null } : {}), ...(q.before ? { createdAt: { lt: q.before } } : {}) },
      orderBy: { createdAt: 'desc' },
      take: q.limit + 1,
    });
    return { items: rows.slice(0, q.limit).map(view), hasMore: rows.length > q.limit, unread: await this.unreadCount(userId) };
  }

  unreadCount(userId: string) {
    return this.prisma.notification.count({ where: { userId, readAt: null } });
  }

  async markRead(userId: string, ids: string[] | 'all') {
    await this.prisma.notification.updateMany({ where: { userId, readAt: null, ...(ids === 'all' ? {} : { id: { in: ids } }) }, data: { readAt: new Date() } });
    const unread = await this.unreadCount(userId);
    this.realtime.emit('/user', rooms.user(userId), 'notification:unread', { unread });
    return { unread };
  }

  /* ───────────── preferences ───────────── */

  async preferences(userId: string, isStaff: boolean) {
    const rows = await this.prisma.notificationPreference.findMany({ where: { userId } });
    return NOTIFICATION_EVENT_KEYS.filter((k) => isStaff || !NOTIFICATION_EVENTS[k].staff).map((key) => {
      const def = NOTIFICATION_EVENTS[key];
      return {
        eventKey: key,
        label: def.label,
        channels: NOTIFICATION_CHANNELS.filter((c) => c !== 'EMAIL' || def.email).map((channel) => ({
          channel,
          locked: (def.locked as readonly string[]).includes(channel),
          enabled: (def.locked as readonly string[]).includes(channel) || (rows.find((r) => r.eventKey === key && r.channel === channel)?.enabled ?? true),
        })),
      };
    });
  }

  async savePreferences(userId: string, isStaff: boolean, input: NotificationPreferencesInput) {
    for (const item of input.items) {
      const def = NOTIFICATION_EVENTS[item.eventKey];
      if ((def.locked as readonly string[]).includes(item.channel) || (item.channel === 'EMAIL' && !def.email) || (def.staff && !isStaff)) continue;
      await this.prisma.notificationPreference.upsert({
        where: { userId_eventKey_channel: { userId, eventKey: item.eventKey, channel: item.channel } },
        create: { userId, eventKey: item.eventKey, channel: item.channel, enabled: item.enabled },
        update: { enabled: item.enabled },
      });
    }
    return this.preferences(userId, isStaff);
  }
}

function view(n: { id: string; type: string; title: string; body: string | null; link: string | null; readAt: Date | null; createdAt: Date }) {
  return { id: n.id, type: n.type, title: n.title, body: n.body, link: n.link, readAt: n.readAt, createdAt: n.createdAt };
}
