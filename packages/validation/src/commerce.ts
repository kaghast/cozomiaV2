import { z } from 'zod';
import { pageQuerySchema, uuidSchema } from './common.js';
import { fullNameSchema, optional, phoneSchema, placeNameSchema, postalCodeSchema, taxNumberSchema, tcknSchema } from './fields.js';

/* ───────────── shared helpers ───────────── */

const slug = z
  .string()
  .trim()
  .min(1, 'Kısa ad gerekli.')
  .max(200)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Yalnızca küçük harf, rakam ve tire kullanın.');
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));
/** Empty/null must be tried first: `z.coerce.date()` would turn null into 1970-01-01. */
const optDate = z
  .union([z.null(), z.literal(''), z.coerce.date()])
  .optional()
  .transform((v) => (v instanceof Date ? v : null));
/** Money input in lira (e.g. 1499.90) → minor units (kuruş). */
export const liraToMinor = z.coerce
  .number({ error: 'Geçerli bir tutar girin.' })
  .positive('Tutar sıfırdan büyük olmalı.')
  .max(10_000_000)
  .transform((v) => Math.round(v * 100));

export const PROGRAM_KINDS = ['PROGRAM', 'WORKSHOP', 'SHORT_COURSE', 'LIFELONG', 'CORPORATE', 'INDIVIDUAL'] as const;
export const PROGRAM_KIND_LABELS: Record<(typeof PROGRAM_KINDS)[number], string> = {
  PROGRAM: 'Sertifikalı program',
  WORKSHOP: 'Atölye',
  LIFELONG: 'Ömür boyu eğitim',
  SHORT_COURSE: 'Kısa eğitim',
  CORPORATE: 'Kurumsal',
  INDIVIDUAL: 'Bireysel',
};
export const PROGRAM_DELIVERIES = ['SYNC', 'ASYNC', 'HYBRID'] as const;
export const DELIVERY_LABELS: Record<(typeof PROGRAM_DELIVERIES)[number], string> = { SYNC: 'Canlı', ASYNC: 'Kendi hızında', HYBRID: 'Karma' };
export const CATALOG_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;

/* ───────────── catalog (admin) ───────────── */

export const programUpsertSchema = z.object({
  kind: z.enum(PROGRAM_KINDS).default('PROGRAM'),
  delivery: z.enum(PROGRAM_DELIVERIES).default('SYNC'),
  status: z.enum(CATALOG_STATUSES).default('DRAFT'),
  title: z.string().trim().min(2, 'Başlık gerekli.').max(200),
  slug,
  summary: optText(500),
  description: optText(20_000),
  coverMediaId: uuidSchema.optional().nullable(),
  durationMinutes: z.coerce.number().int().min(1).max(100_000).optional().nullable(),
  level: optText(40),
  seoTitle: optText(200),
  seoDescription: optText(300),
  /** CMS page used as the programme's landing page (ADR-040); null = built-in layout. */
  landingPageId: uuidSchema.optional().nullable(),
  /** Programmes given automatically, with lifetime access, to every buyer (ADR-041). */
  giftProgramIds: z.array(uuidSchema).max(5).default([]),
  /** Sellable product of the program. */
  sku: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .regex(/^[A-Z0-9-]+$/, 'SKU yalnızca büyük harf, rakam ve tire içerebilir.'),
  isPurchasable: z.boolean().default(true),
  taxRateBp: z.coerce.number().int().min(0).max(10_000).default(2000),
});
export type ProgramUpsertInput = z.output<typeof programUpsertSchema>;

export const cohortUpsertSchema = z
  .object({
    name: z.string().trim().min(1, 'Dönem adı gerekli.').max(120),
    capacity: z.coerce.number().int().min(1).max(100_000).optional().nullable(),
    status: z.enum(['OPEN', 'CLOSED', 'CANCELLED']).default('OPEN'),
    enrollmentOpensAt: optDate,
    enrollmentClosesAt: optDate,
    startsAt: optDate,
    endsAt: optDate,
  })
  .refine((c) => !c.startsAt || !c.endsAt || c.endsAt >= c.startsAt, { path: ['endsAt'], message: 'Bitiş başlangıçtan önce olamaz.' })
  .refine((c) => !c.enrollmentOpensAt || !c.enrollmentClosesAt || c.enrollmentClosesAt >= c.enrollmentOpensAt, {
    path: ['enrollmentClosesAt'],
    message: 'Kayıt kapanışı açılıştan önce olamaz.',
  });
