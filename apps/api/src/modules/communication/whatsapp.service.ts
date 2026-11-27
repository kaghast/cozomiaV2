import { createHmac } from 'node:crypto';
import { type Prisma } from '@cozomia/database';
import { renderTemplate, toWaId, type WhatsappTemplateSendInput } from '@cozomia/validation';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { type Logger } from 'pino';
import { AppException } from '../../common/http/app-exception.js';
import { LOGGER } from '../../common/logging/logger.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { safeEqual } from '../../common/security/crypto.js';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { ActivityService } from '../crm/activity.service.js';
import { type AuthUser } from '../identity/index.js';
import { AuditService } from '../system/index.js';
import { ChatService } from './chat.service.js';
import { RealtimeService, rooms } from './realtime.service.js';
import { WHATSAPP_PROVIDER, type WhatsappProvider } from './whatsapp.provider.js';

/** Words that stop marketing messages (Turkish + English), matched on the whole trimmed message. */
const OPT_OUT_WORDS = new Set(['dur', 'stop', 'iptal et', 'abonelikten çık']);
const STATUS_RANK: Record<string, number> = { QUEUED: 0, SENT: 1, DELIVERED: 2, READ: 3 };

interface WaContact {
  wa_id?: string;
  profile?: { name?: string };
}
interface WaMessage {
  id?: string;
  from?: string;
  timestamp?: string;
  type?: string;
  text?: { body?: string };
  button?: { text?: string };
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
  image?: { id?: string; caption?: string };
  video?: { id?: string; caption?: string };
  document?: { id?: string; caption?: string; filename?: string };
  audio?: { id?: string };
  sticker?: { id?: string };
  location?: { name?: string; address?: string; latitude?: number; longitude?: number };
  reaction?: { emoji?: string };
}
interface WaStatus {
  id?: string;
  status?: string;
  timestamp?: string;
  errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[];
}
interface WaValue {
  metadata?: { phone_number_id?: string };
  contacts?: WaContact[];
  messages?: WaMessage[];
  statuses?: WaStatus[];
}
export interface WaWebhook {
  object?: string;
  entry?: { changes?: { field?: string; value?: WaValue }[] }[];
}

/**
 * WhatsApp Cloud API channel (ADR-035, scenario 15). Inbound webhooks are signature-checked and
 * processed in the request (Meta retries on non-2xx; message ids are unique, so redeliveries are
 * ignored). Each customer number is one conversation in the unified inbox. Free-form replies are
 * allowed only inside the 24 h customer-service window; outside it, and for business-initiated
 * threads, only approved templates — and MARKETING templates need the contact's WhatsApp consent.
 */
