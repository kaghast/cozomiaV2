import { z } from 'zod';
import { emailSchema } from './auth.js';
import { pageQuerySchema } from './common.js';
import { optional, optionalPhoneSchema, personNameSchema, taxNumberSchema } from './fields.js';

const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

export const CONTACT_LIFECYCLES = ['LEAD', 'PROSPECT', 'CUSTOMER', 'ALUMNI'] as const;
export const LIFECYCLE_LABELS: Record<(typeof CONTACT_LIFECYCLES)[number], string> = {
  LEAD: 'Aday',
  PROSPECT: 'Potansiyel',
  CUSTOMER: 'Müşteri',
  ALUMNI: 'Mezun',
};

/* ───────────── Contacts & companies ───────────── */

export const contactUpsertSchema = z.object({
  type: z.enum(['INDIVIDUAL', 'CORPORATE']).default('INDIVIDUAL'),
  firstName: personNameSchema('Ad'),
  lastName: z.union([z.literal(''), personNameSchema('Soyad')]).default(''),
  email: z.union([emailSchema, z.literal('').transform(() => null), z.null()]).optional(),
  phone: optionalPhoneSchema,
  companyId: z.uuid().optional().nullable(),
  jobTitle: optText(120),
  leadSource: optText(60),
  lifecycle: z.enum(CONTACT_LIFECYCLES).default('LEAD'),
  ownerId: z.uuid().optional().nullable(),
  tagIds: z.array(z.uuid()).max(30).default([]),
});
export type ContactUpsertInput = z.output<typeof contactUpsertSchema>;

export const contactListQuerySchema = pageQuerySchema.extend({
  lifecycle: z.enum(CONTACT_LIFECYCLES).optional(),
  type: z.enum(['INDIVIDUAL', 'CORPORATE']).optional(),
  tagId: z.uuid().optional(),
  ownerId: z.union([z.uuid(), z.literal('me'), z.literal('none')]).optional(),
  companyId: z.uuid().optional(),
});
export type ContactListQuery = z.output<typeof contactListQuerySchema>;

export const companyUpsertSchema = z.object({
  name: z.string().trim().min(1, 'Kurum adı gerekli.').max(200),
  taxNumber: optional(taxNumberSchema),
  taxOffice: optText(120),
  sector: optText(120),
  size: optText(40),
  website: z.union([z.url(), z.literal('').transform(() => null), z.null()]).optional(),
  email: z.union([emailSchema, z.literal('').transform(() => null), z.null()]).optional(),
  phone: optionalPhoneSchema,
  address: optText(500),
  ownerId: z.uuid().optional().nullable(),
});
export type CompanyUpsertInput = z.output<typeof companyUpsertSchema>;

export const tagUpsertSchema = z.object({
  name: z.string().trim().min(1).max(60),
  color: z.enum(['neutral', 'accent', 'info', 'success', 'warning', 'danger']).default('neutral'),
});

/* ───────────── Notes & tasks ───────────── */

export const noteCreateSchema = z
  .object({
    contactId: z.uuid().optional(),
    companyId: z.uuid().optional(),
    leadId: z.uuid().optional(),
    body: z.string().trim().min(1, 'Not boş olamaz.').max(5000),
    isPinned: z.boolean().default(false),
  })
  .refine((n) => [n.contactId, n.companyId, n.leadId].filter(Boolean).length === 1, 'Not tek bir kayda bağlanmalı.');

export const noteUpdateSchema = z.object({ body: z.string().trim().min(1).max(5000), isPinned: z.boolean() });

export const taskUpsertSchema = z.object({
  title: z.string().trim().min(1, 'Başlık gerekli.').max(200),
  description: optText(2000),
  dueAt: z.coerce.date().optional().nullable(),
  priority: z.enum(['LOW', 'NORMAL', 'HIGH']).default('NORMAL'),
  assigneeId: z.uuid().optional().nullable(),
  contactId: z.uuid().optional().nullable(),
  companyId: z.uuid().optional().nullable(),
  leadId: z.uuid().optional().nullable(),
});
export type TaskUpsertInput = z.output<typeof taskUpsertSchema>;

export const taskStatusSchema = z.object({ status: z.enum(['OPEN', 'DONE', 'CANCELLED']) });

export const taskListQuerySchema = pageQuerySchema.extend({
  status: z.enum(['OPEN', 'DONE', 'CANCELLED']).optional(),
  assignee: z.union([z.literal('me'), z.uuid()]).optional(),
  due: z.enum(['overdue', 'today', 'week']).optional(),
  contactId: z.uuid().optional(),
  leadId: z.uuid().optional(),
});

/* ───────────── Pipelines & leads ───────────── */

export const pipelineStageSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, 'Aşama adı gerekli.').max(80),
  category: z.enum(['OPEN', 'WON', 'LOST', 'ARCHIVED']).default('OPEN'),
  probability: z.coerce.number().int().min(0).max(100).default(0),
});

