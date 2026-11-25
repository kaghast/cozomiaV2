import { ERROR_CODES } from '@cozomia/shared';
import { Inject, Injectable } from '@nestjs/common';
import { type AttemptStatus, Prisma } from '@cozomia/database';
import { type Logger } from 'pino';
import { APP_CONFIG, type AppConfig } from '../../../config/env.js';
import { AppException } from '../../../common/http/app-exception.js';
import { LOGGER } from '../../../common/logging/logger.js';
import { PrismaService } from '../../../common/prisma/prisma.service.js';
import { dataKey, decryptField, encryptField, pepperedHash, sha256 } from '../../../common/security/crypto.js';
import { OutboxService } from '../../system/index.js';
import { type BillingSnapshot, OrdersService } from '../orders.service.js';
import { PAYMENT_PROVIDER, type PaymentProvider, redact, type RetrieveResult } from './provider.js';

type Tx = Prisma.TransactionClient;
type Source = 'callback' | 'reconcile' | 'admin';

/** Allowed attempt transitions. SUCCEEDED is terminal; a late success may follow ABANDONED/FAILED/CANCELLED. */
const TRANSITIONS: Record<AttemptStatus, AttemptStatus[]> = {
  CREATED: ['REDIRECTED', 'FAILED', 'CANCELLED'],
  REDIRECTED: ['PROCESSING', 'SUCCEEDED', 'FAILED', 'ABANDONED', 'CANCELLED'],
  PROCESSING: ['SUCCEEDED', 'FAILED', 'ABANDONED'],
  ABANDONED: ['SUCCEEDED', 'FAILED'],
  CANCELLED: ['SUCCEEDED', 'FAILED'],
  FAILED: ['SUCCEEDED'],
  SUCCEEDED: [],
};

/**
 * Payment attempts and their state machine (ARCHITECTURE §8, ADR-011).
 * - The browser redirect never grants anything: only a server-side `retrieve` that passes all
 *   checks (signature, amount, currency, basket, conversation) moves an attempt to SUCCEEDED.
 * - Every transition happens under `SELECT … FOR UPDATE` on the attempt, so duplicate callbacks,
 *   the reconciler and admin re-verification can race safely; repeats are no-ops.
 * - Every provider call/callback/transition is appended to `payment_events` (redacted).
 */
@Injectable()
export class PaymentsService {
  private readonly key: Buffer;

  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    private readonly outbox: OutboxService,
    @Inject(PAYMENT_PROVIDER) readonly provider: PaymentProvider,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {
    this.key = dataKey(config);
  }