@Injectable()
export class WhatsappService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly chat: ChatService,
    private readonly activity: ActivityService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
    @Inject(WHATSAPP_PROVIDER) private readonly provider: WhatsappProvider,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  get enabled() {
    return this.provider.kind !== 'disabled';
  }

  status() {
    return {
      provider: this.provider.kind,
      enabled: this.enabled,
      displayPhone: this.config.WHATSAPP_DISPLAY_PHONE ?? null,
      webhookUrl: `${this.config.API_PUBLIC_URL}/api/v1/webhooks/whatsapp`,
    };
  }

  /* ───────────── webhook ───────────── */

  /** GET verification handshake from the Meta app dashboard. */
  verify(mode: unknown, token: unknown, challenge: unknown): string {
    const expected = this.config.WHATSAPP_VERIFY_TOKEN;
    if (!this.enabled || !expected || mode !== 'subscribe' || typeof token !== 'string' || !safeEqual(token, expected) || typeof challenge !== 'string')
      throw AppException.forbidden();
    return challenge;
  }

  /** `X-Hub-Signature-256: sha256=<hex HMAC of the raw body with the App Secret>`. */
  checkSignature(raw: Buffer | undefined, header: unknown) {
    const secret = this.config.WHATSAPP_APP_SECRET;
    if (!this.enabled || !secret) throw new AppException('NOT_FOUND', 'WhatsApp entegrasyonu kapalı.', HttpStatus.NOT_FOUND);
    const expected = `sha256=${createHmac('sha256', secret).update(raw ?? Buffer.alloc(0)).digest('hex')}`;
    if (!raw || typeof header !== 'string' || !safeEqual(header, expected)) throw new AppException('UNAUTHENTICATED', 'Geçersiz imza.', HttpStatus.UNAUTHORIZED);
  }

  async receive(body: WaWebhook) {
    if (body.object !== 'whatsapp_business_account') return;
    for (const entry of body.entry ?? [])
      for (const change of entry.changes ?? []) {
        if (change.field !== 'messages' || !change.value) continue;
        const v = change.value;
        // A shared app may serve several numbers: only ours.
        if (this.config.WHATSAPP_PHONE_NUMBER_ID && v.metadata?.phone_number_id && v.metadata.phone_number_id !== this.config.WHATSAPP_PHONE_NUMBER_ID) continue;
        for (const m of v.messages ?? []) await this.inbound(m, v.contacts?.find((c) => c.wa_id === m.from));
        for (const s of v.statuses ?? []) await this.statusUpdate(s);
      }
  }

  private async inbound(m: WaMessage, contact: WaContact | undefined) {
    if (!m.id || !m.from || m.type === 'reaction') return;
    if (await this.prisma.message.count({ where: { externalId: m.id } })) return; // redelivery
    const waId = m.from.replace(/\D/g, '');
    const name = contact?.profile?.name?.trim().slice(0, 120) || `+${waId}`;
    const { body, meta } = describe(m);
    const at = clampTime(m.timestamp);

    let conv = await this.prisma.conversation.findFirst({ where: { channel: 'WHATSAPP', externalThreadId: waId, deletedAt: null }, orderBy: { createdAt: 'desc' } });
    let created = false;
    try {
      await this.prisma.$transaction(async (tx) => {
        if (!conv) {
          const contactId = await this.contactFor(waId, name, tx);
          conv = await tx.conversation.create({
            data: { channel: 'WHATSAPP', status: 'OPEN', externalThreadId: waId, customerName: name, customerPhone: `+${waId}`, contactId: contactId.id, lastMessageAt: at, lastInboundAt: at },
          });
          created = true;
          if (contactId.created) await this.activity.record({ contactId: contactId.id, type: 'CONTACT_CREATED', channel: 'WHATSAPP', subjectType: 'conversation', subjectId: conv.id }, tx);
          await this.activity.record({ contactId: contactId.id, type: 'WHATSAPP_STARTED', channel: 'WHATSAPP', subjectType: 'conversation', subjectId: conv.id, metadata: { preview: body.slice(0, 140) } }, tx);
        } else {
          await tx.conversation.update({
            where: { id: conv.id },
            data: { status: 'OPEN', closedAt: null, lastMessageAt: at, lastInboundAt: at, ...(conv.customerName?.startsWith('+') && contact?.profile?.name ? { customerName: name } : {}) },
          });
        }
        await tx.message.create({ data: { conversationId: conv.id, direction: 'IN', body, externalId: m.id, meta, createdAt: at } });
      });
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') return; // concurrent redelivery won the race
      throw err;
    }
    const c = conv!;
    if (m.type === 'text' && OPT_OUT_WORDS.has(body.trim().toLocaleLowerCase('tr'))) await this.optOut(c.id, c.contactId, m.id);

    if (created) await this.chat.announceNew(c.id, 'WHATSAPP', name, body);
    else {
      const msg = await this.prisma.message.findUniqueOrThrow({ where: { externalId: m.id }, include: { sender: { select: { id: true, profile: { select: { firstName: true } } } } } });
      await this.chat.pushToAgents(c.id, 'message:new', msg);
    }
  }

  /** Same person by phone digits (any stored format); otherwise a new lead from WhatsApp. */
  private async contactFor(waId: string, name: string, tx: Prisma.TransactionClient) {
    const local = waId.startsWith('90') ? waId.slice(2) : null;
    const candidates = [waId, ...(local ? [`0${local}`, local] : [])];
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM contacts WHERE deleted_at IS NULL AND phone IS NOT NULL
        AND regexp_replace(phone, '\\D', '', 'g') = ANY(${candidates}::text[])
      ORDER BY created_at LIMIT 1`;
    if (rows[0]) return { id: rows[0].id, created: false };
    const [first, ...rest] = name.startsWith('+') ? ['WhatsApp', name] : name.split(/\s+/);
    const c = await tx.contact.create({ data: { firstName: (first ?? 'WhatsApp').slice(0, 80), lastName: rest.join(' ').slice(0, 80), phone: `+${waId}`, leadSource: 'WhatsApp' } });
    return { id: c.id, created: true };
  }

  /** "DUR": WhatsApp marketing consent withdrawn (KVKK / İYS evidence: the inbound message id). */
  private async optOut(conversationId: string, contactId: string | null, messageId: string) {
    if (contactId) {
      await this.prisma.consentRecord.create({ data: { contactId, purpose: 'COMMUNICATION_WHATSAPP', granted: false, policyVersion: 'whatsapp-optout', source: 'WHATSAPP', evidence: { whatsappMessageId: messageId } } });
      await this.activity.record({ contactId, type: 'WHATSAPP_OPT_OUT', channel: 'WHATSAPP', subjectType: 'conversation', subjectId: conversationId });
    }
    await this.prisma.message.create({ data: { conversationId, direction: 'SYSTEM', body: 'Müşteri WhatsApp pazarlama mesajlarını durdurdu. Pazarlama şablonları artık gönderilemez.' } });
  }

  private async statusUpdate(s: WaStatus) {
    if (!s.id || !s.status) return;
    const msg = await this.prisma.message.findUnique({ where: { externalId: s.id } });
    if (!msg) return; // not ours, or our send hasn't stored its id yet (a later status follows)
    const next = s.status.toUpperCase();
    let data: Prisma.MessageUpdateInput | null = null;
    if (next === 'FAILED') {
      const e = s.errors?.[0];
      data = { status: 'FAILED', error: (e?.error_data?.details ?? e?.message ?? e?.title ?? 'Gönderilemedi').slice(0, 480) };
    } else if (next in STATUS_RANK && msg.status !== 'FAILED' && STATUS_RANK[next]! > (STATUS_RANK[msg.status] ?? 0)) {
      data = { status: next as 'SENT' | 'DELIVERED' | 'READ' };
    }
    if (!data) return;
    await this.prisma.message.update({ where: { id: msg.id }, data });
    if (next === 'READ') await this.prisma.conversation.update({ where: { id: msg.conversationId }, data: { customerReadAt: clampTime(s.timestamp) } });
    this.realtime.emit('/inbox', rooms.agents('WHATSAPP'), 'message:status', { conversationId: msg.conversationId, messageId: msg.id, status: data.status, error: data.error ?? null });
  }

  /* ───────────── templates ───────────── */

  async templates(all = false) {
    const rows = await this.prisma.whatsappTemplate.findMany({ where: all ? {} : { status: 'APPROVED' }, orderBy: [{ name: 'asc' }, { language: 'asc' }] });
    return rows.map((t) => ({ id: t.id, name: t.name, language: t.language, category: t.category, status: t.status, body: t.body, paramCount: t.paramCount, syncedAt: t.syncedAt }));
  }

  async syncTemplates(actorId: string) {
    if (!this.enabled) throw AppException.badRequest('VALIDATION_FAILED', 'WhatsApp entegrasyonu kapalı.');
    let list;
    try {
      list = await this.provider.listTemplates();
    } catch (err) {
      throw AppException.badRequest('VALIDATION_FAILED', `Şablonlar alınamadı: ${(err as Error).message}`);
    }
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      for (const t of list) {
        const body = (t.components as { type?: string; text?: string }[]).find((c) => c.type?.toUpperCase() === 'BODY')?.text ?? '';
        const paramCount = new Set([...body.matchAll(/\{\{(\d+)\}\}/g)].map((x) => x[1])).size;
        const data = { externalId: t.externalId, category: t.category, status: t.status, body, paramCount, components: t.components as Prisma.InputJsonValue, syncedAt: now };
        await tx.whatsappTemplate.upsert({ where: { name_language: { name: t.name, language: t.language } }, create: { name: t.name, language: t.language, ...data }, update: data });
      }
      // Templates deleted in Meta disappear here too (sent messages keep their text).
      await tx.whatsappTemplate.deleteMany({ where: { syncedAt: { lt: now } } });
    });
    await this.audit.record({ actorUserId: actorId, action: 'whatsapp.templates.sync', entityType: 'whatsapp_template', entityId: 'all', after: { count: list.length } });
    return this.templates(true);
  }

  /** Template message into an existing WhatsApp conversation (works outside the 24 h window). */
  async sendTemplate(conversationId: string, input: WhatsappTemplateSendInput, actor: AuthUser) {
    const c = await this.prisma.conversation.findFirst({ where: { id: conversationId, deletedAt: null, channel: 'WHATSAPP' } });
    if (!c || !this.chat.channelsOf(actor).includes('WHATSAPP')) throw AppException.notFound('Görüşme bulunamadı.');
    const { body, meta } = await this.prepareTemplate(input, c.contactId);
    return this.chat.sendOut(c, { body, internal: false, actor, meta });
  }

  /** Business-initiated conversation with a CRM contact: always an approved template. */
  async start(input: WhatsappTemplateSendInput & { contactId: string }, actor: AuthUser) {
    if (!this.enabled) throw AppException.badRequest('VALIDATION_FAILED', 'WhatsApp entegrasyonu kapalı.');
    const contact = await this.prisma.contact.findFirst({ where: { id: input.contactId, deletedAt: null } });
    if (!contact) throw AppException.notFound('Kişi bulunamadı.');
    const waId = toWaId(contact.phone);
    if (!waId) throw AppException.badRequest('VALIDATION_FAILED', 'Kişinin geçerli bir cep telefonu numarası yok.');
    const { body, meta } = await this.prepareTemplate(input, contact.id);
    let conv = await this.prisma.conversation.findFirst({ where: { channel: 'WHATSAPP', externalThreadId: waId, deletedAt: null }, orderBy: { createdAt: 'desc' } });
    if (!conv) {
      conv = await this.prisma.conversation.create({
        data: { channel: 'WHATSAPP', status: 'PENDING', externalThreadId: waId, customerName: `${contact.firstName} ${contact.lastName}`.trim(), customerPhone: `+${waId}`, contactId: contact.id, assigneeId: actor.id },
      });
      await this.activity.record({ contactId: contact.id, type: 'WHATSAPP_STARTED', channel: 'WHATSAPP', subjectType: 'conversation', subjectId: conv.id, actorUserId: actor.id });
    }
    await this.chat.sendOut(conv, { body, internal: false, actor, meta });
    return this.chat.get(conv.id, actor);
  }

  private async prepareTemplate(input: WhatsappTemplateSendInput, contactId: string | null) {
    const t = await this.prisma.whatsappTemplate.findUnique({ where: { id: input.templateId } });
    if (!t || t.status !== 'APPROVED') throw AppException.badRequest('VALIDATION_FAILED', 'Şablon bulunamadı ya da onaylı değil.');
    const params = input.params ?? [];
    if (params.length !== t.paramCount) throw AppException.badRequest('VALIDATION_FAILED', `Bu şablon ${t.paramCount} değişken bekliyor.`);
    if (t.category === 'MARKETING' && !(await this.hasWhatsappConsent(contactId)))
      throw AppException.conflict('Bu kişinin WhatsApp ile pazarlama iletisi alma izni yok. Yalnızca bilgilendirme (UTILITY) şablonları gönderilebilir.', 'CONSENT_REQUIRED');
    return { body: renderTemplate(t.body, params), meta: { template: { name: t.name, language: t.language, category: t.category, params } } satisfies Prisma.InputJsonValue };
  }

  /** Latest WhatsApp consent of the contact (or of their user account) is a grant. */
  async hasWhatsappConsent(contactId: string | null): Promise<boolean> {
    if (!contactId) return false;
    const contact = await this.prisma.contact.findUnique({ where: { id: contactId }, select: { userId: true } });
    const latest = await this.prisma.consentRecord.findFirst({
      where: { purpose: 'COMMUNICATION_WHATSAPP', OR: [{ contactId }, ...(contact?.userId ? [{ userId: contact.userId }] : [])] },
      orderBy: { createdAt: 'desc' },
    });
    return latest?.granted ?? false;
  }
}

/** Plain-text body + metadata for any inbound message type (media is referenced, not downloaded). */
function describe(m: WaMessage): { body: string; meta: Prisma.InputJsonValue } {
  const meta: Record<string, string> = { waType: m.type ?? 'unknown' };
  const media = (label: string, x?: { id?: string; caption?: string; filename?: string }) => {
    if (x?.id) meta.mediaId = x.id;
    return [label, x?.filename, x?.caption].filter(Boolean).join(' ');
  };
  let body: string;
  switch (m.type) {
    case 'text':
      body = m.text?.body ?? '';
      break;
    case 'button':
      body = m.button?.text ?? '';
      break;
    case 'interactive':
      body = m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? '';
      break;
    case 'image':
      body = media('[Görsel]', m.image);
      break;
    case 'video':
      body = media('[Video]', m.video);
      break;
    case 'document':
      body = media('[Belge]', m.document);
      break;
    case 'audio':
      body = media('[Ses kaydı]', m.audio);
      break;
    case 'sticker':
      body = media('[Çıkartma]', m.sticker);
      break;
    case 'location':
      body = ['[Konum]', m.location?.name, m.location?.address, m.location?.latitude != null ? `${m.location.latitude}, ${m.location.longitude}` : null].filter(Boolean).join(' ');
      break;
    case 'contacts':
      body = '[Kişi kartı]';
      break;
    default:
      body = '[Desteklenmeyen mesaj türü]';
  }
  return { body: body.slice(0, 4000) || '[Boş mesaj]', meta };
}

/** Provider timestamps (unix seconds) within [now - 7 days, now]. */
function clampTime(ts: string | undefined): Date {
  const now = Date.now();
  const t = ts ? Number(ts) * 1000 : now;
  return new Date(Number.isFinite(t) ? Math.min(now, Math.max(now - 7 * 86_400_000, t)) : now);
}
