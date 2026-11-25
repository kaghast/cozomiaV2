import { z } from 'zod';
import { richTextSchema, safeHrefSchema } from './rich-text.js';

/**
 * Page builder blocks. Each block has:
 *  - a Zod schema (API validation on save, web renderer typing),
 *  - a field descriptor list (the admin editor form is generated from it),
 *  - Turkish label/description for the block picker.
 * Adding a block = add it here + a renderer component in apps/web/src/components/blocks.
 */

const text = (max: number, label: string) => z.string().trim().min(1, `${label} gerekli.`).max(max, `${label} en fazla ${max} karakter.`);
const optText = (max: number) => z.string().trim().max(max).optional().or(z.literal('').transform(() => undefined));
const mediaId = z.uuid({ error: 'Geçersiz görsel.' });

export const linkSchema = z.object({ label: text(60, 'Bağlantı metni'), href: safeHrefSchema });
const optLink = linkSchema.optional();

export const BLOCK_SCHEMAS = {
  HERO: z.object({
    eyebrow: optText(80),
    title: text(160, 'Başlık'),
    lead: optText(400),
    mediaId: mediaId.optional(),
    layout: z.enum(['text', 'split']).default('text'),
    primaryCta: optLink,
    secondaryCta: optLink,
  }),
  RICH_TEXT: z.object({
    heading: optText(160),
    body: richTextSchema,
  }),
  TEXT_IMAGE: z.object({
    heading: optText(160),
    body: richTextSchema,
    mediaId,
    imagePosition: z.enum(['left', 'right']).default('right'),
  }),
  FEATURE_CARDS: z.object({
    heading: optText(160),
    intro: optText(400),
    columns: z.enum(['2', '3', '4']).default('3'),
    items: z
      .array(z.object({ title: text(100, 'Kart başlığı'), text: optText(400), href: safeHrefSchema.optional().or(z.literal('').transform(() => undefined)) }))
      .min(1, 'En az bir kart ekleyin.')
      .max(12),
  }),
  STATS: z.object({
    heading: optText(160),
    items: z.array(z.object({ value: text(20, 'Değer'), label: text(80, 'Etiket'), note: optText(160) })).min(1).max(8),
  }),
  CTA: z.object({
    heading: text(160, 'Başlık'),
    text: optText(400),
    cta: linkSchema,
    tone: z.enum(['default', 'accent']).default('default'),
  }),
  FAQ: z.object({
    heading: optText(160),
    items: z.array(z.object({ question: text(200, 'Soru'), answer: text(2000, 'Cevap') })).min(1).max(40),
  }),
  TESTIMONIALS: z.object({
    heading: optText(160),
    items: z.array(z.object({ quote: text(600, 'Görüş'), name: text(80, 'Ad'), role: optText(120) })).min(1).max(12),
  }),
  GALLERY: z.object({
    heading: optText(160),
    items: z.array(z.object({ mediaId, caption: optText(200) })).min(1, 'En az bir görsel ekleyin.').max(24),
  }),
  VIDEO: z.object({
    heading: optText(160),
    url: z
      .string()
      .trim()
      .refine((v) => parseVideoUrl(v) !== null, 'YouTube veya Vimeo bağlantısı girin.'),
    caption: optText(200),
  }),
  CONTACT_FORM: z.object({
    heading: optText(160),
    intro: optText(400),
    formKey: z.string().trim().regex(/^[a-z0-9-]{2,64}$/, 'Geçersiz form anahtarı.'),
  }),
  POST_LIST: z.object({
    heading: optText(160),
    limit: z.enum(['3', '6', '9']).default('3'),
    categorySlug: optText(160),
  }),
  /** Published entries of a CMS collection (ADR-030). */
  COLLECTION_LIST: z.object({
    heading: optText(160),
    intro: optText(400),
    kind: z.enum(['FAQ', 'TESTIMONIAL', 'EVENT', 'PROJECT', 'SERVICE']),
    group: optText(60),
    limit: z.enum(['3', '6', '9', '12', 'all']).default('all'),
  }),
} as const;