  /** Starts (or, for a repeated Idempotency-Key, returns) a payment attempt for the buyer's order. */
  async start(userId: string, orderId: string, idempotencyKey: string, ip: string): Promise<{ attemptId: string; paymentPageUrl: string }> {
    const scopedKey = `${orderId}:${idempotencyKey}`;
    const existing = await this.prisma.paymentAttempt.findUnique({ where: { idempotencyKey: scopedKey }, include: { payment: { include: { order: true } } } });
    if (existing) {
      if (existing.payment.order.userId !== userId) throw AppException.notFound('Sipariş bulunamadı.');
      if (existing.paymentPageUrl && existing.status === 'REDIRECTED') return { attemptId: existing.id, paymentPageUrl: existing.paymentPageUrl };
      throw AppException.conflict('Bu ödeme denemesi tamamlandı; yeni bir deneme başlatın.', ERROR_CODES.ORDER_NOT_PAYABLE);
    }

    const order = await this.prisma.order.findFirst({ where: { id: orderId, userId }, include: { items: true, payment: true, user: { include: { profile: true } } } });
    if (!order || !order.payment) throw AppException.notFound('Sipariş bulunamadı.');
    if (order.status !== 'AWAITING_PAYMENT' || order.expiresAt <= new Date() || order.totalMinor <= 0)
      throw AppException.conflict('Bu sipariş için ödeme yapılamaz. Sepetinizden yeniden sipariş oluşturun.', ERROR_CODES.ORDER_NOT_PAYABLE);
    const payment = order.payment;

    const attempt = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM payments WHERE id = ${payment.id}::uuid FOR UPDATE`;
      const busy = await tx.paymentAttempt.findFirst({ where: { paymentId: payment.id, status: 'PROCESSING' } });
      if (busy) throw AppException.conflict('Önceki ödemeniz doğrulanıyor; lütfen birkaç saniye sonra durumunu kontrol edin.', ERROR_CODES.ORDER_NOT_PAYABLE);
      // Older open attempts are superseded (a late success on them is still honoured).
      const open = await tx.paymentAttempt.findMany({ where: { paymentId: payment.id, status: { in: ['CREATED', 'REDIRECTED'] } } });
      for (const a of open) await this.transition(tx, a.id, a.status, 'CANCELLED', payment.id, { reason: 'superseded' });
      const last = await tx.paymentAttempt.aggregate({ where: { paymentId: payment.id }, _max: { attemptNo: true } });
      const a = await tx.paymentAttempt.create({
        data: { paymentId: payment.id, attemptNo: (last._max.attemptNo ?? 0) + 1, idempotencyKey: scopedKey, clientIpHash: pepperedHash(ip, this.config.HASH_PEPPER) },
      });
      await this.event(tx, payment.id, a.id, 'STATUS_CHANGE', { from: null, to: 'CREATED' });
      return a;
    });

    const b = order.billing as unknown as BillingSnapshot;
    const [name, ...rest] = b.fullName.trim().split(/\s+/);
    const items = order.items.filter((i) => i.totalMinor > 0);
    const input = {
      conversationId: attempt.id,
      basketId: order.id,
      priceMinor: order.totalMinor,
      currency: order.currency,
      callbackUrl: `${this.config.API_PUBLIC_URL}/api/v1/payments/callback/${attempt.id}`,
      buyer: {
        id: order.userId,
        name: name ?? b.fullName,
        surname: rest.join(' ') || (name ?? b.fullName),
        email: b.email,
        phone: b.phone,
        // iyzico requires an identity number; corporate buyers send the tax number's 11-digit placeholder per iyzico guidance.
        identityNumber: this.orders.decryptIdentity(b) ?? '11111111111',
        address: b.address,
        city: b.city,
        country: b.country,
        zipCode: b.zipCode,
        ip,
      },
      billingAddress: { contactName: b.type === 'CORPORATE' ? (b.companyName ?? b.fullName) : b.fullName, address: b.address, city: b.city, country: b.country, zipCode: b.zipCode },
      items: items.map((i) => ({ id: i.id, name: i.nameSnapshot, category: 'Eğitim', priceMinor: i.totalMinor })),
    };
    await this.event(this.prisma, payment.id, attempt.id, 'INIT_REQUEST', { payload: redact({ ...input, callbackUrl: input.callbackUrl }) });
    const init = await this.provider.initialize(input).catch((err: Error) => ({ ok: false as const, errorCode: 'EXCEPTION', errorMessage: err.message, raw: {}, token: undefined, paymentPageUrl: undefined, signatureValid: null }));
    await this.event(this.prisma, payment.id, attempt.id, 'INIT_RESPONSE', { payload: redact(init.raw), signatureValid: init.signatureValid ?? null });

    if (!init.ok || !init.token || !init.paymentPageUrl || init.signatureValid === false) {
      await this.prisma.$transaction(async (tx) => {
        await tx.paymentAttempt.update({ where: { id: attempt.id }, data: { failureCode: init.errorCode ?? 'SIGNATURE', failureMessage: (init.errorMessage ?? 'Ödeme başlatılamadı').slice(0, 500), resolvedAt: new Date() } });
        await this.transition(tx, attempt.id, 'CREATED', 'FAILED', payment.id, { reason: 'initialize' });
      });
      this.logger.warn({ attemptId: attempt.id, code: init.errorCode }, 'Payment initialize failed');
      throw AppException.badRequest(ERROR_CODES.PAYMENT_PROVIDER_ERROR, 'Ödeme sayfası şu anda açılamıyor. Lütfen biraz sonra yeniden deneyin.');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.paymentAttempt.update({
        where: { id: attempt.id },
        data: { tokenEnc: encryptField(init.token!, this.key), tokenHash: sha256(init.token!), paymentPageUrl: init.paymentPageUrl, initializedAt: new Date(), redirectedAt: new Date() },
      });
      await this.transition(tx, attempt.id, 'CREATED', 'REDIRECTED', payment.id);
      await this.outbox.add(tx, { aggregateType: 'order', aggregateId: order.id, type: 'commerce.checkout.started', payload: { orderId: order.id, attemptId: attempt.id } });
    });
    await this.outbox.kick();
    return { attemptId: attempt.id, paymentPageUrl: init.paymentPageUrl };
  }

  /** Provider callback (browser POST from iyzico). Only the token is used; the outcome comes from `retrieve`. */
  async handleCallback(attemptId: string, token: string | undefined): Promise<{ orderId: string | null }> {
    const attempt = await this.prisma.paymentAttempt.findUnique({ where: { id: attemptId }, include: { payment: true } });
    if (!attempt) return { orderId: null };
    const tokenMatches = Boolean(token && attempt.tokenHash && sha256(token) === attempt.tokenHash);
    await this.event(this.prisma, attempt.paymentId, attempt.id, 'CALLBACK', { payload: { tokenMatches } });
    if (!tokenMatches) {
      this.logger.warn({ attemptId }, 'Payment callback with unknown token ignored');
      return { orderId: attempt.payment.orderId };
    }
    await this.prisma.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<{ status: AttemptStatus }[]>`SELECT status FROM payment_attempts WHERE id = ${attemptId}::uuid FOR UPDATE`;
      await tx.paymentAttempt.update({ where: { id: attemptId }, data: { callbackReceivedAt: attempt.callbackReceivedAt ?? new Date() } });
      if (locked?.status === 'REDIRECTED') await this.transition(tx, attemptId, 'REDIRECTED', 'PROCESSING', attempt.paymentId);
    });
    await this.verify(attemptId, 'callback');
    return { orderId: attempt.payment.orderId };
  }

  /** Server-side retrieve + resolve. Safe to call any number of times. */
  async verify(attemptId: string, source: Source, now = new Date()): Promise<AttemptStatus> {
    const attempt = await this.prisma.paymentAttempt.findUniqueOrThrow({ where: { id: attemptId } });
    if (!attempt.tokenEnc) return attempt.status;
    const token = decryptField(attempt.tokenEnc, this.key);
    await this.event(this.prisma, attempt.paymentId, attemptId, 'RETRIEVE_REQUEST', { payload: { source } });
    let result: RetrieveResult;
    try {
      result = await this.provider.retrieve(token, attemptId);
    } catch (err) {
      this.logger.warn({ err, attemptId }, 'Payment retrieve failed');
      result = { outcome: 'pending', items: [], signatureValid: null, errorCode: 'EXCEPTION', errorMessage: (err as Error).message, raw: {} };
    }
    await this.event(this.prisma, attempt.paymentId, attemptId, 'RETRIEVE_RESPONSE', { payload: redact(result.raw), signatureValid: result.signatureValid });
    const status = await this.resolve(attemptId, result, source, now);
    await this.outbox.kick();
    return status;
  }

  private async resolve(attemptId: string, r: RetrieveResult, source: Source, now: Date): Promise<AttemptStatus> {
    return this.prisma.$transaction(
      async (tx) => {
        const [row] = await tx.$queryRaw<{ status: AttemptStatus }[]>`SELECT status FROM payment_attempts WHERE id = ${attemptId}::uuid FOR UPDATE`;
        const attempt = await tx.paymentAttempt.findUniqueOrThrow({ where: { id: attemptId }, include: { payment: { include: { order: true } } } });
        const from = row!.status;
        const payment = attempt.payment;
        const order = payment.order;
        await tx.paymentAttempt.update({ where: { id: attemptId }, data: { lastReconciledAt: now, reconcileCount: { increment: source === 'reconcile' ? 1 : 0 } } });

        if (r.outcome === 'success') {
          const problems: string[] = [];
          if (r.signatureValid === false) problems.push('imza doğrulanamadı');
          if (r.basketId !== order.id) problems.push('sepet kimliği uyuşmuyor');
          if (r.conversationId !== attempt.id) problems.push('işlem kimliği uyuşmuyor');
          if (r.priceMinor !== order.totalMinor) problems.push(`tutar uyuşmuyor (${r.priceMinor} ≠ ${order.totalMinor})`);
          if (r.currency && r.currency !== order.currency) problems.push('para birimi uyuşmuyor');
          if (problems.length) {
            // Fail closed: money may have moved, so staff must look — but nothing is granted.
            await tx.order.update({ where: { id: order.id }, data: { attentionReason: `Ödeme doğrulanamadı: ${problems.join(', ')}`.slice(0, 300) } });
            await this.event(tx, payment.id, attemptId, 'VERIFICATION_FAILED', { payload: { problems } });
            this.logger.error({ attemptId, problems }, 'Payment verification failed');
            return from;
          }
          if (from === 'SUCCEEDED') return from; // duplicate callback / reconcile: no-op
          if (!TRANSITIONS[from].includes('SUCCEEDED')) return from;

          await tx.paymentAttempt.update({
            where: { id: attemptId },
            data: { providerPaymentId: r.paymentId, paidPriceMinor: r.paidPriceMinor ?? null, installment: r.installment ?? null, cardFamily: r.cardFamily?.slice(0, 40) ?? null, cardLastFour: r.lastFour?.slice(-4) ?? null, resolvedAt: now, failureCode: null, failureMessage: null },
          });
          await this.transition(tx, attemptId, from, 'SUCCEEDED', payment.id, { source });
          const otherSuccess = await tx.paymentAttempt.count({ where: { paymentId: payment.id, status: 'SUCCEEDED', id: { not: attemptId } } });
          await tx.payment.update({ where: { id: payment.id }, data: { status: 'SUCCEEDED', capturedMinor: { increment: r.priceMinor ?? order.totalMinor } } });
          if (otherSuccess) {
            await tx.order.update({ where: { id: order.id }, data: { attentionReason: 'Aynı sipariş için ikinci başarılı ödeme alındı — fazla tahsilat iade edilmeli.' } });
            await this.event(tx, payment.id, attemptId, 'DUPLICATE_PAYMENT', {});
            return 'SUCCEEDED';
          }
          for (const it of r.items) await tx.orderItem.updateMany({ where: { id: it.itemId, orderId: order.id }, data: { providerItemTxId: it.paymentTransactionId } });
          await this.orders.markPaid(tx, order.id, attemptId);
          return 'SUCCEEDED';
        }

        if (r.outcome === 'failure') {
          if (!TRANSITIONS[from].includes('FAILED')) return from;
          await tx.paymentAttempt.update({ where: { id: attemptId }, data: { failureCode: r.errorCode?.slice(0, 40) ?? null, failureMessage: r.errorMessage?.slice(0, 500) ?? 'Ödeme reddedildi', resolvedAt: now } });
          await this.transition(tx, attemptId, from, 'FAILED', payment.id, { source, code: r.errorCode });
          if (from !== 'ABANDONED' && from !== 'CANCELLED') await this.outbox.add(tx, { aggregateType: 'order', aggregateId: order.id, type: 'commerce.payment.failed', payload: { orderId: order.id, attemptId, code: r.errorCode ?? null } });
          return 'FAILED';
        }

        // pending / review: give it time; abandon only after the timeout with no payment found.
        const startedAt = attempt.redirectedAt ?? attempt.createdAt;
        const timedOut = now.getTime() - startedAt.getTime() > this.config.PAYMENT_ABANDON_MINUTES * 60_000;
        if (r.outcome === 'pending' && timedOut && (from === 'REDIRECTED' || from === 'PROCESSING')) {
          await tx.paymentAttempt.update({ where: { id: attemptId }, data: { resolvedAt: now } });
          await this.transition(tx, attemptId, from, 'ABANDONED', payment.id, { source });
          await this.outbox.add(tx, { aggregateType: 'order', aggregateId: order.id, type: 'commerce.checkout.abandoned', payload: { orderId: order.id, attemptId } });
          return 'ABANDONED';
        }
        if (r.outcome === 'review' && from === 'REDIRECTED') await this.transition(tx, attemptId, from, 'PROCESSING', payment.id, { reason: 'fraud review' });
        return r.outcome === 'review' && from === 'REDIRECTED' ? 'PROCESSING' : from;
      },
      { timeout: 15_000 },
    );
  }

  /**
   * Reconciler (worker, every minute): re-checks open attempts with backoff, abandons stale
   * ones, re-checks recently abandoned ones for late success, and expires unpaid orders.
   */
  async reconcileDue(now = new Date()): Promise<{ checked: number; expired: number }> {
    const open = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM payment_attempts
      WHERE (status IN ('REDIRECTED', 'PROCESSING') AND coalesce(redirected_at, created_at) < ${new Date(now.getTime() - 2 * 60_000)}
             AND (last_reconciled_at IS NULL OR last_reconciled_at < ${now}::timestamptz - make_interval(mins => LEAST(60, 1 + reconcile_count * 2))))
         OR (status IN ('ABANDONED', 'CANCELLED') AND token_enc IS NOT NULL AND resolved_at > ${new Date(now.getTime() - 24 * 3600_000)} AND reconcile_count < 30
             AND (last_reconciled_at IS NULL OR last_reconciled_at < ${new Date(now.getTime() - 3600_000)}))
      ORDER BY coalesce(last_reconciled_at, created_at) LIMIT 50`;
    for (const { id } of open) {
      await this.event(this.prisma, (await this.prisma.paymentAttempt.findUniqueOrThrow({ where: { id } })).paymentId, id, 'RECONCILE', {});
      await this.verify(id, 'reconcile', now).catch((err: unknown) => this.logger.error({ err, attemptId: id }, 'Reconcile failed'));
    }
    const expired = await this.orders.expireDue(now);
    return { checked: open.length, expired };
  }

  private async transition(tx: Tx, attemptId: string, from: AttemptStatus, to: AttemptStatus, paymentId: string, payload: Record<string, unknown> = {}) {
    if (from !== to && !TRANSITIONS[from].includes(to)) throw new Error(`Illegal attempt transition ${from} → ${to}`);
    await tx.paymentAttempt.update({ where: { id: attemptId }, data: { status: to } });
    await this.event(tx, paymentId, attemptId, 'STATUS_CHANGE', { from, to, payload });
  }

  async event(tx: Tx | PrismaService, paymentId: string, attemptId: string | null, type: string, e: { from?: string | null; to?: string; payload?: unknown; signatureValid?: boolean | null }) {
    await tx.paymentEvent.create({
      data: { paymentId, attemptId, type, fromStatus: e.from ?? null, toStatus: e.to ?? null, signatureValid: e.signatureValid ?? null, payload: (e.payload ?? undefined) as Prisma.InputJsonValue | undefined },
    });
  }
}
