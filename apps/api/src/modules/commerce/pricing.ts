/**
 * Cart/order arithmetic in minor units (kuruş). Prices are tax-inclusive (Turkish consumer
 * pricing): the KDV contained in a line is total × rate / (10000 + rate), rounded per line.
 * Pure functions — covered by unit tests.
 */

export interface PriceLine {
  key: string;
  productId: string;
  unitMinor: number;
  quantity: number;
  taxRateBp: number;
}

export interface CouponRule {
  type: 'PERCENT' | 'FIXED';
  value: number;
  /** Empty = every product is eligible. */
  productIds: string[];
}

export interface PricedLine extends PriceLine {
  subtotalMinor: number;
  discountMinor: number;
  totalMinor: number;
  taxMinor: number;
}

export interface PricedCart {
  lines: PricedLine[];
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
  /** A coupon was given but no line is eligible. */
  couponIneligible: boolean;
}

export function taxIncluded(totalMinor: number, rateBp: number): number {
  return rateBp <= 0 ? 0 : Math.round((totalMinor * rateBp) / (10_000 + rateBp));
}

/** Splits `amount` over `weights` proportionally; remainders go to the largest fractions. */
export function allocate(amount: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum || amount <= 0) return weights.map(() => 0);
  const raw = weights.map((w) => (amount * w) / sum);
  const out = raw.map(Math.floor);
  let rest = amount - out.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) {
    if (rest <= 0) break;
    out[i]!++;
    rest--;
  }
  return out;
}

export function priceCart(lines: PriceLine[], coupon?: CouponRule | null): PricedCart {
  const subtotals = lines.map((l) => l.unitMinor * l.quantity);
  const eligible = lines.map((l) => Boolean(coupon) && (coupon!.productIds.length === 0 || coupon!.productIds.includes(l.productId)));
  const eligibleSum = subtotals.reduce((a, s, i) => a + (eligible[i] ? s : 0), 0);

  let discounts = lines.map(() => 0);
  if (coupon && eligibleSum > 0) {
    if (coupon.type === 'PERCENT') {
      const total = Math.round((eligibleSum * Math.min(100, coupon.value)) / 100);
      discounts = allocate(total, subtotals.map((s, i) => (eligible[i] ? s : 0)));
    } else {
      discounts = allocate(Math.min(coupon.value, eligibleSum), subtotals.map((s, i) => (eligible[i] ? s : 0)));
    }
  }

  const priced = lines.map((l, i) => {
    const total = subtotals[i]! - discounts[i]!;
    return { ...l, subtotalMinor: subtotals[i]!, discountMinor: discounts[i]!, totalMinor: total, taxMinor: taxIncluded(total, l.taxRateBp) };
  });
  const sum = (k: 'subtotalMinor' | 'discountMinor' | 'totalMinor' | 'taxMinor') => priced.reduce((a, l) => a + l[k], 0);
  return {
    lines: priced,
    subtotalMinor: sum('subtotalMinor'),
    discountMinor: sum('discountMinor'),
    taxMinor: sum('taxMinor'),
    totalMinor: sum('totalMinor'),
    couponIneligible: Boolean(coupon) && eligibleSum === 0,
  };
}

/** Minor units → iyzico price string ("1499.9", "100.0"). */
export function toProviderPrice(minor: number): string {
  const s = (minor / 100).toFixed(2).replace(/0$/, '');
  return s.endsWith('.') ? `${s}0` : s;
}

/** iyzico price (number or string) → minor units. */
export function fromProviderPrice(v: string | number | undefined | null): number | null {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}