export type BlockType = keyof typeof BLOCK_SCHEMAS;
export const BLOCK_TYPES = Object.keys(BLOCK_SCHEMAS) as BlockType[];
export type BlockData<T extends BlockType> = z.output<(typeof BLOCK_SCHEMAS)[T]>;

export const blockInputSchema = z
  .object({
    id: z.uuid().optional(),
    type: z.enum(BLOCK_TYPES as [BlockType, ...BlockType[]]),
    isVisible: z.boolean().default(true),
    data: z.unknown(),
  })
  .transform((b, ctx) => {
    const parsed = BLOCK_SCHEMAS[b.type].safeParse(b.data);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) ctx.addIssue({ ...issue, path: ['data', ...issue.path] } as never);
      return z.NEVER;
    }
    return { ...b, data: parsed.data as Record<string, unknown> };
  });
export type BlockInput = z.input<typeof blockInputSchema>;

/** Media ids referenced by a block (for resolving URLs and preventing deletion of used media). */
export function blockMediaIds(type: string, data: Record<string, unknown>): string[] {
  const ids: string[] = [];
  if (typeof data.mediaId === 'string') ids.push(data.mediaId);
  if (type === 'GALLERY' && Array.isArray(data.items)) {
    for (const it of data.items as { mediaId?: unknown }[]) if (typeof it.mediaId === 'string') ids.push(it.mediaId);
  }
  return ids;
}

export function parseVideoUrl(url: string): { provider: 'youtube' | 'vimeo'; id: string } | null {
  const yt = url.match(/^https:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([\w-]{11})/);
  if (yt) return { provider: 'youtube', id: yt[1]! };
  const vm = url.match(/^https:\/\/(?:www\.)?vimeo\.com\/(\d{6,12})/);
  if (vm) return { provider: 'vimeo', id: vm[1]! };
  return null;
}

/* ───────────── Admin editor descriptors ───────────── */

export type FieldDescriptor =
  | { name: string; label: string; kind: 'text' | 'textarea' | 'url' | 'datetime' | 'checkbox'; required?: boolean; hint?: string }
  | { name: string; label: string; kind: 'richtext' | 'media' | 'link'; required?: boolean; hint?: string }
  | { name: string; label: string; kind: 'select'; options: { value: string; label: string }[]; required?: boolean; hint?: string }
  | { name: string; label: string; kind: 'list'; itemLabel: string; fields: FieldDescriptor[]; max: number; hint?: string };

export interface BlockDescriptor {
  type: BlockType;
  label: string;
  description: string;
  fields: FieldDescriptor[];
  /** Default data for a freshly added block. */
  defaults: Record<string, unknown>;
}

const heading: FieldDescriptor = { name: 'heading', label: 'Bölüm başlığı', kind: 'text' };

