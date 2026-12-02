import { planPriceRows } from '@cozomia/validation';
import { describe, expect, it } from 'vitest';
import { activeRule, effectivePrice, type PriceRow, type RuleRow } from './price-rules.js';

const DAY = 86_400_000;
const D = new Date('2027-03-01T09:00:00Z'); // normal price date
const X = 400_000; // 4.000 TL

/** Rows of the plan "60 days before: X/4, 30 days before: X/2, from D: X". */
const plan = planPriceRows({ amount: X, regularFrom: D, tiers: [{ days: 30, amount: X / 2 }, { days: 60, amount: X / 4 }] }).map(
  (r, i): PriceRow => ({ ...r, id: `p${i}`, cohortId: null, currency: 'TRY', isActive: true }),
);
const at = (daysBefore: number) => new Date(D.getTime() - daysBefore * DAY);
const rule = (over: Partial<RuleRow> = {}): RuleRow => ({ id: 'r1', name: '23 Nisan', percent: 20, startsAt: at(400), endsAt: new Date(D.getTime() + 400 * DAY), programIds: [], isActive: true, ...over });

describe('price plan tiers', () => {
  it('sells the earliest tier before its day and up to the next tier', () => {
    expect(effectivePrice(plan, null, [], 'prog', at(120))!.amountMinor).toBe(X / 4);
    expect(effectivePrice(plan, null, [], 'prog', at(60))!.amountMinor).toBe(X / 4);
    expect(effectivePrice(plan, null, [], 'prog', at(31))!.amountMinor).toBe(X / 4);
  });

  it('switches to the next tier N days before and to the normal price on the date', () => {
    expect(effectivePrice(plan, null, [], 'prog', at(30))!.amountMinor).toBe(X / 2);
    expect(effectivePrice(plan, null, [], 'prog', at(1))!.amountMinor).toBe(X / 2);
    const normal = effectivePrice(plan, null, [], 'prog', D)!;
    expect(normal.amountMinor).toBe(X);
    expect(normal.regularMinor).toBeNull();
  });

  it('shows the normal price struck through and when the tier ends', () => {
    const e = effectivePrice(plan, null, [], 'prog', at(45))!;
    expect(e.regularMinor).toBe(X);
    expect(e.validTo).toEqual(at(30));
    expect(e.label).toBe('Erken kayıt (60 gün kala)');
  });

  it('without tiers the normal price applies at once', () => {
    const rows = planPriceRows({ amount: X, regularFrom: D, tiers: [] });
    expect(rows).toEqual([{ amountMinor: X, earlyDays: null, validFrom: null, validTo: null, label: null }]);
  });
});

describe('special-day rules', () => {
  it('override the price plan: early-bird tiers pause and the normal price is discounted (ADR-058)', () => {
    expect(effectivePrice(plan, null, [rule()], 'prog', D)!.amountMinor).toBe(320_000);
    // 20 % off X = 320.000, even though the 60-day tier (X/4) would be cheaper.
    const e = effectivePrice(plan, null, [rule()], 'prog', at(45))!;
    expect(e.amountMinor).toBe(320_000);
    expect(e.ruleId).toBe('r1');
    expect(e.row.earlyDays).toBeNull();
    expect(e.regularMinor).toBe(X);
    expect(effectivePrice(plan, null, [rule({ percent: 60 })], 'prog', at(10))!.amountMinor).toBe(160_000);
    // Once the rule ends (or for programmes outside it) the tiers apply again.
    expect(effectivePrice(plan, null, [rule({ programIds: ['other'] })], 'prog', at(45))!.amountMinor).toBe(X / 4);
  });

  it('discount a lone early-bird row when there is no normal price', () => {
    const only = plan.filter((p) => p.earlyDays !== null);
    expect(effectivePrice(only, null, [rule()], 'prog', at(45))!.amountMinor).toBe(80_000);
  });

  it('label the price and end with the rule', () => {
    const r = rule({ endsAt: new Date(D.getTime() + 2 * DAY) });
    const e = effectivePrice(plan, null, [r], 'prog', D)!;
    expect(e.label).toBe('23 Nisan · %20 indirim');
    expect(e.regularMinor).toBe(X);
    expect(e.validTo).toEqual(r.endsAt);
  });

  it('respect the programme list, the window and the active flag; the best rule wins', () => {
    expect(activeRule([rule({ programIds: ['other'] })], 'prog', D)).toBeNull();
    expect(activeRule([rule({ programIds: ['prog'] })], 'prog', D)?.id).toBe('r1');
    expect(activeRule([rule({ isActive: false })], 'prog', D)).toBeNull();
    expect(activeRule([rule({ startsAt: new Date(D.getTime() + DAY) })], 'prog', D)).toBeNull();
    expect(activeRule([rule(), rule({ id: 'r2', percent: 35 })], 'prog', D)?.id).toBe('r2');
  });
});
