/**
 * Payment provider port (ADR-011). Amounts are minor units; adapters convert.
 * Nothing returned here grants access by itself — PaymentsService verifies and transitions.
 */

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

export interface InitializeInput {
  /** Our attempt id — iyzico `conversationId`. */
  conversationId: string;
  /** Our order id — iyzico `basketId`. */
  basketId: string;
  priceMinor: number;
  currency: string;
  callbackUrl: string;
  buyer: {
    id: string;
    name: string;
    surname: string;
    email: string;
    phone: string;
    identityNumber: string;
    address: string;
    city: string;
    country: string;
    zipCode?: string | null;
    ip: string;
  };
  billingAddress: { contactName: string; address: string; city: string; country: string; zipCode?: string | null };
  items: { id: string; name: string; category: string; priceMinor: number }[];
}

export interface InitializeResult {
  ok: boolean;
  token?: string;
  paymentPageUrl?: string;
  errorCode?: string;
  errorMessage?: string;
  signatureValid?: boolean | null;
  raw: unknown;
}

export type RetrieveOutcome = 'success' | 'failure' | 'pending' | 'review';

export interface RetrieveResult {
  outcome: RetrieveOutcome;
  paymentId?: string;
  priceMinor?: number | null;
  paidPriceMinor?: number | null;
  currency?: string;
  basketId?: string;
  conversationId?: string;
  installment?: number;
  cardFamily?: string;
  lastFour?: string;
  items: { itemId: string; paymentTransactionId: string; paidPriceMinor: number | null }[];
  errorCode?: string;
  errorMessage?: string;
  /** null = the provider sent no signature to check. */
  signatureValid: boolean | null;
  raw: unknown;
}

export interface RefundInput {
  paymentTransactionId: string;
  amountMinor: number;
  currency: string;
  conversationId: string;
  ip: string;
}

export interface RefundResult {
  ok: boolean;
  providerRefundId?: string;
  errorCode?: string;
  errorMessage?: string;
  raw: unknown;
}

export interface PaymentProvider {
  readonly kind: 'IYZICO' | 'FAKE';
  initialize(input: InitializeInput): Promise<InitializeResult>;
  retrieve(token: string, conversationId: string): Promise<RetrieveResult>;
  refund(input: RefundInput): Promise<RefundResult>;
}

/** Drops personal/secret fields before a provider payload is stored in payment_events. */
export function redact(value: unknown): unknown {
  const SECRET = /^(identityNumber|gsmNumber|email|registrationAddress|address|cardNumber|cvc|token|checkoutFormContent|paymentPageUrl|ip|name|surname|contactName|lastFourDigits|binNumber|cardHolderName)$/i;
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, SECRET.test(k) ? '[redacted]' : redact(v)]));
  }
  return value;
}

/** PAYMENT_PROVIDER=disabled: checkout is refused earlier; this only keeps reconciliation/refunds safe. */
export class DisabledPaymentProvider implements PaymentProvider {
  readonly kind = 'IYZICO' as const;
  async initialize(): Promise<InitializeResult> {
    return { ok: false, errorCode: 'DISABLED', errorMessage: 'Online ödeme kapalı', raw: {} };
  }
  async retrieve(): Promise<RetrieveResult> {
    return { outcome: 'pending', items: [], signatureValid: null, raw: {} };
  }
  async refund(): Promise<RefundResult> {
    return { ok: false, errorCode: 'DISABLED', errorMessage: 'Online ödeme kapalı; iadeyi ödeme kuruluşu panelinden yapın.', raw: {} };
  }
}