export type CohortUpsertInput = z.output<typeof cohortUpsertSchema>;

export const priceUpsertSchema = z
  .object({
    amount: liraToMinor,
    cohortId: uuidSchema.optional().nullable(),
    label: optText(80),
    validFrom: optDate,
    validTo: optDate,
    isActive: z.boolean().default(true),
  })
  .refine((p) => !p.validFrom || !p.validTo || p.validTo > p.validFrom, { path: ['validTo'], message: 'Bitiş başlangıçtan sonra olmalı.' });
export type PriceUpsertInput = z.output<typeof priceUpsertSchema>;

/**
 * Price plan (ADR-047): the normal price from a date, plus early-bird tiers "N days before that
 * date". A tier applies from (date − N days) until the next, closer tier starts (or the normal
 * date); the earliest tier also covers everything before it. Saving replaces the active prices
 * of the same scope (programme / cohort); sold prices stay in orders.
 */
export const pricePlanSchema = z
  .object({
    cohortId: uuidSchema.optional().nullable(),
    amount: liraToMinor,
    /** When the normal price starts; required when there are tiers. */
    regularFrom: optDate,
    tiers: z
      .array(z.object({ days: z.coerce.number().int('Gün tam sayı olmalı.').min(1, 'En az 1 gün.').max(730, 'En fazla 730 gün.'), amount: liraToMinor }))
      .max(6, 'En fazla 6 erken kayıt kademesi.')
      .default([]),
  })
  .superRefine((p, ctx) => {
    if (p.tiers.length && !p.regularFrom) ctx.addIssue({ code: 'custom', path: ['regularFrom'], message: 'Erken kayıt kademeleri için normal fiyat tarihi gerekli.' });
    const days = p.tiers.map((t) => t.days);
    if (new Set(days).size !== days.length) ctx.addIssue({ code: 'custom', path: ['tiers'], message: 'Her kademenin gün sayısı farklı olmalı.' });
    p.tiers.forEach((t, i) => {
      if (t.amount >= p.amount) ctx.addIssue({ code: 'custom', path: ['tiers', i, 'amount'], message: 'Erken kayıt fiyatı normal fiyattan düşük olmalı.' });
    });
  });
export type PricePlanInput = z.output<typeof pricePlanSchema>;

/** Special-day discount on normal prices (ADR-047), e.g. 23 Nisan. Empty programIds = every programme. */
export const pricingRuleUpsertSchema = z
  .object({
    name: z.string().trim().min(2, 'Ad en az 2 karakter.').max(120),
    percent: z.coerce.number({ error: 'Geçerli bir oran girin.' }).int('Oran tam sayı olmalı.').min(1, 'En az %1.').max(90, 'En fazla %90.'),
    startsAt: z.coerce.date({ error: 'Başlangıç tarihi gerekli.' }),
    endsAt: z.coerce.date({ error: 'Bitiş tarihi gerekli.' }),
    programIds: z.array(uuidSchema).max(200).default([]),
    isActive: z.boolean().default(true),
  })
  .refine((r) => r.endsAt > r.startsAt, { path: ['endsAt'], message: 'Bitiş başlangıçtan sonra olmalı.' });
export type PricingRuleUpsertInput = z.output<typeof pricingRuleUpsertSchema>;

/**
 * Builds the price rows of a plan. Tiers sorted from the earliest (most days) to the latest; each
 * ends where the next begins, the last one at the normal date.
 */
export function planPriceRows(plan: { amount: number; regularFrom: Date | null; tiers: { days: number; amount: number }[] }) {
  const DAY = 86_400_000;
  const tiers = [...plan.tiers].sort((a, b) => b.days - a.days);
  const start = plan.regularFrom;
  const rows: { amountMinor: number; earlyDays: number | null; validFrom: Date | null; validTo: Date | null; label: string | null }[] = [];
  tiers.forEach((t, i) => {
    const next = tiers[i + 1];
    rows.push({
      amountMinor: t.amount,
      earlyDays: t.days,
      validFrom: i === 0 || !start ? null : new Date(start.getTime() - t.days * DAY),
      validTo: start ? new Date(start.getTime() - (next ? next.days : 0) * DAY) : null,
      label: `Erken kayıt (${t.days} gün kala)`,
    });
  });
  // Without tiers the normal price applies right away (the date only anchors the tiers).
  rows.push({ amountMinor: plan.amount, earlyDays: null, validFrom: tiers.length ? start : null, validTo: null, label: null });
  return rows;
}

