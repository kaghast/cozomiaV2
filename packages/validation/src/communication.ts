import { z } from 'zod';
import { emailSchema } from './auth.js';
import { pageQuerySchema, uuidSchema } from './common.js';

/** Phase 5A — live chat, agent inbox, canned responses, notification center (ADR-034). */

export const CHAT_MESSAGE_MAX = 2000;
const messageBody = z.string().trim().min(1, 'Mesaj boş olamaz.').max(CHAT_MESSAGE_MAX, `Mesaj en fazla ${CHAT_MESSAGE_MAX} karakter olabilir.`);

/** Visitor starts a chat from the widget (pre-chat form). */
export const chatStartSchema = z.object({
  name: z.string().trim().min(1, 'Adınızı yazın.').max(120),
  email: emailSchema.optional().or(z.literal('').transform(() => undefined)),
  message: messageBody,
  /** Page the widget was opened on. */
  path: z.string().trim().max(500).startsWith('/').optional(),
  /** Analytics visitor id, sent only when the visitor accepted analytics. */
  visitorId: uuidSchema.optional(),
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

export const NOTIFICATION_CHANNELS = ['IN_APP', 'EMAIL'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

/**
 * Notification events. `email` = whether an e-mail copy exists; `locked` = channels that cannot be
 * turned off (security / contractual messages); `staff` = shown only to staff.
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
} as const satisfies Record<string, { label: string; email: boolean; locked: readonly NotificationChannel[]; staff: boolean }>;
export type NotificationEvent = keyof typeof NOTIFICATION_EVENTS;
export const NOTIFICATION_EVENT_KEYS = Object.keys(NOTIFICATION_EVENTS) as NotificationEvent[];

export const notificationPreferencesSchema = z.object({
  items: z
    .array(z.object({ eventKey: z.enum(NOTIFICATION_EVENT_KEYS as [NotificationEvent, ...NotificationEvent[]]), channel: z.enum(NOTIFICATION_CHANNELS), enabled: z.boolean() }))
    .max(40),
});
export type NotificationPreferencesInput = z.input<typeof notificationPreferencesSchema>;

export const notificationListQuerySchema = z.object({
  unread: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  before: z.coerce.date().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

