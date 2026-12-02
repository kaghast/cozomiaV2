import { type MediaDto } from './cms-types';

/** A live special-day discount and the programmes it discounts now (GET /public/promotions, ADR-055). */
export interface Promotion {
  id: string;
  name: string;
  percent: number;
  startsAt: string;
  endsAt: string;
  allPrograms: boolean;
  programs: {
    id: string;
    title: string;
    slug: string;
    kind: string;
    summary: string | null;
    cover: MediaDto | null;
    amountMinor: number;
    regularMinor: number | null;
    /** The early-bird tier is cheaper than the campaign price and is what is sold (ADR-056). */
    earlyBird: boolean;
  }[];
}

/** "24 Nisan 23:59" — the last minute of the campaign (its end is exclusive), Istanbul time. */
export function promoDeadline(endsAt: string): string {
  const last = new Date(new Date(endsAt).getTime() - 60_000);
  const day = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', timeZone: 'Europe/Istanbul' }).format(last);
  const time = new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' }).format(last);
  return `${day} ${time}`;
}
