import { z } from 'zod';

/**
 * Shared field rules for every form (web, admin, API). Inputs are forgiving about formatting
 * (spaces, dashes, a leading 0 or +90) and are normalized on parse; anything that is not the
 * expected kind of value (letters in a TCKN, digits in a name…) is rejected with a clear message.
 */

/** Letters (any language, incl. Turkish), spaces, apostrophe, dot and hyphen — no digits or symbols. */
const NAME_RE = /^[\p{L}][\p{L}\p{M}\s'’.-]*$/u;

export const personNameSchema = (label: string, max = 80) =>
  z
    .string({ error: `${label} gerekli.` })
    .trim()
    .min(1, `${label} gerekli.`)
    .max(max, `${label} en fazla ${max} karakter olabilir.`)
    .regex(NAME_RE, `${label} yalnızca harf içermeli.`);

/** "Ad Soyad" in one field: at least two words. */
export const fullNameSchema = (max = 120) =>
  z
    .string({ error: 'Ad soyad gerekli.' })
    .trim()
    .min(3, 'Ad soyad gerekli.')
    .max(max, `Ad soyad en fazla ${max} karakter olabilir.`)
    .regex(NAME_RE, 'Ad soyad yalnızca harf içermeli.')
    .refine((v) => v.split(/\s+/).filter(Boolean).length >= 2, 'Adınızı ve soyadınızı yazın.')
    .transform((v) => v.replace(/\s+/g, ' '));

/** Digits only, after removing spaces and common separators. */
export const onlyDigits = (v: string) => v.replace(/\D/g, '');

/**
 * Normalizes a phone number to E.164. Turkish numbers may be written as 05xx…, 5xx…, 90…, +90…;
 * foreign numbers must start with + and the country code.
 */
export function normalizePhone(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  if (/[^\d\s()+.-]/.test(v)) return null; // letters or other symbols
  const digits = onlyDigits(v);
  if (v.startsWith('+')) return digits.length >= 8 && digits.length <= 15 && !digits.startsWith('0') ? `+${digits}` : null;
  if (digits.startsWith('90') && digits.length === 12) return `+${digits}`;
  if (digits.startsWith('0') && digits.length === 11) return `+90${digits.slice(1)}`;
  if (digits.length === 10 && /^[2-5]/.test(digits)) return `+90${digits}`;
  return null;
}

/** Turkish mobile numbers are +90 5xx xxx xx xx. */
export const isTurkishMobile = (e164: string) => /^\+905\d{9}$/.test(e164);

const MOBILE_MSG = 'Geçerli bir cep telefonu numarası girin (ör. 0532 123 45 67).';
const PHONE_MSG = 'Geçerli bir telefon numarası girin (ör. 0212 123 45 67).';

/** Mobile phone (required). Turkish numbers must be mobile (5xx); foreign numbers are accepted with +country code. */
export const mobilePhoneSchema = z
  .string({ error: 'Cep telefonu gerekli.' })
  .trim()
  .min(1, 'Cep telefonu gerekli.')
  .transform((v, ctx) => {
    const n = normalizePhone(v);
    if (!n || (n.startsWith('+90') && !isTurkishMobile(n))) {
      ctx.addIssue({ code: 'custom', message: MOBILE_MSG });
      return z.NEVER;
    }
    return n;
  });

/** Any phone (landline or mobile), normalized to E.164. */
export const phoneSchema = z
  .string()
  .trim()
  .min(1, 'Telefon gerekli.')
  .transform((v, ctx) => {
    const n = normalizePhone(v);
    if (!n || (n.startsWith('+90') && n.length !== 13)) {
      ctx.addIssue({ code: 'custom', message: PHONE_MSG });
      return z.NEVER;
    }
    return n;
  });

/** Optional phone: '' / null → null. */
export const optionalPhoneSchema = z.union([z.literal('').transform(() => null), z.null(), phoneSchema]).optional();
export const optionalMobileSchema = z.union([z.literal('').transform(() => null), z.null(), mobilePhoneSchema]).optional();

/** Turkish national id (TCKN) checksum. */
export function isValidTckn(v: string): boolean {
  if (!/^[1-9]\d{10}$/.test(v)) return false;
  const d = [...v].map(Number);
  const odd = d[0]! + d[2]! + d[4]! + d[6]! + d[8]!;
  const even = d[1]! + d[3]! + d[5]! + d[7]!;
  if ((((odd * 7 - even) % 10) + 10) % 10 !== d[9]) return false;
  return d.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === d[10];
}

/** Turkish tax number (VKN, 10 digits) checksum (GİB algorithm). */
export function isValidVkn(v: string): boolean {
  if (!/^\d{10}$/.test(v)) return false;
  const d = [...v].map(Number);
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    const tmp = (d[i]! + 9 - i) % 10;
    let p = (tmp * 2 ** (9 - i)) % 9;
    if (tmp !== 0 && p === 0) p = 9;
    sum += p;
  }
  return (10 - (sum % 10)) % 10 === d[9];
}

export const tcknSchema = z
  .string({ error: 'T.C. kimlik numarası gerekli.' })
  .trim()
  .refine((v) => /^\d*$/.test(v), 'T.C. kimlik numarası yalnızca rakamlardan oluşur.')
  .refine((v) => v.length === 11, 'T.C. kimlik numarası 11 haneli olmalı.')
  .refine((v) => isValidTckn(v), 'Geçerli bir T.C. kimlik numarası girin.');

/** VKN (10 digits) — sole proprietors may use their TCKN (11 digits). */
export const taxNumberSchema = z
  .string({ error: 'Vergi numarası gerekli.' })
  .trim()
  .refine((v) => /^\d*$/.test(v), 'Vergi numarası yalnızca rakamlardan oluşur.')
  .refine((v) => v.length === 10 || v.length === 11, 'Vergi numarası 10 haneli olmalı (şahıs şirketlerinde 11 haneli T.C. kimlik no).')
  .refine((v) => (v.length === 10 ? isValidVkn(v) : isValidTckn(v)), 'Geçerli bir vergi numarası girin.');

/** Turkish postal code: 5 digits, first two = province plate code 01–81. */
export const postalCodeSchema = z
  .string()
  .trim()
  .refine((v) => /^\d{5}$/.test(v), 'Posta kodu 5 haneli olmalı.')
  .refine((v) => Number(v.slice(0, 2)) >= 1 && Number(v.slice(0, 2)) <= 81, 'Geçerli bir posta kodu girin.');

/** Place names (il, ilçe, vergi dairesi): letters, spaces, dots, hyphens. */
export const placeNameSchema = (label: string, max = 60) =>
  z
    .string({ error: `${label} gerekli.` })
    .trim()
    .min(2, `${label} gerekli.`)
    .max(max, `${label} en fazla ${max} karakter olabilir.`)
    .regex(/^[\p{L}][\p{L}\p{M}\s'’.()-]*$/u, `${label} yalnızca harf içermeli.`);

/** Optional text: '' → null. */
export const optional = <T extends z.ZodType>(schema: T) => z.union([z.literal('').transform(() => null), z.null(), schema]).optional();