export const programListQuerySchema = pageQuerySchema.extend({
  status: z.enum(CATALOG_STATUSES).optional(),
  kind: z.enum(PROGRAM_KINDS).optional(),
});

/* ───────────── coupons ───────────── */

/** Coupon codes are ASCII; Turkish letters typed by buyers fold to their ASCII base (i/ı/İ → I). */
const TR_FOLD: Record<string, string> = { ç: 'C', Ç: 'C', ğ: 'G', Ğ: 'G', ı: 'I', İ: 'I', i: 'I', ö: 'O', Ö: 'O', ş: 'S', Ş: 'S', ü: 'U', Ü: 'U' };
export const normalizeCouponCode = (v: string) => v.replace(/\s+/g, '').replace(/[çÇğĞıİiöÖşŞüÜ]/g, (c) => TR_FOLD[c]!).toUpperCase();

export const couponCodeSchema = z
  .string()
  .trim()
  .min(3, 'Kupon kodu en az 3 karakter.')
  .max(40)
  .transform(normalizeCouponCode)
  .pipe(z.string().regex(/^[A-Z0-9_-]+$/, 'Kupon kodu yalnızca harf, rakam, tire ve alt çizgi içerebilir.'));

export const couponUpsertSchema = z
  .object({
    code: couponCodeSchema,
    type: z.enum(['PERCENT', 'FIXED']),
    /** PERCENT: 1–100; FIXED: lira (converted to minor). */
    value: z.coerce.number().positive('Değer sıfırdan büyük olmalı.'),
    maxRedemptions: z.coerce.number().int().min(1).optional().nullable(),
    perUserLimit: z.coerce.number().int().min(1).optional().nullable(),
    validFrom: optDate,
    validTo: optDate,
    productIds: z.array(uuidSchema).max(200).default([]),
    isActive: z.boolean().default(true),
  })
  .refine((c) => c.type !== 'PERCENT' || (Number.isInteger(c.value) && c.value <= 100), { path: ['value'], message: 'Yüzde 1–100 arasında tam sayı olmalı.' })
  .transform((c) => ({ ...c, value: c.type === 'FIXED' ? Math.round(c.value * 100) : c.value }));
export type CouponUpsertInput = z.output<typeof couponUpsertSchema>;

/* ───────────── cart & checkout ───────────── */

export const cartAddSchema = z.object({
  productId: uuidSchema,
  cohortId: uuidSchema.optional().nullable(),
  quantity: z.coerce.number().int().min(1).max(50).default(1),
});
export const cartUpdateSchema = z.object({ quantity: z.coerce.number().int().min(1).max(50) });
export const cartCouponSchema = z.object({ code: couponCodeSchema });

export { isValidTckn } from './fields.js';

export const billingSchema = z
  .object({
    type: z.enum(['INDIVIDUAL', 'CORPORATE']),
    fullName: fullNameSchema(),
    email: z.email('Geçerli bir e-posta girin.').max(254).transform((v) => v.toLowerCase()),
    phone: phoneSchema,
    identityNumber: z.string().trim().optional(),
    companyName: optText(200),
    taxOffice: optText(120),
    taxNumber: z.string().trim().optional(),
    address: z
      .string()
      .trim()
      .min(10, 'Açık adresinizi yazın (mahalle, cadde/sokak, numara).')
      .max(500)
      .refine((v) => /\p{L}/u.test(v), 'Açık adresinizi yazın.'),
    city: placeNameSchema('İl'),
    district: optional(placeNameSchema('İlçe')).transform((v) => v ?? null),
    zipCode: optional(postalCodeSchema).transform((v) => v ?? null),
    country: z.string().trim().min(2).max(60).default('Türkiye'),
  })
  .superRefine((b, ctx) => {
    const first = (r: { success: boolean; error?: { issues: { message: string }[] } }) => (r.success ? null : r.error!.issues[0]!.message);
    if (b.type === 'INDIVIDUAL') {
      const msg = first(tcknSchema.safeParse(b.identityNumber ?? ''));
      if (msg) ctx.addIssue({ code: 'custom', path: ['identityNumber'], message: msg });
    }
    if (b.type === 'CORPORATE') {
      if (!b.companyName || b.companyName.length < 2) ctx.addIssue({ code: 'custom', path: ['companyName'], message: 'Şirket unvanı gerekli.' });
      const office = first(placeNameSchema('Vergi dairesi', 120).safeParse(b.taxOffice ?? ''));
      if (office) ctx.addIssue({ code: 'custom', path: ['taxOffice'], message: office });
      const tax = first(taxNumberSchema.safeParse(b.taxNumber ?? ''));
      if (tax) ctx.addIssue({ code: 'custom', path: ['taxNumber'], message: tax });
    }
  });
