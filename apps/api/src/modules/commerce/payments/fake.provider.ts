import { randomUUID } from 'node:crypto';
import { type InitializeInput, type InitializeResult, type PaymentProvider, type RefundInput, type RefundResult, type RetrieveOutcome, type RetrieveResult } from './provider.js';

interface FakeCheckout {
  input: InitializeInput;
  outcome: RetrieveOutcome;
  paymentId?: string;
  /** Simulates a tampered/mismatching provider response. */
  tamper?: 'amount' | 'signature';
}

/**
 * Local stand-in for iyzico (dev/test only; production config refuses it). Serves a payment
 * page at `/api/v1/payments/fake/:token` where the buyer picks an outcome; tests drive it via
 * `setOutcome`. State is in memory — enough for a single dev process and the test suite.
 */
export class FakePaymentProvider implements PaymentProvider {
  readonly kind = 'FAKE' as const;
  private readonly checkouts = new Map<string, FakeCheckout>();
  private readonly refunded = new Map<string, number>();
  failNextInitialize = false;
  failRefunds = false;

  constructor(private readonly apiBaseUrl: string) {}

  async initialize(input: InitializeInput): Promise<InitializeResult> {
    if (this.failNextInitialize) {
      this.failNextInitialize = false;
      return { ok: false, errorCode: 'FAKE_INIT', errorMessage: 'Sahte sağlayıcı hatası', raw: {} };
    }
    const token = randomUUID();
    this.checkouts.set(token, { input, outcome: 'pending' });
    return { ok: true, token, paymentPageUrl: `${this.apiBaseUrl}/api/v1/payments/fake/${token}`, signatureValid: true, raw: { status: 'success', conversationId: input.conversationId } };
  }

  async retrieve(token: string): Promise<RetrieveResult> {
    const c = this.checkouts.get(token);
    if (!c) return { outcome: 'pending', items: [], signatureValid: null, errorCode: 'NOT_FOUND', raw: { status: 'failure' } };
    const paid = c.outcome === 'success' || c.outcome === 'review';
    if (paid) c.paymentId ??= String(Math.floor(Math.random() * 1e9));
    return {
      outcome: c.outcome,
      paymentId: c.paymentId,
      priceMinor: paid ? c.input.priceMinor + (c.tamper === 'amount' ? 100 : 0) : null,
      paidPriceMinor: paid ? c.input.priceMinor : null,
      currency: c.input.currency,
      basketId: c.input.basketId,
      conversationId: c.input.conversationId,
      installment: 1,
      cardFamily: paid ? 'Bonus' : undefined,
      lastFour: paid ? '0008' : undefined,
      items: paid ? c.input.items.map((i) => ({ itemId: i.id, paymentTransactionId: `tx-${i.id}`, paidPriceMinor: i.priceMinor })) : [],
      errorCode: c.outcome === 'failure' ? '10051' : undefined,
      errorMessage: c.outcome === 'failure' ? 'Kart limiti yetersiz' : undefined,
      signatureValid: c.tamper === 'signature' ? false : true,
      raw: { status: 'success', paymentStatus: c.outcome.toUpperCase() },
    };
  }

  async refund(input: RefundInput): Promise<RefundResult> {
    if (this.failRefunds) return { ok: false, errorCode: 'FAKE_REFUND', errorMessage: 'Sahte iade hatası', raw: {} };
    this.refunded.set(input.paymentTransactionId, (this.refunded.get(input.paymentTransactionId) ?? 0) + input.amountMinor);
    return { ok: true, providerRefundId: `rf-${randomUUID().slice(0, 8)}`, raw: { status: 'success' } };
  }

  /* ── dev page / test hooks ── */

  get(token: string) {
    return this.checkouts.get(token);
  }

  setOutcome(token: string, outcome: RetrieveOutcome, tamper?: FakeCheckout['tamper']) {
    const c = this.checkouts.get(token);
    if (!c) throw new Error('unknown fake checkout');
    c.outcome = outcome;
    c.tamper = tamper;
  }

  /** Token of the most recent checkout for a conversation (attempt) id — test helper. */
  tokenFor(conversationId: string): string | undefined {
    return [...this.checkouts.entries()].reverse().find(([, c]) => c.input.conversationId === conversationId)?.[0];
  }
}
