import { z } from 'zod';
import { personNameSchema } from './fields.js';
import { emailSchema } from './auth.js';
import { pageQuerySchema, uuidSchema } from './common.js';

/** Phase 5A — live chat, agent inbox, canned responses, notification center (ADR-034). */

export const CHAT_MESSAGE_MAX = 2000;
const messageBody = z.string().trim().min(1, 'Mesaj boş olamaz.').max(CHAT_MESSAGE_MAX, `Mesaj en fazla ${CHAT_MESSAGE_MAX} karakter olabilir.`);

/** Visitor starts a chat from the widget (pre-chat form). */
export const chatStartSchema = z.object({
  name: personNameSchema('Adınız', 120),
  email: emailSchema.optional().or(z.literal('').transform(() => undefined)),
  message: messageBody,
  /** Page the widget was opened on. */
  path: z.string().trim().max(500).startsWith('/').optional(),
  /** Analytics visitor id, sent only when the visitor accepted analytics. */
  visitorId: uuidSchema.optional(),
  /** Proactive invitation the visitor answered (5B). */
  invitationId: uuidSchema.optional(),
});
export type ChatStartInput = z.input<typeof chatStartSchema>;

export const chatMessageSchema = z.object({ body: messageBody });
export type ChatMessageInput = z.input<typeof chatMessageSchema>;

/** Staff reply or internal note. */
export const agentMessageSchema = z.object({ body: messageBody, internal: z.boolean().default(false) });
export type AgentMessageInput = z.input<typeof agentMessageSchema>;

export const CONVERSATION_STATUSES = ['OPEN', 'PENDING', 'CLOSED'] as const;
export const CONVERSATION_STATUS_LABELS: Record<(typeof CONVERSATION_STATUSES)[number], string> = { OPEN: 'Açık', PENDING: 'Beklemede', CLOSED: 'Kapalı' };

export const conversationListQuerySchema = pageQuerySchema.extend({
  status: z.enum(CONVERSATION_STATUSES).optional(),
  /** me = assigned to me, none = unassigned, all */
  assigned: z.enum(['me', 'none', 'all']).default('all'),
  channel: z.enum(['WEB_CHAT', 'WHATSAPP']).optional(),
  q: z.string().trim().max(100).optional(),
  tag: z.string().trim().max(40).optional(),
});
export type ConversationListQuery = z.output<typeof conversationListQuerySchema>;

const tag = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .transform((t) => t.toLocaleLowerCase('tr'));

export const conversationUpdateSchema = z.object({
  status: z.enum(CONVERSATION_STATUSES).optional(),
  /** null = unassign */
  assigneeId: uuidSchema.nullable().optional(),
  tags: z.array(tag).max(10).optional(),
});
export type ConversationUpdateInput = z.input<typeof conversationUpdateSchema>;

/** Link the conversation to a CRM contact (existing id, or create from the customer's e-mail). */
export const conversationContactSchema = z.union([z.object({ contactId: uuidSchema }), z.object({ create: z.literal(true) })]);

export const cannedResponseSchema = z.object({
  title: z.string().trim().min(1, 'Başlık gerekli.').max(120),
  shortcut: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]{1,40}$/, 'Kısayol yalnızca küçük harf, rakam ve tire içerebilir.'),
  body: z.string().trim().min(1, 'Metin gerekli.').max(2000),
});
export type CannedResponseInput = z.input<typeof cannedResponseSchema>;

export const chatSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  title: z.string().trim().min(1).max(80).default('Bize yazın'),
  greeting: z.string().trim().max(300).default('Merhaba! Eğitimler, kurumsal programlar veya projeler hakkında sorularınızı yanıtlayalım.'),
  offlineMessage: z.string().trim().max(300).default('Şu anda çevrim içi değiliz. Mesajınızı bırakın, e-posta ile dönüş yapalım.'),
  /** Ask for an e-mail before chatting (always required when nobody is online). */
  requireEmail: z.boolean().default(false),
});
export type ChatSettings = z.output<typeof chatSettingsSchema>;

/* ───────────── notifications ───────────── */

