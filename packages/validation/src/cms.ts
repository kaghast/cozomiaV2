import { z } from 'zod';
import { blockInputSchema } from './blocks.js';
import { emailSchema } from './auth.js';
import { mobilePhoneSchema, normalizePhone, personNameSchema } from './fields.js';
import { pageQuerySchema } from './common.js';
import { richTextSchema, safeHrefSchema } from './rich-text.js';

/** URL-safe slug: lowercase ASCII, digits and hyphens (Turkish characters are transliterated). */
export const slugSchema = z
  .string()
  .trim()
  .min(1, 'Kısa ad (slug) gerekli.')
  .max(160)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Yalnızca küçük harf, rakam ve tire kullanın.');

const TR_MAP: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', i: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };

export function slugify(input: string): string {
  return input
    .toLocaleLowerCase('tr')
    .replace(/[çğıiöşüâîû]/g, (c) => TR_MAP[c] ?? c)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 160);
}

const seoFields = {
  seoTitle: z.string().trim().max(200).optional().nullable(),
  seoDescription: z.string().trim().max(320, 'Açıklama en fazla 320 karakter.').optional().nullable(),
  noindex: z.boolean().default(false),
};

/* ───────────── Pages ───────────── */

export const pageTemplateSchema = z.enum(['DEFAULT', 'LANDING', 'LEGAL']);

export const pageUpsertSchema = z.object({
  title: z.string().trim().min(1, 'Başlık gerekli.').max(200),
  slug: slugSchema,
  template: pageTemplateSchema.default('DEFAULT'),
  ogImageId: z.uuid().optional().nullable(),
  ...seoFields,
  blocks: z.array(blockInputSchema).max(60, 'Bir sayfada en fazla 60 blok olabilir.').default([]),
});
export type PageUpsertInput = z.input<typeof pageUpsertSchema>;

export const publishSchema = z.object({
  /** Omit to publish now; a future date schedules publication. */
  publishAt: z.coerce.date().optional(),
  note: z.string().trim().max(200).optional(),
});
export type PublishInput = z.input<typeof publishSchema>;

export const contentListQuerySchema = pageQuerySchema.extend({
  status: z.enum(['DRAFT', 'PUBLISHED', 'SCHEDULED', 'ARCHIVED']).optional(),
});

/* ───────────── Posts ───────────── */

export const postUpsertSchema = z.object({
  title: z.string().trim().min(1, 'Başlık gerekli.').max(200),
  slug: slugSchema,
  excerpt: z.string().trim().max(500).optional().nullable(),
  body: richTextSchema,
  coverMediaId: z.uuid().optional().nullable(),
  isFeatured: z.boolean().default(false),
  categoryIds: z.array(z.uuid()).max(10).default([]),
  tagIds: z.array(z.uuid()).max(30).default([]),
  ...seoFields,
});
export type PostUpsertInput = z.input<typeof postUpsertSchema>;

export const taxonomyUpsertSchema = z.object({
  kind: z.enum(['CATEGORY', 'TAG']),
  name: z.string().trim().min(1, 'Ad gerekli.').max(120),
  slug: slugSchema,
  description: z.string().trim().max(500).optional().nullable(),
});
export type TaxonomyUpsertInput = z.input<typeof taxonomyUpsertSchema>;

/* ───────────── Media ───────────── */

export const mediaUpdateSchema = z.object({
  alt: z.string().trim().max(300).optional().nullable(),
  caption: z.string().trim().max(500).optional().nullable(),
  /** Focal point in percent; used as object-position when the image is cropped. */
  focalX: z.coerce.number().int().min(0).max(100).optional(),
  focalY: z.coerce.number().int().min(0).max(100).optional(),
  /** null = no folder. */
  folderId: z.uuid().optional().nullable(),
});
export const mediaListQuerySchema = pageQuerySchema.extend({
  kind: z.enum(['IMAGE', 'DOCUMENT']).optional(),
  /** Folder id, or `none` for files outside any folder. */
  folder: z.union([z.uuid(), z.literal('none')]).optional(),
});
export const mediaFolderSchema = z.object({ name: z.string().trim().min(1, 'Klasör adı gerekli.').max(120) });
export const redirectHitsSchema = z.object({ hits: z.array(z.object({ fromPath: z.string().max(500), count: z.number().int().min(1).max(100_000) })).min(1).max(500) });

/* ───────────── Navigation & redirects ───────────── */

export const NAV_ITEM_STYLES = ['DEFAULT', 'MUTED'] as const;
export type NavItemStyle = (typeof NAV_ITEM_STYLES)[number];
/**
 * Mega-menu column types (ADR-039): LINKS = heading + links; NEXT_PROGRAM = the soonest upcoming
 * published cohort, filled automatically (its links are a fallback when nothing is scheduled);
 * CTA = links shown as buttons (the first one highlighted).
 */
export const NAV_COLUMN_STYLES = ['LINKS', 'NEXT_PROGRAM', 'CTA'] as const;
export type NavColumnStyle = (typeof NAV_COLUMN_STYLES)[number];
export const NAV_COLUMN_STYLE_LABELS: Record<NavColumnStyle, string> = {
  LINKS: 'Bağlantı listesi',
  NEXT_PROGRAM: 'En yakın tarihli eğitim (otomatik)',
  CTA: 'Buton(lar)',
};

