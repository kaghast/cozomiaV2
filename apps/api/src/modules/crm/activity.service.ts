import { type TimelineQuery } from '@cozomia/validation';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@cozomia/database';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service.js';

export type ActivityChannel = 'WEB' | 'PORTAL' | 'ADMIN' | 'SYSTEM' | 'EMAIL' | 'CHAT' | 'WHATSAPP' | 'PAYMENT';

export interface ActivityInput {
  contactId?: string | null;
  visitorId?: string | null;
  type: string;
  channel: ActivityChannel;
  occurredAt?: Date;
  subjectType?: string;
  subjectId?: string;
  pageUrl?: string;
  metadata?: Record<string, unknown>;
  actorUserId?: string | null;
  /** Outbox event id — makes at-least-once delivery idempotent. */
  sourceEventId?: string;
}

/** Turkish labels for timeline types (UI falls back to the raw type). */
export const ACTIVITY_LABELS: Record<string, string> = {
  ACCOUNT_REGISTERED: 'Hesap oluşturdu',
  EMAIL_VERIFIED: 'E-postasını doğruladı',
  LOGIN: 'Giriş yaptı',
  LOGOUT: 'Çıkış yaptı',
  PASSWORD_RESET: 'Şifresini sıfırladı',
  FORM_SUBMITTED: 'Form gönderdi',
  CONTACT_CREATED: 'Kişi kaydı oluşturuldu',
  LEAD_CREATED: 'Fırsat oluşturuldu',
  LEAD_STAGE_CHANGED: 'Fırsat aşaması değişti',
  NOTE_ADDED: 'Not eklendi',
  TASK_COMPLETED: 'Görev tamamlandı',
  VISITOR_LINKED: 'Web ziyaretleri hesabıyla eşleşti',
  ORDER_PLACED: 'Sipariş oluşturdu',
  CHECKOUT_STARTED: 'Ödeme sayfasına gitti',
  ORDER_PAID: 'Ödeme yaptı',
  PAYMENT_FAILED: 'Ödeme başarısız oldu',
  CHECKOUT_ABANDONED: 'Ödemeyi yarım bıraktı',
  ORDER_REFUNDED: 'İade yapıldı',
  ENROLLED: 'Programa kaydoldu',
  CERTIFICATE_ISSUED: 'Sertifika aldı',
  CHAT_STARTED: 'Canlı destek görüşmesi başlattı',
  WELCOME_EMAIL_SENT: 'Hoş geldin e-postası gönderildi',
  WHATSAPP_STARTED: 'WhatsApp görüşmesi başlattı',
  WHATSAPP_OPT_OUT: 'WhatsApp pazarlama mesajlarını durdurdu',
  page_view: 'Sayfa görüntüledi',
  cta_click: 'Butona tıkladı',
};

export interface TimelineItem {
  id: string;
  source: 'crm' | 'web';
  type: string;
  label: string;
  channel: string;
  occurredAt: Date;
  subjectType: string | null;
  subjectId: string | null;
  pageUrl: string | null;
  metadata: unknown;
  actor: string | null;
}

@Injectable()
export class ActivityService {
  constructor(private readonly prisma: PrismaService) {}

  /** Records an activity; duplicates of the same source event are ignored. */
  async record(input: ActivityInput, tx: Tx = this.prisma): Promise<void> {
    const occurredAt = input.occurredAt ?? new Date();
    const created = await tx.crmActivity.createMany({
      data: [
        {
          contactId: input.contactId ?? null,
          visitorId: input.visitorId ?? null,
          type: input.type,
          channel: input.channel,
          occurredAt,
          subjectType: input.subjectType ?? null,
          subjectId: input.subjectId ?? null,
          pageUrl: input.pageUrl?.slice(0, 500) ?? null,
          metadata: (input.metadata ?? undefined) as never,
          actorUserId: input.actorUserId ?? null,
          sourceEventId: input.sourceEventId ?? null,
        },
      ],
      skipDuplicates: true,
    });
    if (created.count && input.contactId) {
      await tx.contact.updateMany({
        where: { id: input.contactId, OR: [{ lastActivityAt: null }, { lastActivityAt: { lt: occurredAt } }] },
        data: { lastActivityAt: occurredAt },
      });
    }
  }

