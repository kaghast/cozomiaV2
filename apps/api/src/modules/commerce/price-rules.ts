/**
 * Effective price (ADR-047): the currently valid price row (cohort price first, then the lowest,
 * e.g. an early-bird tier) and, when that row is a normal price, the best active special-day
 * discount (e.g. 23 Nisan) for the programme. Early-bird tiers are never discounted further; while
 * one runs, the special-day price applies instead when it is cheaper (ADR-056).
 * Pure — covered by unit tests.
 */

/** Currently valid price row: cohort-specific first, then the lowest (e.g. an early-bird tier). */
export function currentPrice<P extends { cohortId: string | null; amountMinor: number; isActive: boolean; validFrom: Date | null; validTo: Date | null }>(prices: P[], cohortId: string | null, now = new Date()): P | null {
  const valid = prices.filter((p) => p.isActive && (!p.validFrom || p.validFrom <= now) && (!p.validTo || p.validTo > now) && (p.cohortId === null || p.cohortId === cohortId));
  valid.sort((a, b) => Number(b.cohortId !== null) - Number(a.cohortId !== null) || a.amountMinor - b.amountMinor);
  return valid[0] ?? null;
}

export interface PriceRow {
  id: string;
  cohortId: string | null;
  amountMinor: number;
  currency: string;
  label: string | null;
  isActive: boolean;
  validFrom: Date | null;
  validTo: Date | null;
  earlyDays: number | null;
}

export interface RuleRow {
  id: string;
  name: string;
  percent: number;
  startsAt: Date;
  endsAt: Date;
  programIds: string[];
  isActive: boolean;
}

export interface EffectivePrice<P extends PriceRow = PriceRow> {
  row: P;
  amountMinor: number;
  /** Normal price to show struck through (null when nothing is discounted). */
  regularMinor: number | null;
  /** “Erken kayıt (60 gün kala)”, the special day's name or the row's own label. */
  label: string | null;
  /** When this price ends (tier end or special-day end). */
  validTo: Date | null;
  ruleId: string | null;
}

export function activeRule(rules: RuleRow[], programId: string | null, now = new Date()): RuleRow | null {
  const live = rules.filter((r) => r.isActive && r.startsAt <= now && r.endsAt > now && (r.programIds.length === 0 || (programId !== null && r.programIds.includes(programId))));
  live.sort((a, b) => b.percent - a.percent || a.endsAt.getTime() - b.endsAt.getTime());
  return live[0] ?? null;
}

export function discounted(amountMinor: number, percent: number): number {
  return Math.round((amountMinor * (100 - percent)) / 100);
}

export function effectivePrice<P extends PriceRow>(prices: P[], cohortId: string | null, rules: RuleRow[], programId: string | null, now = new Date()): EffectivePrice<P> | null {
  let row = currentPrice(prices, cohortId, now);
  if (!row) return null;
  // Highest active price of the same scope = the normal price, shown struck through.
  const regular = prices.filter((p) => p.isActive && (p.cohortId === null || p.cohortId === cohortId)).reduce((m, p) => Math.max(m, p.amountMinor), 0);
  const live = activeRule(rules, programId, now);
  let rule = row.earlyDays === null ? live : null;
  // ADR-056: discounts never stack, but the buyer gets the better one. While an early-bird tier
  // runs, a live special-day discount on the normal price wins when it is cheaper.
  if (live && row.earlyDays !== null) {
    // The normal price usually starts on the event date, so its future start is ignored here.
    const normal = currentPrice(prices.filter((p) => p.earlyDays === null).map((p) => ({ ...p, validFrom: null })), cohortId, now);
    if (normal && discounted(normal.amountMinor, live.percent) < row.amountMinor) {
      row = normal;
      rule = live;
    }
  }
  const amountMinor = rule ? discounted(row.amountMinor, rule.percent) : row.amountMinor;
  const validTo = rule ? (row.validTo && row.validTo < rule.endsAt ? row.validTo : rule.endsAt) : row.validTo;
  return {
    row,
    amountMinor,
    regularMinor: regular > amountMinor ? regular : null,
    label: rule ? `${rule.name} · %${rule.percent} indirim` : row.label,
    validTo,
    ruleId: rule?.id ?? null,
  };
}