const navLinkFields = {
  label: z.string().trim().min(1, 'Etiket gerekli.').max(80),
  pageId: z.uuid().optional().nullable(),
  url: z.union([z.literal('').transform(() => null), safeHrefSchema]).optional().nullable(),
  openInNewTab: z.boolean().default(false),
};
const oneTarget = (i: { pageId?: string | null; url?: string | null }) => Boolean(i.pageId) !== Boolean(i.url);
const atMostOneTarget = (i: { pageId?: string | null; url?: string | null }) => !(i.pageId && i.url);
const TARGET_MSG = { message: 'Bir sayfa veya bağlantı seçin (ikisi birden değil).', path: ['url'] };

/** A link inside a mega-menu column. MUTED = small "see all" style link. */
export const navigationLinkSchema = z
  .object({
    ...navLinkFields,
    description: z.string().trim().max(160).optional().nullable(),
    style: z.enum(NAV_ITEM_STYLES).default('DEFAULT'),
  })
  .refine(oneTarget, TARGET_MSG);

/** Mega-menu column: a heading (optionally linked) and its links. */
export const navigationColumnSchema = z
  .object({ ...navLinkFields, style: z.enum(NAV_COLUMN_STYLES).default('LINKS'), items: z.array(navigationLinkSchema).max(12).default([]) })
  .refine(atMostOneTarget, TARGET_MSG);

/**
 * Top-level menu item. With `columns` it opens a mega menu (the item itself may still link to an
 * overview page); without columns it must link somewhere.
 */
export const navigationItemSchema = z
  .object({ ...navLinkFields, columns: z.array(navigationColumnSchema).max(4).default([]) })
  .refine((i) => (i.columns.length ? atMostOneTarget(i) : oneTarget(i)), TARGET_MSG);

export const navigationUpdateSchema = z.object({ items: z.array(navigationItemSchema).max(30) });
export type NavigationUpdateInput = z.output<typeof navigationUpdateSchema>;

const pathSchema = z
  .string()
  .trim()
  .max(500)
  .regex(/^\/[^\s?#]*$/, 'Yol / ile başlamalı, boşluk, ? veya # içermemeli.');

export const redirectUpsertSchema = z
  .object({
    fromPath: pathSchema,
    toPath: z.string().trim().max(500).refine((v) => /^(\/(?!\/)|https:\/\/)/.test(v), 'Hedef / veya https:// ile başlamalı.'),
    statusCode: z.union([z.literal(301), z.literal(302)]).default(301),
  })
  .refine((r) => r.fromPath !== r.toPath, { message: 'Kaynak ve hedef aynı olamaz.', path: ['toPath'] });
export type RedirectUpsertInput = z.input<typeof redirectUpsertSchema>;

/* ───────────── Site settings ───────────── */

export const siteSettingsSchema = z.object({
  siteName: z.string().trim().min(1).max(80),
  tagline: z.string().trim().max(200).default(''),
  /** Short slogan on the left of the top bar (above the header). */
  topBarText: z.string().trim().max(120).default('Anlamak. Tasarlamak. Üretmek.'),
  defaultSeoDescription: z.string().trim().max(320).default(''),
  defaultOgImageId: z.uuid().optional().nullable(),
  contactEmail: z.union([emailSchema, z.literal('')]).default(''),
  /** Kept as typed for display (e.g. "0532 682 07 17"), but must be a real number. */
  contactPhone: z
    .string()
    .trim()
    .max(30)
    .refine((v) => v === '' || normalizePhone(v) !== null, 'Geçerli bir telefon numarası girin (ör. 0532 682 07 17).')
    .default(''),
  address: z.string().trim().max(300).default(''),
  social: z
    .object({
      instagram: z.union([z.url(), z.literal('')]).default(''),
      linkedin: z.union([z.url(), z.literal('')]).default(''),
      youtube: z.union([z.url(), z.literal('')]).default(''),
      x: z.union([z.url(), z.literal('')]).default(''),
    })
    .default({ instagram: '', linkedin: '', youtube: '', x: '' }),
});
export type SiteSettings = z.output<typeof siteSettingsSchema>;
export type SiteSettingsInput = z.input<typeof siteSettingsSchema>;

/* ───────────── Forms & consent (public) ───────────── */

export const formSubmissionSchema = z.object({
  name: personNameSchema('Ad soyad', 160).refine((v) => v.length >= 2, 'Adınızı girin.'),
  email: emailSchema,
  /** Mobile phone (required), normalized to +90… */
  phone: mobilePhoneSchema,
  company: z.string().trim().max(160).optional(),
  subject: z.string().trim().max(200).optional(),
  message: z.string().trim().min(10, 'Mesajınız en az 10 karakter olmalı.').max(5000),
  privacyAck: z.literal(true, { error: 'Aydınlatma metnini onaylamanız gerekiyor.' }),
  marketingConsent: z.boolean().default(false),
  pagePath: z.string().max(500).optional(),
  /** Honeypot: real users never fill this hidden field. */
  website: z.string().max(200).optional(),
});
export type FormSubmissionInput = z.input<typeof formSubmissionSchema>;

export const formSubmissionStatusSchema = z.object({
  status: z.enum(['NEW', 'IN_PROGRESS', 'DONE', 'SPAM']),
  internalNote: z.string().trim().max(2000).optional().nullable(),
});

export const formDefinitionUpdateSchema = z.object({
  title: z.string().trim().min(1).max(120),
  successMessage: z.string().trim().min(1).max(500),
  notifyEmail: z.union([emailSchema, z.literal('')]).optional().nullable(),
  isActive: z.boolean(),
});

export const COOKIE_CONSENT_VERSION = '2026-01';

export const consentSubmitSchema = z.object({
  consentId: z.uuid(),
  analytics: z.boolean(),
  marketing: z.boolean(),
  policyVersion: z.string().max(32),
});
export type ConsentSubmitInput = z.input<typeof consentSubmitSchema>;