  /**
   * Unified timeline for a contact: CRM activities plus website events of every visitor id
   * linked to the contact (identity linking). Keyset-paginated by time (`before`).
   */
  async timeline(contactId: string, q: TimelineQuery): Promise<{ items: TimelineItem[]; nextBefore: string | null }> {
    const crmFilters: Prisma.Sql[] = [Prisma.sql`a.contact_id = ${contactId}::uuid`];
    const webFilters: Prisma.Sql[] = [Prisma.sql`v.contact_id = ${contactId}::uuid`, Prisma.sql`e.type IN ('page_view', 'cta_click')`];
    for (const [list, col] of [
      [crmFilters, Prisma.sql`a.occurred_at`],
      [webFilters, Prisma.sql`e.occurred_at`],
    ] as const) {
      if (q.before) list.push(Prisma.sql`${col} < ${q.before}`);
      if (q.from) list.push(Prisma.sql`${col} >= ${q.from}`);
      if (q.to) list.push(Prisma.sql`${col} <= ${q.to}`);
    }
    if (q.types?.length) {
      crmFilters.push(Prisma.sql`a.type IN (${Prisma.join(q.types)})`);
      webFilters.push(Prisma.sql`e.type IN (${Prisma.join(q.types)})`);
    }
    if (q.channel) crmFilters.push(Prisma.sql`a.channel = ${q.channel}::"ActivityChannel"`);
    const includeWeb = q.includeWeb && (!q.channel || q.channel === 'WEB');

    const crm = Prisma.sql`
      SELECT a.id::text, 'crm' AS source, a.type, a.channel::text AS channel, a.occurred_at, a.subject_type, a.subject_id,
             a.page_url, a.metadata, u.email AS actor
      FROM crm_activities a LEFT JOIN users u ON u.id = a.actor_user_id
      WHERE ${Prisma.join(crmFilters, ' AND ')}`;
    const web = Prisma.sql`
      SELECT e.id::text, 'web' AS source, e.type, 'WEB' AS channel, e.occurred_at, NULL AS subject_type, NULL AS subject_id,
             e.path AS page_url, jsonb_build_object('title', e.title, 'label', e.label, 'durationMs', e.duration_ms) AS metadata, NULL AS actor
      FROM analytics_events e JOIN visitors v ON v.id = e.visitor_id
      WHERE ${Prisma.join(webFilters, ' AND ')}`;

    const rows = await this.prisma.$queryRaw<
      { id: string; source: 'crm' | 'web'; type: string; channel: string; occurred_at: Date; subject_type: string | null; subject_id: string | null; page_url: string | null; metadata: unknown; actor: string | null }[]
    >`SELECT * FROM (${crm} ${includeWeb ? Prisma.sql`UNION ALL ${web}` : Prisma.empty}) t ORDER BY occurred_at DESC LIMIT ${q.limit + 1}`;

    const page = rows.slice(0, q.limit);
    return {
      items: page.map((r) => ({
        id: r.id,
        source: r.source,
        type: r.type,
        label: ACTIVITY_LABELS[r.type] ?? r.type,
        channel: r.channel,
        occurredAt: r.occurred_at,
        subjectType: r.subject_type,
        subjectId: r.subject_id,
        pageUrl: r.page_url,
        metadata: r.metadata,
        actor: r.actor,
      })),
      nextBefore: rows.length > q.limit ? page.at(-1)!.occurred_at.toISOString() : null,
    };
  }

  /** Global feed for the Activities screen (CRM rows only; web traffic lives in Analytics). */
  async feed(q: TimelineQuery) {
    const where = {
      ...(q.types?.length ? { type: { in: q.types } } : {}),
      ...(q.channel ? { channel: q.channel } : {}),
      ...(q.before || q.from || q.to ? { occurredAt: { ...(q.before ? { lt: q.before } : {}), ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) } } : {}),
    };
    const rows = await this.prisma.crmActivity.findMany({
      where,
      orderBy: { occurredAt: 'desc' },
      take: q.limit + 1,
      include: { contact: { select: { id: true, firstName: true, lastName: true, email: true } }, actor: { select: { email: true } } },
    });
    const page = rows.slice(0, q.limit);
    return {
      items: page.map((r) => ({ ...r, label: ACTIVITY_LABELS[r.type] ?? r.type, actor: r.actor?.email ?? null })),
      nextBefore: rows.length > q.limit ? page.at(-1)!.occurredAt.toISOString() : null,
    };
  }
}