export type BillingInput = z.output<typeof billingSchema>;

export const checkoutSchema = z.object({
  billing: billingSchema,
  /** Versions shown to the buyer; must equal the current ones. */
  preInfoVersion: z.string().min(1).max(40),
  distanceSalesVersion: z.string().min(1).max(40),
  acceptPreInfo: z.literal(true, { error: 'Ön bilgilendirme formunu onaylamanız gerekiyor.' }),
  acceptDistanceSales: z.literal(true, { error: 'Mesafeli satış sözleşmesini onaylamanız gerekiyor.' }),
});
export type CheckoutInput = z.output<typeof checkoutSchema>;

/* ───────────── admin: orders, refunds, recovery ───────────── */

export const ORDER_STATUSES = ['AWAITING_PAYMENT', 'PAID', 'PARTIALLY_REFUNDED', 'REFUNDED', 'CANCELLED', 'EXPIRED'] as const;
export const ORDER_STATUS_LABELS: Record<(typeof ORDER_STATUSES)[number], string> = {
  AWAITING_PAYMENT: 'Ödeme bekleniyor',
  PAID: 'Ödendi',
  PARTIALLY_REFUNDED: 'Kısmi iade',
  REFUNDED: 'İade edildi',
  CANCELLED: 'İptal',
  EXPIRED: 'Süresi doldu',
};
export const ATTEMPT_STATUS_LABELS: Record<string, string> = {
  CREATED: 'Oluşturuldu',
  REDIRECTED: 'Ödeme sayfasında',
  PROCESSING: 'Doğrulanıyor',
  SUCCEEDED: 'Başarılı',
  FAILED: 'Başarısız',
  ABANDONED: 'Yarım bırakıldı',
  CANCELLED: 'İptal',
};

export const orderListQuerySchema = pageQuerySchema.extend({
  status: z.enum(ORDER_STATUSES).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  attention: z.coerce.boolean().optional(),
});

export const refundSchema = z.object({
  reason: z.string().trim().min(3, 'İade nedeni gerekli.').max(500),
  items: z
    .array(z.object({ orderItemId: uuidSchema, amount: liraToMinor }))
    .min(1, 'En az bir kalem seçin.')
    .max(50),
});
export type RefundInput = z.output<typeof refundSchema>;

export const RECOVERY_STATUSES = ['NEW', 'CONTACTED', 'RECOVERED', 'LOST', 'IGNORED'] as const;
export const RECOVERY_STATUS_LABELS: Record<(typeof RECOVERY_STATUSES)[number], string> = {
  NEW: 'Yeni',
  CONTACTED: 'İletişime geçildi',
  RECOVERED: 'Kazanıldı',
  LOST: 'Kaybedildi',
  IGNORED: 'Yok sayıldı',
};
export const recoveryActionSchema = z.object({ status: z.enum(RECOVERY_STATUSES), note: optText(1000) });
export const abandonedQuerySchema = pageQuerySchema.extend({ status: z.enum(RECOVERY_STATUSES).optional() });

export const invoiceUpdateSchema = z.object({
  status: z.enum(['PENDING', 'ISSUED', 'FAILED']),
  invoiceNumber: optText(60),
});

export const revenueQuerySchema = z.object({ from: z.coerce.date(), to: z.coerce.date() });