export const BLOCK_DESCRIPTORS: BlockDescriptor[] = [
  {
    type: 'HERO',
    label: 'Giriş (Hero)',
    description: 'Sayfanın üstünde büyük başlık, açıklama ve butonlar.',
    fields: [
      { name: 'eyebrow', label: 'Üst etiket', kind: 'text' },
      { name: 'title', label: 'Başlık', kind: 'text', required: true },
      { name: 'lead', label: 'Açıklama', kind: 'textarea' },
      { name: 'mediaId', label: 'Görsel', kind: 'media' },
      { name: 'layout', label: 'Yerleşim', kind: 'select', options: [{ value: 'text', label: 'Yalnızca metin' }, { value: 'split', label: 'Metin + görsel' }] },
      { name: 'primaryCta', label: 'Birincil buton', kind: 'link' },
      { name: 'secondaryCta', label: 'İkincil buton', kind: 'link' },
    ],
    defaults: { title: 'Yeni başlık', layout: 'text' },
  },
  {
    type: 'RICH_TEXT',
    label: 'Metin',
    description: 'Başlıklar, paragraflar, listeler ve bağlantılar.',
    fields: [heading, { name: 'body', label: 'İçerik', kind: 'richtext', required: true }],
    defaults: { body: { type: 'doc', content: [] } },
  },
  {
    type: 'TEXT_IMAGE',
    label: 'Metin ve görsel',
    description: 'Yan yana metin ve görsel.',
    fields: [
      heading,
      { name: 'body', label: 'İçerik', kind: 'richtext', required: true },
      { name: 'mediaId', label: 'Görsel', kind: 'media', required: true },
      { name: 'imagePosition', label: 'Görsel konumu', kind: 'select', options: [{ value: 'right', label: 'Sağda' }, { value: 'left', label: 'Solda' }] },
    ],
    defaults: { body: { type: 'doc', content: [] }, imagePosition: 'right' },
  },
  {
    type: 'FEATURE_CARDS',
    label: 'Özellik kartları',
    description: 'Hizmetler, avantajlar veya süreç adımları için kart ızgarası.',
    fields: [
      heading,
      { name: 'intro', label: 'Giriş metni', kind: 'textarea' },
      { name: 'columns', label: 'Sütun sayısı', kind: 'select', options: [{ value: '2', label: '2' }, { value: '3', label: '3' }, { value: '4', label: '4' }] },
      {
        name: 'items',
        label: 'Kartlar',
        kind: 'list',
        itemLabel: 'Kart',
        max: 12,
        fields: [
          { name: 'title', label: 'Başlık', kind: 'text', required: true },
          { name: 'text', label: 'Açıklama', kind: 'textarea' },
          { name: 'href', label: 'Bağlantı (isteğe bağlı)', kind: 'url' },
        ],
      },
    ],
    defaults: { columns: '3', items: [{ title: 'Kart başlığı' }] },
  },
  {
    type: 'STATS',
    label: 'İstatistikler',
    description: 'Öne çıkan sayılar.',
    fields: [
      heading,
      {
        name: 'items',
        label: 'Sayılar',
        kind: 'list',
        itemLabel: 'Sayı',
        max: 8,
        fields: [
          { name: 'value', label: 'Değer', kind: 'text', required: true, hint: 'ör. 1.200+' },
          { name: 'label', label: 'Etiket', kind: 'text', required: true },
          { name: 'note', label: 'Not', kind: 'text' },
        ],
      },
    ],
    defaults: { items: [{ value: '0', label: 'Etiket' }] },
  },
  {
    type: 'CTA',
    label: 'Eylem çağrısı',
    description: 'Ziyaretçiyi bir sonraki adıma yönlendiren bant.',
    fields: [
      { name: 'heading', label: 'Başlık', kind: 'text', required: true },
      { name: 'text', label: 'Metin', kind: 'textarea' },
      { name: 'cta', label: 'Buton', kind: 'link', required: true },
      { name: 'tone', label: 'Görünüm', kind: 'select', options: [{ value: 'default', label: 'Koyu' }, { value: 'accent', label: 'Vurgu rengi' }] },
    ],
    defaults: { heading: 'Başlık', cta: { label: 'İletişime geçin', href: '/iletisim' }, tone: 'default' },
  },
  {
    type: 'FAQ',
    label: 'Sıkça sorulan sorular',
    description: 'Açılır-kapanır soru ve cevaplar (arama motorları için yapısal veri üretir).',
    fields: [
      heading,
      {
        name: 'items',
        label: 'Sorular',
        kind: 'list',
        itemLabel: 'Soru',
        max: 40,
        fields: [
          { name: 'question', label: 'Soru', kind: 'text', required: true },
          { name: 'answer', label: 'Cevap', kind: 'textarea', required: true },
        ],
      },
    ],
    defaults: { items: [{ question: 'Soru', answer: 'Cevap' }] },
  },
  {
    type: 'TESTIMONIALS',
    label: 'Katılımcı görüşleri',
    description: 'Gerçek katılımcı/müşteri görüşleri (izin alınmış olmalı).',
    fields: [
      heading,
      {
        name: 'items',
        label: 'Görüşler',
        kind: 'list',
        itemLabel: 'Görüş',
        max: 12,
        fields: [
          { name: 'quote', label: 'Görüş', kind: 'textarea', required: true },
          { name: 'name', label: 'Ad', kind: 'text', required: true },
          { name: 'role', label: 'Unvan / kurum', kind: 'text' },
        ],
      },
    ],
    defaults: { items: [{ quote: 'Görüş', name: 'Ad Soyad' }] },
  },
  {
    type: 'GALLERY',
    label: 'Görsel galerisi',
    description: 'Görsel ızgarası.',
    fields: [
      heading,
      {
        name: 'items',
        label: 'Görseller',
        kind: 'list',
        itemLabel: 'Görsel',
        max: 24,
        fields: [
          { name: 'mediaId', label: 'Görsel', kind: 'media', required: true },
          { name: 'caption', label: 'Açıklama', kind: 'text' },
        ],
      },
    ],
    defaults: { items: [] },
  },
  {
    type: 'VIDEO',
    label: 'Video',
    description: 'YouTube veya Vimeo videosu (ziyaretçi tıklayana kadar üçüncü taraf yüklenmez).',
    fields: [heading, { name: 'url', label: 'Video bağlantısı', kind: 'url', required: true }, { name: 'caption', label: 'Açıklama', kind: 'text' }],
    defaults: { url: '' },
  },
  {
    type: 'CONTACT_FORM',
    label: 'İletişim formu',
    description: 'Gönderimler Yönetim → Form gönderimleri ekranına düşer.',
    fields: [
      heading,
      { name: 'intro', label: 'Giriş metni', kind: 'textarea' },
      { name: 'formKey', label: 'Form', kind: 'select', options: [{ value: 'contact', label: 'Genel iletişim' }, { value: 'corporate-training', label: 'Kurumsal eğitim talebi' }] },
    ],
    defaults: { formKey: 'contact' },
  },
  {
    type: 'POST_LIST',
    label: 'Son yazılar',
    description: 'Blogdan en son yayınlanan yazılar.',
    fields: [
      heading,
      { name: 'limit', label: 'Adet', kind: 'select', options: [{ value: '3', label: '3' }, { value: '6', label: '6' }, { value: '9', label: '9' }] },
      { name: 'categorySlug', label: 'Kategori (kısa ad, isteğe bağlı)', kind: 'text' },
    ],
    defaults: { limit: '3' },
  },
  {
    type: 'COLLECTION_LIST',
    label: 'Koleksiyon listesi',
    description: 'Yönetim → İçerik → Koleksiyonlar bölümünde yayında olan kayıtlar: SSS, görüşler, etkinlikler, projeler, hizmetler.',
    fields: [
      heading,
      { name: 'intro', label: 'Giriş metni', kind: 'textarea' },
      {
        name: 'kind',
        label: 'Koleksiyon',
        kind: 'select',
        options: [
          { value: 'FAQ', label: 'Sıkça sorulan sorular' },
          { value: 'TESTIMONIAL', label: 'Katılımcı görüşleri' },
          { value: 'EVENT', label: 'Yaklaşan etkinlikler' },
          { value: 'PROJECT', label: 'Projeler' },
          { value: 'SERVICE', label: 'Hizmetler' },
        ],
      },
      { name: 'group', label: 'Grup (isteğe bağlı)', kind: 'text', hint: 'Yalnızca bu gruptaki kayıtları göster (ör. SSS konusu).' },
      { name: 'limit', label: 'Adet', kind: 'select', options: [{ value: 'all', label: 'Tümü' }, { value: '3', label: '3' }, { value: '6', label: '6' }, { value: '9', label: '9' }, { value: '12', label: '12' }] },
    ],
    defaults: { kind: 'FAQ', limit: 'all' },
  },
];
