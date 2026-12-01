import { type MediaDto } from './cms-types';

export interface PublicCohort {
  id: string;
  name: string;
  startsAt: string | null;
  endsAt: string | null;
  enrollmentClosesAt: string | null;
  seatsLeft: number | null;
  price: PublicPrice | null;
  purchasable: boolean;
}

/** Live price (ADR-047): early-bird tier or normal price, with the special-day discount applied. */
export interface PublicPrice {
  id: string;
  amountMinor: number;
  currency: string;
  label: string | null;
  /** When this price ends (tier end or special-day end). */
  validTo: string | null;
  /** Normal price, shown struck through when something is discounted. */
  regularMinor: number | null;
  earlyBird?: boolean;
  specialDay?: boolean;
}

export interface PublicProgram {
  id: string;
  kind: 'PROGRAM' | 'WORKSHOP' | 'SHORT_COURSE' | 'LIFELONG' | 'CORPORATE' | 'INDIVIDUAL';
  delivery: 'SYNC' | 'ASYNC' | 'HYBRID';
  title: string;
  slug: string;
  summary: string | null;
  description?: string | null;
  durationMinutes: number | null;
  level: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  cover: MediaDto | null;
  productId: string | null;
  cohorts: PublicCohort[];
  price: PublicPrice | null;
  fromMinor: number | null;
  purchasable: boolean;
  /** Programmes given with this one, lifetime access (ADR-041). */
  gifts?: { title: string; slug: string }[];
  /** Detail endpoint only: published programmes that give this one for free (gift showcase). */
  giftedBy?: Omit<PublicProgram, 'gifts' | 'giftedBy' | 'landing' | 'curriculum' | 'description'>[];
  /** Detail endpoint only: the linked CMS landing page's published blocks (ADR-040). */
  landing?: { blocks: { type: string; data: unknown; isVisible?: boolean }[]; media: Record<string, MediaDto> } | null;
  /** Detail endpoint only: published lesson outline. */
  curriculum?: { title: string; summary: string | null; lessons: { title: string; type: string; durationMinutes: number | null; isPreview: boolean }[] }[];
}

export interface CartLine {
  itemId: string;
  productId: string;
  cohortId: string | null;
  name: string;
  programSlug: string | null;
  cohortName: string | null;
  startsAt: string | null;
  unitMinor: number;
  quantity: number;
  subtotalMinor: number;
  discountMinor: number;
  totalMinor: number;
  issue: string | null;
}

export interface CartDto {
  id: string | null;
  items: CartLine[];
  coupon: { code: string; type: 'PERCENT' | 'FIXED'; value: number; valid: boolean; reason: string | null } | null;
  totals: { subtotalMinor: number; discountMinor: number; taxMinor: number; totalMinor: number; couponIneligible: boolean };
  legal: { preInfo: string; distanceSales: string };
}

export interface BuyerOrder {
  id: string;
  number: string;
  status: 'AWAITING_PAYMENT' | 'PAID' | 'PARTIALLY_REFUNDED' | 'REFUNDED' | 'CANCELLED' | 'EXPIRED';
  placedAt: string;
  paidAt: string | null;
  expiresAt: string;
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
  couponCode: string | null;
  items: { id: string; name: string; quantity: number; unitPriceMinor: number; discountMinor: number; totalMinor: number; refundedMinor: number }[];
  lastAttempt?: { status: string; failureMessage: string | null; cardFamily: string | null; cardLastFour: string | null } | null;
  payable?: boolean;
}

const tl = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' });
export const formatTl = (minor: number) => tl.format(minor / 100);

export const KIND_LABEL: Record<PublicProgram['kind'], string> = { PROGRAM: 'Sertifikalı program', WORKSHOP: 'Atölye', SHORT_COURSE: 'Kısa eğitim', LIFELONG: 'Ömür boyu eğitim', CORPORATE: 'Kurumsal', INDIVIDUAL: 'Bireysel' };

/** Catalogue categories used by the Eğitimler menu and the /egitimler?tur= filter (ADR-039). */
export const PROGRAM_CATEGORIES = [
  { key: 'atolye', label: 'Kısa süreli uygulamalı atölyeler', kinds: ['WORKSHOP', 'SHORT_COURSE'] },
  { key: 'sertifikali', label: 'Sertifikalı uygulamalı eğitim programları', kinds: ['PROGRAM'] },
  { key: 'omur-boyu', label: 'Ömür boyu eğitim programları', kinds: ['LIFELONG'] },
] as const satisfies readonly { key: string; label: string; kinds: readonly PublicProgram['kind'][] }[];
export const DELIVERY_LABEL: Record<PublicProgram['delivery'], string> = { SYNC: 'Canlı', ASYNC: 'Kendi hızında', HYBRID: 'Karma' };

export const formatDate = (iso: string | null) => (iso ? new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Istanbul' }).format(new Date(iso)) : null);

/** Lets the header cart badge refresh after cart changes. */
export const CART_CHANGED_EVENT = 'cz:cart-changed';