export const pipelineUpsertSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    kind: z.enum(['INDIVIDUAL', 'CORPORATE']),
    stages: z.array(pipelineStageSchema).min(2, 'En az iki aşama olmalı.').max(15),
  })
  .refine((p) => p.stages.some((s) => s.category === 'OPEN'), { message: 'En az bir açık aşama olmalı.', path: ['stages'] })
  .refine((p) => p.stages.some((s) => s.category === 'WON') && p.stages.some((s) => s.category === 'LOST'), {
    message: 'Kazanıldı ve kaybedildi aşamaları olmalı.',
    path: ['stages'],
  });
export type PipelineUpsertInput = z.output<typeof pipelineUpsertSchema>;

export const leadUpsertSchema = z.object({
  title: z.string().trim().min(1, 'Başlık gerekli.').max(200),
  contactId: z.uuid({ error: 'Kişi seçin.' }),
  companyId: z.uuid().optional().nullable(),
  pipelineId: z.uuid(),
  stageId: z.uuid().optional(),
  /** Major units (TRY), stored as kuruş. */
  value: z.coerce.number().min(0).max(1_000_000_000).optional().nullable(),
  expectedCloseAt: z.coerce.date().optional().nullable(),
  ownerId: z.uuid().optional().nullable(),
  source: optText(60),
});
export type LeadUpsertInput = z.output<typeof leadUpsertSchema>;

export const leadMoveSchema = z.object({
  stageId: z.uuid(),
  lostReason: z.string().trim().max(300).optional(),
});

/* ───────────── Timeline, export, search ───────────── */

export const timelineQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
  before: z.coerce.date().optional(),
  types: z
    .string()
    .max(500)
    .optional()
    .transform((v) => (v ? v.split(',').filter(Boolean) : undefined)),
  channel: z.enum(['WEB', 'PORTAL', 'ADMIN', 'SYSTEM', 'EMAIL', 'CHAT', 'WHATSAPP', 'PAYMENT']).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  includeWeb: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
});
export type TimelineQuery = z.output<typeof timelineQuerySchema>;

export const exportQuerySchema = z.object({ format: z.enum(['csv', 'xlsx']).default('csv') });

export const searchQuerySchema = z.object({ q: z.string().trim().min(2, 'En az 2 karakter girin.').max(100) });

/* ───────────── Analytics ───────────── */

/**
 * `heartbeat` only keeps the visitor in the live list (never stored).
 * `form_submit` / `sign_up` are conversion markers sent after a successful submission (funnels).
 */
export const AD_CLICK_TYPES = ['gclid', 'gbraid', 'wbraid'] as const;
export const ANALYTICS_EVENT_TYPES = ['page_view', 'page_leave', 'cta_click', 'heartbeat', 'form_submit', 'sign_up'] as const;

const pathSchema = z
  .string()
  .max(500)
  .regex(/^\/[^\s]*$/)
  // Query strings may contain tokens or e-mails; only the path is kept.
  .transform((v) => v.split('?')[0]!.split('#')[0]!);

/**
 * Collector payload. Allow-listed fields only: no free-form properties, no form values,
 * nothing that could carry passwords, card numbers or message content (master prompt §9).
 */
export const collectSchema = z.object({
  visitorId: z.uuid(),
  sessionId: z.uuid(),
  /** The tracker only runs after analytics consent; the flag is required as an explicit assertion. */
  consent: z.literal(true),
  events: z
    .array(
      z.object({
        id: z.uuid(),
        type: z.enum(ANALYTICS_EVENT_TYPES),
        path: pathSchema,
        ts: z.coerce.date(),
        title: z.string().max(200).optional(),
        referrer: z.string().max(500).optional(),
        utm: z
          .object({
            source: z.string().max(100).optional(),
            medium: z.string().max(100).optional(),
            campaign: z.string().max(150).optional(),
            term: z.string().max(150).optional(),
            content: z.string().max(150).optional(),
          })
          .optional(),
        /** Google Ads click id on the landing URL (auto-tagging, ADR-059). */
        click: z
          .object({
            type: z.enum(AD_CLICK_TYPES),
            id: z.string().regex(/^[A-Za-z0-9_-]{1,255}$/),
          })
          .optional(),
        /** page_leave: id of the page_view being closed and time spent on it. */
        refId: z.uuid().optional(),
        durationMs: z.coerce.number().int().min(0).max(6 * 3600_000).optional(),
        /** cta_click: visible label and target (no free text). */
        label: z.string().max(120).optional(),
        href: z.string().max(500).optional(),
      }),
    )
    .min(1)
    .max(20),
});
export type CollectInput = z.output<typeof collectSchema>;

export const trafficQuerySchema = z.object({
  from: z.coerce.date(),
  to: z.coerce.date(),
});

/** Ad traffic report (ADR-059): paid clicks only, or every tagged campaign visit. */
export const adsQuerySchema = trafficQuerySchema.extend({
  scope: z.enum(['paid', 'all']).default('paid'),
});

export const funnelQuerySchema = trafficQuerySchema.extend({
  /** Session source as shown in the traffic report (utm source, referrer host or `(doğrudan)`). */
  source: z.string().trim().min(1).max(255).optional(),
  device: z.enum(['DESKTOP', 'MOBILE', 'TABLET', 'UNKNOWN']).optional(),
});
