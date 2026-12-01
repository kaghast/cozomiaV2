import { z } from 'zod';
import { type FieldDescriptor } from './blocks.js';
import { richTextSchema, safeHrefSchema } from './rich-text.js';

/**
 * Reusable content collections (ADR-030). Common columns (title, slug, summary, group, cover,
 * status) live on `collection_items`; kind-specific fields are validated here and stored in
 * `data`. The admin form is generated from COLLECTION_DESCRIPTORS (same renderer as blocks).
 */

export const COLLECTION_KINDS = ['FAQ', 'TESTIMONIAL', 'EVENT', 'PROJECT', 'SERVICE', 'LABS_PROJECT'] as const;
export type CollectionKind = (typeof COLLECTION_KINDS)[number];

const text = (max: number, label: string) => z.string().trim().min(1, `${label} gerekli.`).max(max, `${label} en fazla ${max} karakter.`);
const optText = (max: number) => z.string().trim().max(max).optional().or(z.literal('').transform(() => undefined));
const optHref = safeHrefSchema.optional().or(z.literal('').transform(() => undefined));
const emptyDoc = { type: 'doc', content: [] };

export const COLLECTION_SCHEMAS = {
  FAQ: z.object({ answer: text(3000, 'Cevap') }),
  TESTIMONIAL: z.object({
    quote: text(800, 'Görüş'),
    role: optText(120),
    /** Publishing a person's words needs their permission (KVKK). */
    consentConfirmed: z.literal(true, { error: 'Kişinin yayın iznini onaylayın.' }),
  }),
  EVENT: z
    .object({
      startsAt: z.coerce.date({ error: 'Başlangıç tarihi gerekli.' }),
      endsAt: z.union([z.null(), z.literal(''), z.coerce.date()]).optional().transform((v) => (v instanceof Date ? v : undefined)),
      location: optText(200),
      isOnline: z.boolean().default(false),
      registrationUrl: optHref,
      body: richTextSchema.default(emptyDoc as never),
    })
    .refine((e) => !e.endsAt || e.endsAt >= e.startsAt, { path: ['endsAt'], message: 'Bitiş başlangıçtan önce olamaz.' }),
  PROJECT: z.object({
    client: optText(120),
    year: optText(10),
    body: richTextSchema.default(emptyDoc as never),
    gallery: z.array(z.object({ mediaId: z.uuid({ error: 'Geçersiz görsel.' }), caption: optText(200) })).max(24).default([]),
  }),
  SERVICE: z.object({
    body: richTextSchema.default(emptyDoc as never),
    href: optHref,
  }),
  /** Labs product or education technology (ADR-049). */
  LABS_PROJECT: z.object({
    category: z.enum(['PRODUCT', 'EDTECH'], { error: 'Grup seçin.' }),
    href: optHref,
    showInMenu: z.boolean().default(false),
    menuDescription: optText(120),
    badge: optText(30),
  }),
} as const;

/** The two Labs groups, in display order (“Tüm Labs projeleri” page and the LABS mega menu). */
export const LABS_CATEGORIES = [
  { key: 'PRODUCT', label: 'Dijital ürünlerimiz' },
  { key: 'EDTECH', label: 'Eğitim teknolojilerimiz' },
] as const;
export type LabsCategory = (typeof LABS_CATEGORIES)[number]['key'];

const slug = z
  .string()
  .trim()
  .max(200)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Yalnızca küçük harf, rakam ve tire kullanın.');

export const collectionItemSchema = z
  .object({
    kind: z.enum(COLLECTION_KINDS),
    status: z.enum(['DRAFT', 'PUBLISHED']).default('DRAFT'),
    title: text(200, 'Başlık'),
    slug: slug.optional().nullable().or(z.literal('').transform(() => null)),
    summary: optText(500).nullable(),
    group: optText(60).nullable(),
    coverMediaId: z.uuid().optional().nullable(),
    data: z.unknown(),
  })
  .transform((item, ctx) => {
    const d = COLLECTION_DESCRIPTORS[item.kind];
    if (d.hasPage && !item.slug) ctx.addIssue({ code: 'custom', path: ['slug'], message: 'Kısa ad gerekli.' });
    const parsed = COLLECTION_SCHEMAS[item.kind].safeParse(item.data ?? {});
    if (!parsed.success) {
      for (const issue of parsed.error.issues) ctx.addIssue({ ...issue, path: ['data', ...issue.path] } as never);
      return z.NEVER;
    }
    return { ...item, slug: d.hasPage ? (item.slug ?? null) : null, data: parsed.data as Record<string, unknown> };
  });
export type CollectionItemInput = z.output<typeof collectionItemSchema>;

export const collectionReorderSchema = z.object({ ids: z.array(z.uuid()).min(1).max(500) });

export interface CollectionDescriptor {
  label: string;
  /** Plural label for menus/lists. */
  plural: string;
  titleLabel: string;
  /** Has its own public page (/projeler/…, /etkinlikler/…). */
  hasPage: boolean;
  publicPath?: string;
  hasCover: boolean;
  /** Shows the free “group” field (default true). */
  hasGroup?: boolean;
  summaryLabel?: string;
  fields: FieldDescriptor[];
  defaults: Record<string, unknown>;
}

