import { describe, expect, it } from 'vitest';
import { allocate, fromProviderPrice, priceCart, taxIncluded, toProviderPrice } from './pricing.js';

const line = (key: string, unitMinor: number, quantity = 1, productId = key, taxRateBp = 2000) => ({ key, productId, unitMinor, quantity, taxRateBp });

describe('pricing', () => {
  it('extracts tax from tax-inclusive totals', () => {
    expect(taxIncluded(12_000, 2000)).toBe(2_000);
    expect(taxIncluded(11_000, 1000)).toBe(1_000);
    expect(taxIncluded(5_000, 0)).toBe(0);
  });

  it('allocates without losing kuruş', () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(0, [5, 5])).toEqual([0, 0]);
    expect(allocate(7, [0, 3])).toEqual([0, 7]);
  });

  it('applies a percent coupon only to eligible products', () => {
    const r = priceCart([line('a', 100_00), line('b', 50_00)], { type: 'PERCENT', value: 10, productIds: ['a'] });
    expect(r.lines.map((l) => l.discountMinor)).toEqual([10_00, 0]);
    expect(r).toMatchObject({ subtotalMinor: 150_00, discountMinor: 10_00, totalMinor: 140_00, couponIneligible: false });
  });

  it('caps a fixed coupon at the eligible subtotal and spreads it pro rata', () => {
    const r = priceCart([line('a', 300_00), line('b', 100_00)], { type: 'FIXED', value: 1_000_00, productIds: [] });
    expect(r.totalMinor).toBe(0);
    const s = priceCart([line('a', 300_00), line('b', 100_00)], { type: 'FIXED', value: 100_00, productIds: [] });
    expect(s.lines.map((l) => l.discountMinor)).toEqual([75_00, 25_00]);
    expect(s.taxMinor).toBe(taxIncluded(225_00, 2000) + taxIncluded(75_00, 2000));
  });

  it('flags a coupon that matches nothing', () => {
    expect(priceCart([line('a', 10_00)], { type: 'PERCENT', value: 50, productIds: ['zzz'] }).couponIneligible).toBe(true);
  });

  it('formats provider prices', () => {
    expect(toProviderPrice(149_990)).toBe('1499.9');
    expect(toProviderPrice(10_000)).toBe('100.0');
    expect(toProviderPrice(12_345)).toBe('123.45');
    expect(fromProviderPrice('1499.9')).toBe(149_990);
    expect(fromProviderPrice(undefined)).toBeNull();
  });
});
