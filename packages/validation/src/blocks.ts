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

/** Section chrome shared by most blocks (design `_html`: numbered section label, background, anchor). */
const section = {
  /** Section label next to the auto number ("01 — Metodoloji"). */
  eyebrow: optText(60),
  background: z.enum(['plain', 'wash', 'dark']).default('plain'),
  /** In-page anchor (`/#iletisim`), used by menus. */
  anchor: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]{1,40}$/, 'Çapa yalnızca küçük harf, rakam ve tire içerebilir.')
    .optional()
    .or(z.literal('').transform(() => undefined)),
};
const optHref = safeHrefSchema.optional().or(z.literal('').transform(() => undefined));
const icon = optText(30);

export const BLOCK_SCHEMAS = {
  HERO: z.object({
    eyebrow: optText(80),
    title: text(160, 'Başlık'),
    lead: optText(400),
    mediaId: mediaId.optional(),
    /** text | split (image) | orbit (brand illustration with three labels). */
    layout: z.enum(['text', 'split', 'orbit']).default('text'),
    visualLabels: optText(80),
    sideLabel: optText(80),
    primaryCta: optLink,
    secondaryCta: optLink,
    stats: z.array(z.object({ value: text(20, 'Değer'), label: text(60, 'Etiket') })).max(4).optional(),
  }),
  RICH_TEXT: z.object({
    ...section,
    heading: optText(160),
    body: richTextSchema,
  }),
  TEXT_IMAGE: z.object({
    ...section,
    heading: optText(160),
    body: richTextSchema,
    mediaId,
    imagePosition: z.enum(['left', 'right']).default('right'),
  }),
  FEATURE_CARDS: z.object({
    ...section,
    heading: optText(160),
    intro: optText(400),
    columns: z.enum(['2', '3', '4']).default('3'),
    items: z
      .array(
        z.object({
          title: text(100, 'Kart başlığı'),
          text: optText(400),
          href: optHref,
          linkLabel: optText(60),
          icon,
          tag: optText(40),
          tags: optText(200),
          value: optText(12),
          valueUnit: optText(12),
          tone: z.enum(['light', 'dark', 'red']).default('light'),
          span: z.enum(['auto', 'half', 'wide', 'full']).default('auto'),
        }),
      )
      .min(1, 'En az bir kart ekleyin.')
      .max(12),
  }),
  FEATURE_LIST: z.object({
    ...section,
    heading: text(160, 'Başlık'),
    lead: optText(600),
    items: z.array(z.object({ title: text(120, 'Başlık'), text: optText(400), icon })).min(1).max(8),
  }),
  METHOD: z.object({
    ...section,
    heading: optText(160),
    intro: optText(400),
    items: z.array(z.object({ word: text(60, 'Kelime'), text: optText(300) })).min(1).max(10),
  }),
  STEPS: z.object({
    ...section,
    heading: optText(160),
    intro: optText(400),
    items: z.array(z.object({ title: text(80, 'Adım'), text: optText(300), icon })).min(2, 'En az iki adım ekleyin.').max(8),
  }),
  MARQUEE: z.object({
    items: text(600, 'Kelimeler'),
  }),
  STATS: z.object({
    ...section,
    heading: optText(160),
    items: z.array(z.object({ value: text(20, 'Değer'), label: text(80, 'Etiket'), note: optText(160) })).min(1).max(8),
  }),
  PROGRAM_SPOTLIGHT: z.object({
    ...section,
    programSlug: z.string().trim().regex(/^[a-z0-9-]{1,200}$/, 'Programın kısa adını girin.'),
    tag: optText(40),
    heading: optText(160),
    text: optText(400),
    mediaId: mediaId.optional(),
    stats: z.array(z.object({ value: text(12, 'Değer'), unit: optText(12), label: text(40, 'Etiket') })).max(3).optional(),
  }),
  CTA: z.object({
    ...section,
    /** Small chip above the heading (ör. “Ayrıca satın alınabilir”). */
    tag: optText(40),
    heading: text(160, 'Başlık'),
    text: optText(600),
    cta: linkSchema,
    secondaryCta: optLink,
    tone: z.enum(['default', 'accent']).default('default'),
  }),
  FAQ: z.object({
    ...section,
    heading: optText(160),
    items: z.array(z.object({ question: text(200, 'Soru'), answer: text(2000, 'Cevap') })).min(1).max(40),
  }),
  TESTIMONIALS: z.object({
    ...section,
    heading: optText(160),
    items: z.array(z.object({ quote: text(600, 'Görüş'), name: text(80, 'Ad'), role: optText(120) })).min(1).max(12),
  }),
  GALLERY: z.object({
    ...section,
    heading: optText(160),
    items: z.array(z.object({ mediaId, caption: optText(200) })).min(1, 'En az bir görsel ekleyin.').max(24),
  }),
  VIDEO: z.object({
    ...section,
    heading: optText(160),
    url: z
      .string()
      .trim()
      .refine((v) => parseVideoUrl(v) !== null, 'YouTube veya Vimeo bağlantısı girin.'),
    caption: optText(200),
  }),
  /** Numbered agenda (Roman numerals): heading + lead on the left, the list on the right (ADR-040). */
  AGENDA: z.object({
    ...section,
    heading: optText(160),
    intro: optText(600),
    items: z.array(z.object({ title: text(120, 'Başlık'), text: optText(500) })).min(1, 'En az bir madde ekleyin.').max(12),
  }),
  /** Accordion of modules (M01 …) with tag and duration line (ADR-040). */
  MODULES: z.object({
    ...section,
    heading: optText(160),
    intro: optText(400),
    items: z
      .array(
        z.object({
          code: optText(8),
          title: text(160, 'Modül adı'),
          tag: optText(40),
          meta: optText(60),
          text: optText(1500),
          href: optHref,
          linkLabel: optText(60),
        }),
      )
      .min(1, 'En az bir modül ekleyin.')
      .max(30),
  }),
  /**
   * Enrolment: price card (live price, start date and seats from the programme, add to cart)
   * plus the information request form (ADR-040). On a programme landing page the programme is
   * implied; elsewhere set `programSlug`.
   */
  ENROLL: z.object({
    ...section,
    programSlug: z
      .string()
      .trim()
      .regex(/^[a-z0-9-]{1,200}$/, 'Programın kısa adını girin.')
      .optional()
      .or(z.literal('').transform(() => undefined)),
    label: optText(60),
    title: optText(160),
    items: z.array(z.object({ text: text(160, 'Madde'), gift: z.boolean().default(false) })).max(12).default([]),
    showMeta: z.boolean().default(true),
    /** Optional dark card under the price card linking a related programme. */
    relatedLabel: optText(60),
    relatedTitle: optText(160),
    relatedText: optText(200),
    relatedHref: optHref,
    formHeading: optText(160),
    formIntro: optText(400),
    formKey: z
      .string()
      .trim()
      .regex(/^[a-z0-9-]{2,64}$/, 'Geçersiz form anahtarı.')
      .default('contact'),
  }),
  /**
   * Gift showcase (ADR-047): the programmes that give this one for free (e.g. a workshop that
   * gives a lifelong course), with their live date and price, taken from the programme's gift links
   * (Programlar → Hediye programlar).
   */
  GIFT_SHOWCASE: z.object({
    ...section,
    tag: optText(40),
    heading: text(160, 'Başlık'),
    text: optText(500),
    /** Value of the gift shown struck through, e.g. "4.000 TL". */
    value: optText(40),
    perks: z.array(z.object({ text: text(120, 'Madde') })).max(6).default([]),
  }),
  /** Content refresh promise for lifelong courses (ADR-047): cadence, what gets updated. */
  CONTENT_UPDATES: z.object({
    ...section,
    heading: text(160, 'Başlık'),
    intro: optText(400),
    /** Months between updates (3 = quarterly). */
    everyMonths: z.enum(['1', '2', '3', '4', '6', '12']).default('3'),
    items: z.array(z.object({ icon, title: text(80, 'Başlık'), text: optText(240) })).max(6).default([]),
  }),
  CONTACT_FORM: z.object({
    ...section,
    heading: optText(160),
    intro: optText(400),
    formKey: z.string().trim().regex(/^[a-z0-9-]{2,64}$/, 'Geçersiz form anahtarı.'),
    /** Comma-separated choices shown as a required “Talep türü” select (stored as the subject). */
    topics: optText(400),
    /** Ask for the organisation (always on for the corporate training form). */
    showCompany: z.boolean().default(false),
  }),
  /** Published entries of a CMS collection (ADR-030). */
  COLLECTION_LIST: z.object({
    ...section,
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

/** Copy of a block's data with every media id (same places as `blockMediaIds`) mapped through `map`. */
export function remapBlockMedia(type: string, data: Record<string, unknown>, map: (id: string) => string): Record<string, unknown> {
  const out: Record<string, unknown> = { ...data };
  if (typeof out.mediaId === 'string') out.mediaId = map(out.mediaId);
  if (type === 'GALLERY' && Array.isArray(out.items)) {
    out.items = (out.items as Record<string, unknown>[]).map((it) => (typeof it.mediaId === 'string' ? { ...it, mediaId: map(it.mediaId) } : it));
  }
  return out;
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

const HEADING_HINT = '*Yıldız* arasındaki kelimeler kırmızı vurgulanır; | satır kırar.';
const heading: FieldDescriptor = { name: 'heading', label: 'Bölüm başlığı', kind: 'text', hint: HEADING_HINT };
const ICON_OPTIONS = [{ value: '', label: 'İkon yok' }, ...[{"value": "video", "label": "Video"}, {"value": "live", "label": "Canlı"}, {"value": "gift", "label": "Hediye"}, {"value": "target", "label": "Hedef"}, {"value": "app", "label": "Uygulama"}, {"value": "mind", "label": "Düşünce"}, {"value": "code", "label": "Kod"}, {"value": "ai", "label": "Yapay zekâ"}, {"value": "git", "label": "Git"}, {"value": "db", "label": "Veri"}, {"value": "launch", "label": "Yayın"}, {"value": "roadmap", "label": "Yol haritası"}, {"value": "layers", "label": "Katmanlar"}, {"value": "card", "label": "Kart"}, {"value": "calendar", "label": "Takvim"}, {"value": "chat", "label": "Sohbet"}, {"value": "clock", "label": "Saat"}, {"value": "pen", "label": "Tasarım"}, {"value": "lock", "label": "Kilit"}, {"value": "flask", "label": "Labs"}, {"value": "academy", "label": "Academy"}, {"value": "business", "label": "Business"}, {"value": "mail", "label": "E-posta"}, {"value": "pin", "label": "Konum"}]];
const iconField: FieldDescriptor = { name: 'icon', label: 'İkon', kind: 'select', options: ICON_OPTIONS };
/** Section chrome fields, appended to most blocks. */
const sectionFields: FieldDescriptor[] = [
  { name: 'eyebrow', label: 'Bölüm etiketi', kind: 'text', hint: 'Doluysa bölüm numarası ile birlikte gösterilir (ör. “01 — Metodoloji”).' },
  {
    name: 'background',
    label: 'Arka plan',
    kind: 'select',
    options: [
      { value: 'plain', label: 'Açık' },
      { value: 'wash', label: 'Bej' },
      { value: 'dark', label: 'Koyu' },
    ],
  },
  { name: 'anchor', label: 'Sayfa içi çapa', kind: 'text', hint: 'ör. iletisim → menüde /#iletisim bağlantısı bu bölüme gider.' },
];

export const BLOCK_DESCRIPTORS: BlockDescriptor[] = [
  {
    type: 'HERO',
    label: 'Giriş (Hero)',
    description: 'Sayfanın üstünde büyük başlık, açıklama ve butonlar.',
    fields: [
      { name: 'eyebrow', label: 'Üst etiket', kind: 'text' },
      { name: 'title', label: 'Başlık', kind: 'text', required: true, hint: HEADING_HINT },
      { name: 'lead', label: 'Açıklama', kind: 'textarea' },
      {
        name: 'layout',
        label: 'Yerleşim',
        kind: 'select',
        options: [
          { value: 'text', label: 'Yalnızca metin' },
          { value: 'split', label: 'Metin + görsel' },
          { value: 'orbit', label: 'Metin + marka çizimi (üç halka)' },
        ],
      },
      { name: 'mediaId', label: 'Görsel (Metin + görsel için)', kind: 'media' },
      { name: 'visualLabels', label: 'Halka etiketleri', kind: 'text', hint: 'Virgülle üç etiket: Labs, Academy, Business' },
      { name: 'sideLabel', label: 'Dikey kenar yazısı', kind: 'text' },
      { name: 'primaryCta', label: 'Birincil buton (kırmızı)', kind: 'link' },
      { name: 'secondaryCta', label: 'İkincil buton', kind: 'link' },
      {
        name: 'stats',
        label: 'Alt sayılar',
        kind: 'list',
        itemLabel: 'Sayı',
        max: 4,
        fields: [
          { name: 'value', label: 'Değer', kind: 'text', required: true },
          { name: 'label', label: 'Etiket', kind: 'text', required: true },
        ],
      },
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
    label: 'Kart ızgarası (bento)',
    description: 'İkonlu, renkli (açık / koyu / kırmızı), farklı genişlikte kartlar: bölümler, hizmetler, eğitim formatı.',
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
          { name: 'title', label: 'Başlık', kind: 'text', required: true, hint: HEADING_HINT },
          { name: 'text', label: 'Açıklama', kind: 'textarea' },
          iconField,
          { name: 'tag', label: 'Etiket (sağ üst)', kind: 'text' },
          { name: 'value', label: 'Büyük sayı (isteğe bağlı)', kind: 'text', hint: 'ör. 30' },
          { name: 'valueUnit', label: 'Sayı birimi', kind: 'text', hint: 'ör. saat' },
          { name: 'tags', label: 'Alt etiketler', kind: 'text', hint: 'Virgülle ayırın: SaaS, Oyun, Araçlar' },
          {
            name: 'tone',
            label: 'Renk',
            kind: 'select',
            options: [
              { value: 'light', label: 'Açık' },
              { value: 'dark', label: 'Koyu' },
              { value: 'red', label: 'Kırmızı' },
            ],
          },
          {
            name: 'span',
            label: 'Genişlik',
            kind: 'select',
            options: [
              { value: 'auto', label: 'Sütun sayısına göre' },
              { value: 'half', label: 'Yarım satır' },
              { value: 'wide', label: 'Geniş (2 sütun)' },
              { value: 'full', label: 'Tam satır' },
            ],
          },
          { name: 'href', label: 'Bağlantı (isteğe bağlı)', kind: 'url' },
          { name: 'linkLabel', label: 'Bağlantı metni', kind: 'text', hint: 'Boşsa kartın tamamı tıklanır.' },
        ],
      },
    ],
    defaults: { columns: '3', items: [{ title: 'Kart başlığı', tone: 'light', span: 'auto' }] },
  },
  {
    type: 'FEATURE_LIST',
    label: 'Başlık + avantaj satırları',
    description: 'Solda büyük başlık; sağda açıklama ve ikonlu avantaj satırları.',
    fields: [
      { name: 'heading', label: 'Başlık', kind: 'text', required: true, hint: HEADING_HINT },
      { name: 'lead', label: 'Açıklama', kind: 'textarea' },
      {
        name: 'items',
        label: 'Satırlar',
        kind: 'list',
        itemLabel: 'Satır',
        max: 8,
        fields: [{ name: 'title', label: 'Başlık', kind: 'text', required: true }, { name: 'text', label: 'Açıklama', kind: 'textarea' }, iconField],
      },
      ...sectionFields,
    ],
    defaults: { heading: 'Başlık', items: [{ title: 'Avantaj' }], background: 'plain' },
  },
  {
    type: 'METHOD',
    label: 'Yöntem listesi',
    description: 'Numaralı büyük kelimeler ve kısa açıklamalar (ör. beş fiil, tek yöntem).',
    fields: [
      heading,
      { name: 'intro', label: 'Giriş metni', kind: 'textarea' },
      {
        name: 'items',
        label: 'Satırlar',
        kind: 'list',
        itemLabel: 'Satır',
        max: 10,
        fields: [{ name: 'word', label: 'Kelime', kind: 'text', required: true }, { name: 'text', label: 'Açıklama', kind: 'textarea' }],
      },
      ...sectionFields,
    ],
    defaults: { items: [{ word: 'Anlayın' }], background: 'plain' },
  },
  {
    type: 'STEPS',
    label: 'Süreç adımları',
    description: 'Yatay zaman çizgisinde ikonlu adımlar (mobilde dikey).',
    fields: [
      heading,
      { name: 'intro', label: 'Giriş metni', kind: 'textarea' },
      {
        name: 'items',
        label: 'Adımlar',
        kind: 'list',
        itemLabel: 'Adım',
        max: 8,
        fields: [{ name: 'title', label: 'Başlık', kind: 'text', required: true }, { name: 'text', label: 'Açıklama', kind: 'textarea' }, iconField],
      },
      ...sectionFields,
    ],
    defaults: { items: [{ title: 'Adım 1' }, { title: 'Adım 2' }], background: 'wash' },
  },
  {
    type: 'MARQUEE',
    label: 'Kayan şerit',
    description: 'Sürekli kayan kelimeler (ör. Dijitalleşin ● Analiz edin ● …).',
    fields: [{ name: 'items', label: 'Kelimeler', kind: 'text', required: true, hint: 'Virgülle ayırın.' }],
    defaults: { items: 'Dijitalleşin, Analiz edin, Anlayın, Tasarlayın, Görselleştirin' },
  },
  {
    type: 'PROGRAM_SPOTLIGHT',
    label: 'Öne çıkan eğitim',
    description: 'Bir programı görsel, sayılar, fiyat ve “Programı incele” ile öne çıkarır. Program bilgileri katalogdan gelir.',
    fields: [
      { name: 'programSlug', label: 'Program kısa adı', kind: 'text', required: true, hint: 'Yönetim → Programlar ekranındaki kısa ad.' },
      { name: 'tag', label: 'Etiket', kind: 'text', hint: 'ör. Hibrit eğitim' },
      { name: 'heading', label: 'Başlık (boşsa program adı)', kind: 'text', hint: HEADING_HINT },
      { name: 'text', label: 'Açıklama (boşsa program özeti)', kind: 'textarea' },
      { name: 'mediaId', label: 'Görsel (boşsa program kapağı)', kind: 'media' },
      {
        name: 'stats',
        label: 'Sayılar',
        kind: 'list',
        itemLabel: 'Sayı',
        max: 3,
        fields: [
          { name: 'value', label: 'Değer', kind: 'text', required: true },
          { name: 'unit', label: 'Birim', kind: 'text' },
          { name: 'label', label: 'Etiket', kind: 'text', required: true },
        ],
      },
      ...sectionFields,
    ],
    defaults: { programSlug: '', background: 'wash' },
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
      { name: 'tag', label: 'Etiket (isteğe bağlı)', kind: 'text', hint: 'Başlığın üstünde küçük rozet, ör. “Ayrıca satın alınabilir”.' },
      { name: 'heading', label: 'Başlık', kind: 'text', required: true, hint: HEADING_HINT },
      { name: 'text', label: 'Metin', kind: 'textarea' },
      { name: 'cta', label: 'Buton', kind: 'link', required: true },
      { name: 'secondaryCta', label: 'İkinci buton', kind: 'link' },
      { name: 'tone', label: 'Görünüm', kind: 'select', options: [{ value: 'default', label: 'Koyu' }, { value: 'accent', label: 'Kırmızı' }] },
      sectionFields[0]!,
      sectionFields[2]!,
    ],
    defaults: { heading: 'Başlık', cta: { label: 'İletişime geçin', href: '/iletisim' }, tone: 'default' },
  },
  {
    type: 'AGENDA',
    label: 'Akış (numaralı liste)',
    description: 'Solda başlık ve açıklama, sağda I, II, III… diye numaralanan bölümler (ör. atölye akışı).',
    fields: [
      heading,
      { name: 'intro', label: 'Açıklama', kind: 'textarea' },
      {
        name: 'items',
        label: 'Bölümler',
        kind: 'list',
        itemLabel: 'Bölüm',
        max: 12,
        fields: [{ name: 'title', label: 'Başlık', kind: 'text', required: true }, { name: 'text', label: 'Açıklama', kind: 'textarea' }],
      },
    ],
    defaults: { heading: 'Dört bölüm, *bir plan.*', items: [{ title: 'Bölüm 1' }, { title: 'Bölüm 2' }], background: 'wash' },
  },
  {
    type: 'MODULES',
    label: 'Modüller (açılır liste)',
    description: 'Program modülleri: kod (M01), ad, etiket, süre satırı ve açılınca görünen açıklama.',
    fields: [
      heading,
      { name: 'intro', label: 'Giriş metni', kind: 'textarea' },
      {
        name: 'items',
        label: 'Modüller',
        kind: 'list',
        itemLabel: 'Modül',
        max: 30,
        fields: [
          { name: 'code', label: 'Kod', kind: 'text', hint: 'Boş bırakılırsa M01, M02… yazılır.' },
          { name: 'title', label: 'Modül adı', kind: 'text', required: true },
          { name: 'tag', label: 'Etiket', kind: 'text', hint: 'ör. “Atölye olarak da”' },
          { name: 'meta', label: 'Süre satırı', kind: 'text', hint: 'ör. “3 sa · 1 canlı”' },
          { name: 'text', label: 'Açıklama', kind: 'textarea' },
          { name: 'href', label: 'Bağlantı (isteğe bağlı)', kind: 'url' },
          { name: 'linkLabel', label: 'Bağlantı metni', kind: 'text' },
        ],
      },
    ],
    defaults: { heading: 'On modülde *sıfırdan* yayına.', items: [{ title: 'Modül 1' }] },
  },
  {
    type: 'ENROLL',
    label: 'Kayıt ve bilgi formu',
    description: 'Fiyat kartı (güncel fiyat, başlangıç tarihi, kontenjan ve sepete ekle programdan gelir) ile bilgi alma formu.',
    fields: [
      { name: 'programSlug', label: 'Program kısa adı', kind: 'text', hint: 'Program landing sayfasında boş bırakın; başka sayfalarda hangi programın satılacağını yazın.' },
      { name: 'label', label: 'Kart etiketi', kind: 'text', hint: 'ör. “Tam program” veya “Atölye”' },
      { name: 'title', label: 'Kart başlığı', kind: 'text', hint: 'Boşsa program adı yazılır.' },
      {
        name: 'items',
        label: 'Neler dahil',
        kind: 'list',
        itemLabel: 'Madde',
        max: 12,
        fields: [{ name: 'text', label: 'Madde', kind: 'text', required: true }, { name: 'gift', label: 'Hediye olarak vurgula', kind: 'checkbox' }],
      },
      { name: 'showMeta', label: 'Başlangıç tarihi ve kontenjanı göster', kind: 'checkbox' },
      { name: 'relatedLabel', label: 'İlgili kart: etiket', kind: 'text', hint: 'Fiyat kartının altında koyu bir bağlantı kartı (ör. “Tam program”). Başlık ve bağlantı doluysa gösterilir.' },
      { name: 'relatedTitle', label: 'İlgili kart: başlık', kind: 'text' },
      { name: 'relatedText', label: 'İlgili kart: alt yazı', kind: 'text' },
      { name: 'relatedHref', label: 'İlgili kart: bağlantı', kind: 'url' },
      { name: 'formHeading', label: 'Form başlığı', kind: 'text' },
      { name: 'formIntro', label: 'Form açıklaması', kind: 'textarea' },
      { name: 'formKey', label: 'Form', kind: 'select', options: [{ value: 'contact', label: 'Genel iletişim' }, { value: 'corporate-training', label: 'Kurumsal eğitim talebi' }] },
    ],
    defaults: { label: 'Tam program', items: [{ text: 'Canlı, uygulamalı dersler' }], showMeta: true, formHeading: 'Sorularınızı yanıtlayalım.', formKey: 'contact', anchor: 'kayit', eyebrow: 'Kayıt' },
  },
  {
    type: 'GIFT_SHOWCASE',
    label: 'Hediye vitrini',
    description: 'Bu eğitimin ücretsiz hediye edildiği atölye ve programları tarih ve fiyatlarıyla öne çıkarır.',
    fields: [
      { name: 'tag', label: 'Rozet', kind: 'text', hint: 'ör. “Ücretsiz hediye”' },
      { name: 'heading', label: 'Başlık', kind: 'text', required: true, hint: HEADING_HINT },
      { name: 'text', label: 'Metin', kind: 'textarea' },
      { name: 'value', label: 'Hediyenin değeri', kind: 'text', hint: 'Üstü çizili gösterilir, yanında “0 TL” yazar (ör. 4.000 TL). Boşsa gösterilmez.' },
      { name: 'perks', label: 'Hediyeyle gelenler', kind: 'list', itemLabel: 'Madde', max: 6, fields: [{ name: 'text', label: 'Madde', kind: 'text', required: true }] },
      sectionFields[0]!,
      sectionFields[2]!,
    ],
    defaults: { tag: 'Ücretsiz hediye', heading: 'Bu eğitim *hediye.*', perks: [{ text: 'Ömür boyu erişim' }], eyebrow: 'Hediye', anchor: 'hediye' },
  },
  {
    type: 'CONTENT_UPDATES',
    label: 'Güncellenen içerik',
    description: 'İçeriğin düzenli aralıklarla yenilendiğini anlatan bölüm; bir sonraki güncelleme tarihi otomatik hesaplanır.',
    fields: [
      heading,
      { name: 'intro', label: 'Açıklama', kind: 'textarea' },
      {
        name: 'everyMonths',
        label: 'Güncelleme sıklığı',
        kind: 'select',
        options: [
          { value: '1', label: 'Her ay' },
          { value: '2', label: '2 ayda bir' },
          { value: '3', label: '3 ayda bir' },
          { value: '4', label: '4 ayda bir' },
          { value: '6', label: '6 ayda bir' },
          { value: '12', label: 'Yılda bir' },
        ],
      },
      { name: 'items', label: 'Neler güncellenir', kind: 'list', itemLabel: 'Madde', max: 6, fields: [iconField, { name: 'title', label: 'Başlık', kind: 'text', required: true }, { name: 'text', label: 'Metin', kind: 'textarea' }] },
      ...sectionFields,
    ],
    defaults: { heading: 'İçerik *hiç eskimez.*', everyMonths: '3', items: [{ title: 'Yeni özellikler' }], eyebrow: 'Güncellemeler', anchor: 'guncellemeler' },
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
      {
        name: 'formKey',
        label: 'Form',
        kind: 'select',
        options: [
          { value: 'contact', label: 'Genel iletişim' },
          { value: 'corporate-training', label: 'Kurumsal eğitim talebi' },
          { value: 'dointeractive', label: 'DoInteractive demo ve satın alma' },
          { value: 'beyaztahta', label: 'BeyazTahta demo ve satın alma' },
        ],
      },
      { name: 'topics', label: 'Talep türleri (isteğe bağlı)', kind: 'text', hint: 'Virgülle ayırın, ör. Demo talebi, Satın alma bilgisi. Doluysa formda zorunlu “Talep türü” seçimi çıkar.' },
      { name: 'showCompany', label: 'Kurum adını sor', kind: 'checkbox' },
    ],
    defaults: { formKey: 'contact', showCompany: false },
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

// Section chrome (label + number, background, anchor) for every section-type block that does not declare it itself.
for (const d of BLOCK_DESCRIPTORS) {
  if (d.type === 'HERO' || d.type === 'MARQUEE') continue;
  if (!d.fields.some((f) => f.name === 'background' || f.name === 'eyebrow')) d.fields.push(...sectionFields);
}