export const COLLECTION_DESCRIPTORS: Record<CollectionKind, CollectionDescriptor> = {
  FAQ: {
    label: 'Soru',
    plural: 'Sıkça sorulan sorular',
    titleLabel: 'Soru',
    hasPage: false,
    hasCover: false,
    fields: [{ name: 'answer', label: 'Cevap', kind: 'textarea', required: true }],
    defaults: {},
  },
  TESTIMONIAL: {
    label: 'Görüş',
    plural: 'Katılımcı görüşleri',
    titleLabel: 'Ad soyad',
    hasPage: false,
    hasCover: true,
    fields: [
      { name: 'quote', label: 'Görüş', kind: 'textarea', required: true },
      { name: 'role', label: 'Unvan / kurum / program', kind: 'text' },
      { name: 'consentConfirmed', label: 'Kişiden yayın izni alındı', kind: 'checkbox', required: true },
    ],
    defaults: {},
  },
  EVENT: {
    label: 'Etkinlik',
    plural: 'Etkinlikler',
    titleLabel: 'Etkinlik adı',
    hasPage: true,
    publicPath: '/etkinlikler',
    hasCover: true,
    summaryLabel: 'Kısa açıklama',
    fields: [
      { name: 'startsAt', label: 'Başlangıç', kind: 'datetime', required: true },
      { name: 'endsAt', label: 'Bitiş', kind: 'datetime' },
      { name: 'location', label: 'Yer', kind: 'text' },
      { name: 'isOnline', label: 'Çevrim içi etkinlik', kind: 'checkbox' },
      { name: 'registrationUrl', label: 'Kayıt bağlantısı', kind: 'url' },
      { name: 'body', label: 'Ayrıntılar', kind: 'richtext' },
    ],
    defaults: { isOnline: false, body: { type: 'doc', content: [] } },
  },
  PROJECT: {
    label: 'Proje',
    plural: 'Projeler',
    titleLabel: 'Proje adı',
    hasPage: true,
    publicPath: '/projeler',
    hasCover: true,
    summaryLabel: 'Kısa açıklama',
    fields: [
      { name: 'client', label: 'Müşteri / kurum', kind: 'text' },
      { name: 'year', label: 'Yıl', kind: 'text' },
      { name: 'body', label: 'Proje anlatımı', kind: 'richtext' },
      {
        name: 'gallery',
        label: 'Galeri',
        kind: 'list',
        itemLabel: 'Görsel',
        max: 24,
        fields: [
          { name: 'mediaId', label: 'Görsel', kind: 'media', required: true },
          { name: 'caption', label: 'Açıklama', kind: 'text' },
        ],
      },
    ],
    defaults: { body: { type: 'doc', content: [] }, gallery: [] },
  },
  SERVICE: {
    label: 'Hizmet',
    plural: 'Hizmetler',
    titleLabel: 'Hizmet adı',
    hasPage: false,
    hasCover: true,
    summaryLabel: 'Kısa açıklama',
    fields: [
      { name: 'body', label: 'Açıklama', kind: 'richtext' },
      { name: 'href', label: 'Bağlantı (ör. ilgili sayfa)', kind: 'url' },
    ],
    defaults: { body: { type: 'doc', content: [] } },
  },
  LABS_PROJECT: {
    label: 'Labs projesi',
    plural: 'Labs projeleri',
    titleLabel: 'Ürün adı',
    hasPage: false,
    hasCover: true,
    hasGroup: false,
    summaryLabel: 'Kısa açıklama (Tüm Labs projeleri sayfasında)',
    fields: [
      {
        name: 'category',
        label: 'Labs grubu',
        kind: 'select',
        required: true,
        options: [
          { value: 'PRODUCT', label: 'Dijital ürünlerimiz' },
          { value: 'EDTECH', label: 'Eğitim teknolojilerimiz' },
        ],
      },
      { name: 'href', label: 'Bağlantı (ürün sayfası)', kind: 'url', hint: 'ör. /dointeractive ya da https://…' },
      { name: 'showInMenu', label: 'LABS mega menüsünde göster', kind: 'checkbox', hint: 'İşaretli ürünler menüde, sıralamadaki yerleriyle gösterilir. Hepsi “Tüm Labs projeleri” sayfasında listelenir.' },
      { name: 'menuDescription', label: 'Menüdeki kısa açıklama', kind: 'text', hint: 'Boşsa açıklama gösterilmez.' },
      { name: 'badge', label: 'Rozet', kind: 'text', hint: 'ör. Yeni, Beta, Yakında' },
    ],
    defaults: { category: 'PRODUCT', showInMenu: false },
  },
};

/** Media referenced by an item's kind-specific data (cover is a column). */
export function collectionMediaIds(kind: string, data: Record<string, unknown>): string[] {
  if (kind === 'PROJECT' && Array.isArray(data.gallery)) return (data.gallery as { mediaId?: unknown }[]).flatMap((g) => (typeof g.mediaId === 'string' ? [g.mediaId] : []));
  return [];
}
