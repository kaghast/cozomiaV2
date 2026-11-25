import { describe, expect, it } from 'vitest';
import { checkoutSchema, cohortUpsertSchema, couponUpsertSchema, isValidTckn, normalizeCouponCode, priceUpsertSchema } from './commerce.js';

describe('commerce validation', () => {
  it('treats null and empty dates as "not set" (never 1970)', () => {
    const p = priceUpsertSchema.parse({ amount: 2499.9, validFrom: null, validTo: null });
    expect(p).toMatchObject({ amount: 249_990, validFrom: null, validTo: null });
    const c = cohortUpsertSchema.parse({ name: 'Ocak', startsAt: '2027-01-15T10:00:00Z', endsAt: null, enrollmentOpensAt: '', enrollmentClosesAt: undefined });
    expect(c.endsAt).toBeNull();
    expect(cohortUpsertSchema.safeParse({ name: 'x', startsAt: '2027-02-01T00:00:00Z', endsAt: '2027-01-01T00:00:00Z' }).success).toBe(false);
  });

  it('folds Turkish letters in coupon codes', () => {
    expect(normalizeCouponCode('hediye')).toBe('HEDIYE');
    expect(normalizeCouponCode(' İndirim 10 ')).toBe('INDIRIM10');
    expect(couponUpsertSchema.parse({ code: 'yaz', type: 'FIXED', value: 50 }).value).toBe(5000);
    expect(couponUpsertSchema.safeParse({ code: 'yaz', type: 'PERCENT', value: 150 }).success).toBe(false);
  });

  it('checks TCKN and corporate tax numbers', () => {
    expect(isValidTckn('10000000146')).toBe(true);
    expect(isValidTckn('12345678901')).toBe(false);
    const base = { fullName: 'Ada Yılmaz', email: 'A@x.com', phone: '05320000000', address: 'Moda Cad. No 1', city: 'İstanbul' };
    const legal = { preInfoVersion: 'v', distanceSalesVersion: 'v', acceptPreInfo: true, acceptDistanceSales: true };
    expect(checkoutSchema.safeParse({ billing: { ...base, type: 'CORPORATE', companyName: 'X A.Ş.', taxOffice: 'Kadıköy', taxNumber: '123' }, ...legal }).success).toBe(false);
    expect(checkoutSchema.safeParse({ billing: { ...base, type: 'CORPORATE', companyName: 'X A.Ş.', taxOffice: 'Kadıköy', taxNumber: '1234567890' }, ...legal }).success).toBe(true);
    expect(checkoutSchema.safeParse({ billing: { ...base, type: 'INDIVIDUAL', identityNumber: '10000000146' }, ...legal, acceptPreInfo: false }).success).toBe(false);
  });
});
