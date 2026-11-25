import { createHmac, randomBytes } from 'node:crypto';
import { safeEqual } from '../../../common/security/crypto.js';
import { fromProviderPrice, toProviderPrice } from '../pricing.js';
import { type InitializeInput, type InitializeResult, type PaymentProvider, type RefundInput, type RefundResult, type RetrieveResult } from './provider.js';

interface IyzicoConfig {
  apiKey: string;
  secretKey: string;
  baseUrl: string;
  /** Request timeout (ms). */
  timeoutMs?: number;
}

type Json = Record<string, unknown>;

/**
 * iyzico Checkout Form adapter over the REST API with IYZWSv2 authentication (the official
 * `iyzipay` SDK is callback-based and unmaintained for ESM; the wire format is the same).
 *
 * ⚠️ Not yet exercised against the sandbox (no credentials on the build machine). Before going
 * live run the sandbox test matrix in docs/DEPLOYMENT.md §payments — especially response
 * signature verification, which fails closed (a mismatch never marks a payment as paid).
 */
export class IyzicoCheckoutFormProvider implements PaymentProvider {
  readonly kind = 'IYZICO' as const;

  constructor(private readonly cfg: IyzicoConfig) {}

  async initialize(input: InitializeInput): Promise<InitializeResult> {
    const price = toProviderPrice(input.priceMinor);
    const body = {
      locale: 'tr',
      conversationId: input.conversationId,
      price,
      paidPrice: price,
      currency: input.currency,
      basketId: input.basketId,
      paymentGroup: 'PRODUCT',
      callbackUrl: input.callbackUrl,
      enabledInstallments: [1, 2, 3, 6, 9],
      buyer: {
        id: input.buyer.id,
        name: input.buyer.name,
        surname: input.buyer.surname,
        gsmNumber: input.buyer.phone,
        email: input.buyer.email,
        identityNumber: input.buyer.identityNumber,
        registrationAddress: input.buyer.address,
        ip: input.buyer.ip,
        city: input.buyer.city,
        country: input.buyer.country,
        ...(input.buyer.zipCode ? { zipCode: input.buyer.zipCode } : {}),
      },
      billingAddress: {
        contactName: input.billingAddress.contactName,
        city: input.billingAddress.city,
        country: input.billingAddress.country,
        address: input.billingAddress.address,
        ...(input.billingAddress.zipCode ? { zipCode: input.billingAddress.zipCode } : {}),
      },
      basketItems: input.items.map((i) => ({ id: i.id, name: i.name.slice(0, 100), category1: i.category, itemType: 'VIRTUAL', price: toProviderPrice(i.priceMinor) })),
    };
    const res = await this.post('/payment/iyzipos/checkoutform/initialize/auth/ecom', body);
    const ok = res.status === 'success' && typeof res.token === 'string';
    return {
      ok,
      token: ok ? String(res.token) : undefined,
      paymentPageUrl: ok ? String(res.paymentPageUrl) : undefined,
      errorCode: ok ? undefined : String(res.errorCode ?? 'UNKNOWN'),
      errorMessage: ok ? undefined : String(res.errorMessage ?? 'iyzico isteği başarısız'),
      signatureValid: ok ? this.verify(res.signature, [res.conversationId, res.token]) : null,
      raw: res,
    };
  }

  async retrieve(token: string, conversationId: string): Promise<RetrieveResult> {
    const res = await this.post('/payment/iyzipos/checkoutform/auth/ecom/detail', { locale: 'tr', conversationId, token });
    const items = Array.isArray(res.itemTransactions)
      ? (res.itemTransactions as Json[]).map((t) => ({ itemId: String(t.itemId), paymentTransactionId: String(t.paymentTransactionId), paidPriceMinor: fromProviderPrice(t.paidPrice as string) }))
      : [];
    const base = {
      paymentId: res.paymentId ? String(res.paymentId) : undefined,
      priceMinor: fromProviderPrice(res.price as string),
      paidPriceMinor: fromProviderPrice(res.paidPrice as string),
      currency: res.currency ? String(res.currency) : undefined,
      basketId: res.basketId ? String(res.basketId) : undefined,
      conversationId: res.conversationId ? String(res.conversationId) : undefined,
      installment: typeof res.installment === 'number' ? res.installment : undefined,
      cardFamily: res.cardFamily ? String(res.cardFamily) : undefined,
      lastFour: res.lastFourDigits ? String(res.lastFourDigits) : undefined,
      items,
      errorCode: res.errorCode ? String(res.errorCode) : undefined,
      errorMessage: res.errorMessage ? String(res.errorMessage) : undefined,
      raw: res,
    };
    if (res.status !== 'success') return { ...base, outcome: 'pending', signatureValid: null };

    const signatureValid = this.verify(res.signature, [res.paymentStatus, res.paymentId, res.currency, res.basketId, res.conversationId, res.paidPrice, res.price, res.token]);
    const ps = String(res.paymentStatus ?? '');
    const outcome = ps === 'SUCCESS' ? (res.fraudStatus === 1 ? 'success' : res.fraudStatus === -1 ? 'failure' : 'review') : ps === 'FAILURE' ? 'failure' : 'pending';
    return { ...base, outcome, signatureValid };
  }

  async refund(input: RefundInput): Promise<RefundResult> {
    const res = await this.post('/payment/refund', {
      locale: 'tr',
      conversationId: input.conversationId,
      paymentTransactionId: input.paymentTransactionId,
      price: toProviderPrice(input.amountMinor),
      currency: input.currency,
      ip: input.ip,
    });
    const ok = res.status === 'success';
    return { ok, providerRefundId: ok ? String(res.paymentTransactionId ?? res.paymentId ?? '') : undefined, errorCode: ok ? undefined : String(res.errorCode ?? 'UNKNOWN'), errorMessage: ok ? undefined : String(res.errorMessage ?? ''), raw: res };
  }

  /** HMAC-SHA256 over the colon-joined fields, hex — iyzico response signature scheme. */
  private verify(signature: unknown, fields: unknown[]): boolean | null {
    if (typeof signature !== 'string' || !signature) return null;
    const expected = createHmac('sha256', this.cfg.secretKey).update(fields.map((f) => (f === undefined || f === null ? '' : String(f))).join(':')).digest('hex');
    return safeEqual(expected, signature.toLowerCase());
  }

  private async post(path: string, body: Json): Promise<Json> {
    const json = JSON.stringify(body);
    const rnd = `${Date.now()}${randomBytes(6).toString('hex')}`;
    const signature = createHmac('sha256', this.cfg.secretKey).update(rnd + path + json).digest('hex');
    const auth = Buffer.from(`apiKey:${this.cfg.apiKey}&randomKey:${rnd}&signature:${signature}`).toString('base64');
    try {
      const res = await fetch(new URL(path, this.cfg.baseUrl), {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json', authorization: `IYZWSv2 ${auth}`, 'x-iyzi-rnd': rnd },
        body: json,
        signal: AbortSignal.timeout(this.cfg.timeoutMs ?? 20_000),
      });
      const parsed = (await res.json().catch(() => ({}))) as Json;
      return res.ok ? parsed : { status: 'failure', errorCode: `HTTP_${res.status}`, errorMessage: String(parsed.errorMessage ?? res.statusText), ...parsed };
    } catch (err) {
      return { status: 'failure', errorCode: 'NETWORK', errorMessage: (err as Error).message };
    }
  }
}
