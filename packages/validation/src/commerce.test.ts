import { describe, expect, it } from 'vitest';
import { checkoutSchema, cohortUpsertSchema, couponUpsertSchema, isValidTckn, normalizeCouponCode, pricePlanSchema, priceUpsertSchema, pricingRuleUpsertSchema } from './commerce.js';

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

  it('price plan: tiers need a date, distinct days and a lower amount', () => {
    expect(pricePlanSchema.safeParse({ amount: 4000, tiers: [{ days: 30, amount: 2000 }] }).success).toBe(false);
    expect(pricePlanSchema.safeParse({ amount: 4000, regularFrom: '2027-03-01', tiers: [{ days: 30, amount: 2000 }, { days: 30, amount: 1000 }] }).success).toBe(false);
    expect(pricePlanSchema.safeParse({ amount: 4000, regularFrom: '2027-03-01', tiers: [{ days: 30, amount: 4000 }] }).success).toBe(false);
    const ok = pricePlanSchema.parse({ amount: '4000', regularFrom: '2027-03-01', tiers: [{ days: '60', amount: 1000 }, { days: 30, amount: 2000 }] });
    expect(ok.amount).toBe(400_000);
    expect(ok.tiers.map((t) => t.amount)).toEqual([100_000, 200_000]);
  });

  it('pricing rule: 1–90 percent and the end after the start', () => {
    expect(pricingRuleUpsertSchema.safeParse({ name: '23 Nisan', percent: 95, startsAt: '2027-04-23', endsAt: '2027-04-24' }).success).toBe(false);
    expect(pricingRuleUpsertSchema.safeParse({ name: '23 Nisan', percent: 20, startsAt: '2027-04-24', endsAt: '2027-04-23' }).success).toBe(false);
    expect(pricingRuleUpsertSchema.parse({ name: '23 Nisan', percent: 20, startsAt: '2027-04-23', endsAt: '2027-04-24' }).programIds).toEqual([]);
  });
});
