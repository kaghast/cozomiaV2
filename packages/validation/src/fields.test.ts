import { describe, expect, it } from 'vitest';
import { checkoutSchema } from './commerce.js';
import { formSubmissionSchema } from './cms.js';
import { registerSchema } from './auth.js';
import { fullNameSchema, isValidVkn, mobilePhoneSchema, normalizePhone, personNameSchema, phoneSchema, postalCodeSchema, taxNumberSchema, tcknSchema } from './fields.js';

/** Builds a VKN with a correct check digit from 9 digits. */
function vkn(nine: string) {
  for (let c = 0; c <= 9; c++) if (isValidVkn(nine + c)) return nine + c;
  throw new Error('no check digit');
}

describe('field rules', () => {
  it('normalizes Turkish phone numbers written in common ways', () => {
    for (const v of ['0532 682 07 17', '05326820717', '532 682 0717', '+90 532 682 07 17', '90 (532) 682-07-17'])
      expect(normalizePhone(v)).toBe('+905326820717');
    expect(normalizePhone('+44 20 7946 0958')).toBe('+442079460958');
    expect(normalizePhone('0532 abc 07 17')).toBeNull();
    expect(normalizePhone('12345')).toBeNull();
  });

  it('mobile phone accepts only 5xx numbers in Türkiye', () => {
    expect(mobilePhoneSchema.parse('0532 682 07 17')).toBe('+905326820717');
    expect(mobilePhoneSchema.safeParse('0212 123 45 67').success).toBe(false);
    expect(mobilePhoneSchema.safeParse('telefon').success).toBe(false);
    expect(mobilePhoneSchema.safeParse('').success).toBe(false);
    expect(phoneSchema.parse('0212 123 45 67')).toBe('+902121234567');
  });

  it('TCKN must be 11 digits with a valid checksum — letters are refused with their own message', () => {
    expect(tcknSchema.safeParse('10000000146').success).toBe(true);
    const letters = tcknSchema.safeParse('abcdefghijk');
    expect(letters.success).toBe(false);
    expect(letters.error!.issues[0]!.message).toContain('yalnızca rakam');
    expect(tcknSchema.safeParse('1000000014').success).toBe(false);
    expect(tcknSchema.safeParse('12345678901').success).toBe(false);
  });

  it('tax number: VKN checksum, or a sole proprietor TCKN', () => {
    const good = vkn('123456789');
    expect(taxNumberSchema.safeParse(good).success).toBe(true);
    const bad = good.slice(0, 9) + ((Number(good[9]) + 1) % 10);
    expect(taxNumberSchema.safeParse(bad).success).toBe(false);
    expect(taxNumberSchema.safeParse('10000000146').success).toBe(true);
    expect(taxNumberSchema.safeParse('12345abcde').success).toBe(false);
  });

  it('names reject digits and symbols; full names need two words', () => {
    expect(personNameSchema('Ad').safeParse('Ayşe').success).toBe(true);
    expect(personNameSchema('Ad').safeParse("O'Neil-Çağrı").success).toBe(true);
    expect(personNameSchema('Ad').safeParse('Ayşe2').success).toBe(false);
    expect(personNameSchema('Ad').safeParse('<script>').success).toBe(false);
    expect(fullNameSchema().parse('Ada   Yılmaz')).toBe('Ada Yılmaz');
    expect(fullNameSchema().safeParse('Ada').success).toBe(false);
  });

  it('postal codes are 5 digits starting with a province code', () => {
    expect(postalCodeSchema.safeParse('34710').success).toBe(true);
    expect(postalCodeSchema.safeParse('99000').success).toBe(false);
    expect(postalCodeSchema.safeParse('3471a').success).toBe(false);
  });

  it('registration and information forms require a mobile phone', () => {
    const reg = { firstName: 'Ada', lastName: 'Yılmaz', email: 'ada@example.com', password: 'güvenli2026x', acceptPrivacyNotice: true };
    expect(registerSchema.safeParse(reg).success).toBe(false);
    expect(registerSchema.parse({ ...reg, phone: '0532 682 07 17' }).phone).toBe('+905326820717');
    const form = { name: 'Ada Yılmaz', email: 'ada@example.com', message: 'Merhaba, bilgi almak istiyorum.', privacyAck: true };
    expect(formSubmissionSchema.safeParse(form).success).toBe(false);
    expect(formSubmissionSchema.safeParse({ ...form, phone: '05326820717' }).success).toBe(true);
  });

  it('billing: city letters only, zip optional but valid, TCKN with clear message', () => {
    const legal = { preInfoVersion: 'v', distanceSalesVersion: 'v', acceptPreInfo: true, acceptDistanceSales: true };
    const base = { type: 'INDIVIDUAL', fullName: 'Ada Yılmaz', email: 'a@x.com', phone: '05320000000', address: 'Moda Cad. No 1 Kadıköy', city: 'İstanbul', identityNumber: '10000000146' };
    expect(checkoutSchema.safeParse({ billing: base, ...legal }).success).toBe(true);
    expect(checkoutSchema.safeParse({ billing: { ...base, city: '34' }, ...legal }).success).toBe(false);
    expect(checkoutSchema.safeParse({ billing: { ...base, zipCode: 'abc' }, ...legal }).success).toBe(false);
    const r = checkoutSchema.safeParse({ billing: { ...base, identityNumber: 'kimlik' }, ...legal });
    expect(r.success).toBe(false);
    expect(r.error!.issues.find((i) => i.path.includes('identityNumber'))!.message).toContain('rakam');
  });
});