export const NOTIFICATION_CHANNELS = ['IN_APP', 'EMAIL', 'PUSH'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

/**
 * Notification events. `email` = whether an e-mail copy exists; `locked` = channels that cannot be
 * turned off (security / contractual messages); `staff` = shown only to staff. Every event can also
 * go out as a web push to the user's subscribed browsers (PUSH, on by default once subscribed).
 */
export const NOTIFICATION_EVENTS = {
  ORDER_PAID: { label: 'Sipariş ve ödeme onayları', email: true, locked: ['EMAIL'], staff: false },
  LMS_ANNOUNCEMENT: { label: 'Eğitim duyuruları', email: true, locked: [], staff: false },
  LMS_SESSION: { label: 'Canlı ders hatırlatmaları ve değişiklikleri', email: true, locked: [], staff: false },
  LMS_GRADED: { label: 'Ödev değerlendirmeleri', email: true, locked: [], staff: false },
  CERTIFICATE_ISSUED: { label: 'Sertifikalar', email: true, locked: [], staff: false },
  CHAT_REPLY: { label: 'Canlı destek yanıtları', email: true, locked: [], staff: false },
  CHAT_NEW: { label: 'Yeni canlı destek görüşmesi', email: false, locked: [], staff: true },
  CHAT_ASSIGNED: { label: 'Bana atanan görüşmeler', email: true, locked: [], staff: true },
  PRIVACY_REQUEST: { label: 'Yeni KVKK başvuruları', email: true, locked: [], staff: true },
} as const satisfies Record<string, { label: string; email: boolean; locked: readonly NotificationChannel[]; staff: boolean }>;
export type NotificationEvent = keyof typeof NOTIFICATION_EVENTS;
export const NOTIFICATION_EVENT_KEYS = Object.keys(NOTIFICATION_EVENTS) as NotificationEvent[];

export const notificationPreferencesSchema = z.object({
  items: z
    .array(z.object({ eventKey: z.enum(NOTIFICATION_EVENT_KEYS as [NotificationEvent, ...NotificationEvent[]]), channel: z.enum(NOTIFICATION_CHANNELS), enabled: z.boolean() }))
    .max(40),
});
export type NotificationPreferencesInput = z.input<typeof notificationPreferencesSchema>;

/** Browser PushSubscription.toJSON() (5B). */
export const pushSubscriptionSchema = z.object({
  endpoint: z.url({ protocol: /^https$/ }).max(1000),
  keys: z.object({ p256dh: z.string().min(16).max(200), auth: z.string().min(8).max(100) }),
});
export type PushSubscriptionInput = z.input<typeof pushSubscriptionSchema>;
export const pushUnsubscribeSchema = z.object({ endpoint: z.string().max(1000) });

export const notificationListQuerySchema = z.object({
  unread: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  before: z.coerce.date().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});


/* ───────────── proactive invitations (5B) ───────────── */

const pagePattern = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^\/[^\s]*$/, 'Sayfa deseni "/" ile başlamalı, boşluk içermemeli (ör. /egitimler/*).');

export const invitationRuleSchema = z.object({
  name: z.string().trim().min(1, 'Ad gerekli.').max(120),
  isActive: z.boolean().default(true),
  delaySeconds: z.coerce.number().int().min(5).max(600).default(20),
  pagePatterns: z.array(pagePattern).max(20).default([]),
  minPageViews: z.coerce.number().int().min(1).max(50).default(1),
  returningOnly: z.boolean().default(false),
  message: z.string().trim().min(1, 'Davet metni gerekli.').max(300),
  maxPerDay: z.coerce.number().int().min(1).max(10).default(1),
  cooldownHours: z.coerce.number().int().min(0).max(168).default(24),
  sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
});
export type InvitationRuleInput = z.input<typeof invitationRuleSchema>;

/** The widget asks whether a rule may invite this visitor now. */
export const invitationClaimSchema = z.object({
  visitorId: uuidSchema,
  ruleId: uuidSchema,
  path: z.string().trim().max(500).startsWith('/'),
  pageViews: z.coerce.number().int().min(0).max(10_000).default(1),
});
export const invitationRespondSchema = z.object({ visitorId: uuidSchema, action: z.enum(['ACCEPTED', 'DISMISSED']) });
/** The visitor accepted an invitation: the conversation starts at once (ADR-056). */
export const invitationAcceptSchema = z.object({ visitorId: uuidSchema, path: z.string().trim().max(500).startsWith('/').optional() });
/** Name and e-mail left inside a running chat (ADR-056). */
export const chatContactSchema = z.object({ name: personNameSchema('Adınız', 120).optional().or(z.literal('').transform(() => undefined)), email: emailSchema });
/** An agent invites a visitor from the live visitors screen. */
export const manualInvitationSchema = z.object({ visitorId: uuidSchema, message: z.string().trim().min(1).max(300) });

/** "/egitimler/*" → prefix match, "/iletisim" → exact (trailing slash ignored), empty list → every page. */
export function pathMatches(patterns: readonly string[], path: string): boolean {
  if (!patterns.length) return true;
  const clean = (p: string) => (p.length > 1 ? p.replace(/\/+$/, '') : p);
  const target = clean(path.split(/[?#]/)[0] ?? '/');
  return patterns.some((raw) => {
    const p = clean(raw.trim());
    if (p.endsWith('*')) return target.startsWith(p.slice(0, -1));
    return target === p;
  });
}

/* ───────────── WhatsApp (5B) ───────────── */

/** Customer-service window: free-form replies only within 24 h of the customer's last message. */
export const WHATSAPP_WINDOW_MS = 24 * 3600_000;

export const whatsappTemplateSendSchema = z.object({
  templateId: uuidSchema,
  params: z.array(z.string().trim().min(1, 'Şablon değişkenleri boş olamaz.').max(500)).max(20).default([]),
});
export type WhatsappTemplateSendInput = z.input<typeof whatsappTemplateSendSchema>;

/** Start a WhatsApp conversation with a CRM contact (business-initiated: template only). */
export const whatsappStartSchema = whatsappTemplateSendSchema.extend({ contactId: uuidSchema });

/** "{{1}}" placeholders filled in order. */
export function renderTemplate(body: string, params: readonly string[]): string {
  return body.replace(/\{\{(\d+)\}\}/g, (m, n: string) => params[Number(n) - 1] ?? m);
}

/**
 * Turkish/E.164 phone → WhatsApp id (digits with country code, no "+"): "0532 123 45 67",
 * "+90 532…", "5321234567" → "905321234567". Returns null when it can't be a mobile number.
 */
export function toWaId(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let d = phone.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = `90${d.slice(1)}`;
  else if (d.length === 10 && d.startsWith('5')) d = `90${d}`;
  return d.length >= 10 && d.length <= 15 ? d : null;
}
