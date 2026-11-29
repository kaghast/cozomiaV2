import { ERROR_CODES } from '@cozomia/shared';
import { type RefundInput as RefundRequest } from '@cozomia/validation';
import { Inject, Injectable } from '@nestjs/common';
import { type Logger } from 'pino';
import { AppException } from '../../../common/http/app-exception.js';
import { LOGGER } from '../../../common/logging/logger.js';
import { PrismaService } from '../../../common/prisma/prisma.service.js';
import { AuditService, OutboxService } from '../../system/index.js';
import { PaymentsService } from './payments.service.js';
import { PAYMENT_PROVIDER, type PaymentProvider, redact } from './provider.js';

/**
 * Full or partial refunds, per order item (iyzico refunds per item transaction).
 * Step 1 (locked tx): validate against what is still refundable — including refunds in flight —
 * and record REQUESTED rows. Step 2: call the provider per item. Step 3 (tx): apply results to
 * item/payment/order totals and revoke enrollments of fully refunded seats.
 */
@Injectable()
export class RefundsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentsService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  async refund(orderId: string, input: RefundRequest, actorId: string, ip: string) {
    const refund = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;
      const order = await tx.order.findUnique({ where: { id: orderId }, include: { items: true, payment: true } });
      if (!order || !order.payment) throw AppException.notFound('Sipariş bulunamadı.');
      if (!['PAID', 'PARTIALLY_REFUNDED'].includes(order.status)) throw AppException.conflict('Yalnızca ödenmiş siparişler iade edilebilir.', ERROR_CODES.REFUND_INVALID);
      const inFlight = await tx.refundItem.groupBy({ by: ['orderItemId'], where: { status: 'REQUESTED', refund: { paymentId: order.payment.id } }, _sum: { amountMinor: true } });
      const seen = new Set<string>();
      for (const r of input.items) {
        const item = order.items.find((i) => i.id === r.orderItemId);
        if (!item) throw AppException.badRequest(ERROR_CODES.REFUND_INVALID, 'Kalem bu siparişe ait değil.');
        if (seen.has(item.id)) throw AppException.badRequest(ERROR_CODES.REFUND_INVALID, 'Bir kalem iade isteğinde birden fazla kez yer alamaz.');
        seen.add(item.id);
        const pending = inFlight.find((f) => f.orderItemId === item.id)?._sum.amountMinor ?? 0;
        const left = item.totalMinor - item.refundedMinor - pending;
        if (r.amount > left) throw AppException.badRequest(ERROR_CODES.REFUND_INVALID, `${item.nameSnapshot}: en fazla ${(left / 100).toFixed(2)} TL iade edilebilir.`);
        if (!item.providerItemTxId) throw AppException.conflict(`${item.nameSnapshot}: ödeme kalem kimliği yok, iade sağlayıcı panelinden yapılmalı.`, ERROR_CODES.REFUND_INVALID);
      }
      const total = input.items.reduce((a, i) => a + i.amount, 0);
      const created = await tx.refund.create({
        data: { paymentId: order.payment.id, amountMinor: total, reason: input.reason, requestedById: actorId, items: { create: input.items.map((i) => ({ orderItemId: i.orderItemId, amountMinor: i.amount })) } },
        include: { items: { include: { orderItem: true } } },
      });
      await this.payments.event(tx, order.payment.id, null, 'REFUND_REQUEST', { payload: { refundId: created.id, amountMinor: total, items: input.items } });
      await this.audit.record({ actorUserId: actorId, action: 'payments.refund.request', entityType: 'order', entityId: orderId, after: { refundId: created.id, ...input } }, tx);
      return { ...created, currency: order.currency };
    });

    const results: { id: string; ok: boolean; providerRefundId?: string; error?: string }[] = [];
    for (const item of refund.items) {
      const r = await this.provider
        .refund({ paymentTransactionId: item.orderItem.providerItemTxId!, amountMinor: item.amountMinor, currency: refund.currency, conversationId: item.id, ip })
        .catch((err: Error) => ({ ok: false, errorMessage: err.message, errorCode: 'EXCEPTION', raw: {} }) as const);
      await this.payments.event(this.prisma, refund.paymentId, null, 'REFUND_RESPONSE', { payload: { refundItemId: item.id, ...(redact(r.raw) as object), ok: r.ok } });
      results.push({ id: item.id, ok: r.ok, providerRefundId: 'providerRefundId' in r ? r.providerRefundId : undefined, error: r.ok ? undefined : (r.errorMessage ?? r.errorCode) });
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;
      let refunded = 0;
      for (const res of results) {
        const item = refund.items.find((i) => i.id === res.id)!;
        await tx.refundItem.update({ where: { id: res.id }, data: { status: res.ok ? 'SUCCEEDED' : 'FAILED', providerRefundId: res.providerRefundId ?? null, failureMessage: res.error?.slice(0, 500) ?? null } });
        if (!res.ok) continue;
        refunded += item.amountMinor;
        const oi = await tx.orderItem.update({ where: { id: item.orderItemId }, data: { refundedMinor: { increment: item.amountMinor } } });
        if (oi.refundedMinor >= oi.totalMinor) {
          const ended = await tx.enrollment.findMany({ where: { orderItemId: oi.id, status: 'ACTIVE' }, select: { id: true } });
          await tx.enrollment.updateMany({ where: { orderItemId: oi.id, status: 'ACTIVE' }, data: { status: 'REFUNDED', endedAt: new Date() } });
          // Gifts that came with the refunded purchase end too (ADR-041).
          if (ended.length)
            await tx.enrollment.updateMany({ where: { giftOfId: { in: ended.map((e) => e.id) }, status: 'ACTIVE' }, data: { status: 'CANCELLED', endedAt: new Date() } });
        }
      }
      const failed = results.filter((r) => !r.ok);
      await tx.refund.update({
        where: { id: refund.id },
        data: { status: failed.length === results.length ? 'FAILED' : 'SUCCEEDED', resolvedAt: new Date(), failureMessage: failed.length ? failed.map((f) => f.error).join('; ').slice(0, 500) : null },
      });
      if (refunded) {
        const payment = await tx.payment.update({ where: { id: refund.paymentId }, data: { refundedMinor: { increment: refunded } } });
        const full = payment.refundedMinor >= payment.capturedMinor;
        await tx.payment.update({ where: { id: payment.id }, data: { status: full ? 'REFUNDED' : 'PARTIALLY_REFUNDED' } });
        await tx.order.update({ where: { id: orderId }, data: { status: full ? 'REFUNDED' : 'PARTIALLY_REFUNDED' } });
        await this.outbox.add(tx, { aggregateType: 'order', aggregateId: orderId, type: 'commerce.order.refunded', payload: { orderId, refundId: refund.id, amountMinor: refunded } });
      }
      await this.audit.record({ actorUserId: actorId, action: 'payments.refund.result', entityType: 'order', entityId: orderId, after: { refundId: refund.id, refunded, failed: failed.length } }, tx);
    });
    await this.outbox.kick();
    if (results.some((r) => !r.ok)) this.logger.warn({ orderId, refundId: refund.id }, 'Refund partly failed');
    return this.prisma.refund.findUniqueOrThrow({ where: { id: refund.id }, include: { items: true } });
  }
}
