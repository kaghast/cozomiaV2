import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service.js';

/** Revenue over [from, to] (Europe/Istanbul days): gross by payment date, refunds by refund date. */
@Injectable()
export class RevenueService {
  constructor(private readonly prisma: PrismaService) {}

  async report(from: Date, to: Date) {
    const paid = `o.status IN ('PAID', 'PARTIALLY_REFUNDED', 'REFUNDED')`;
    const [totals] = await this.prisma.$queryRawUnsafe<{ orders: bigint; gross: bigint | null; discount: bigint | null; tax: bigint | null }[]>(
      `SELECT count(*)::bigint AS orders, sum(o.total_minor)::bigint AS gross, sum(o.discount_minor)::bigint AS discount, sum(o.tax_minor)::bigint AS tax
       FROM orders o WHERE ${paid} AND o.paid_at BETWEEN $1 AND $2`,
      from,
      to,
    );
    const [refunds] = await this.prisma.$queryRaw<{ refunded: bigint | null; n: bigint }[]>`
      SELECT sum(r.amount_minor)::bigint AS refunded, count(*)::bigint AS n FROM refund_items r JOIN refunds f ON f.id = r.refund_id
      WHERE r.status = 'SUCCEEDED' AND f.resolved_at BETWEEN ${from} AND ${to}`;
    const daily = await this.prisma.$queryRaw<{ day: string; gross: bigint; orders: bigint }[]>`
      SELECT to_char(date_trunc('day', o.paid_at AT TIME ZONE 'Europe/Istanbul'), 'YYYY-MM-DD') AS day, sum(o.total_minor)::bigint AS gross, count(*)::bigint AS orders
      FROM orders o WHERE o.status IN ('PAID', 'PARTIALLY_REFUNDED', 'REFUNDED') AND o.paid_at BETWEEN ${from} AND ${to} GROUP BY 1 ORDER BY 1`;
    const dailyRefunds = await this.prisma.$queryRaw<{ day: string; refunded: bigint }[]>`
      SELECT to_char(date_trunc('day', f.resolved_at AT TIME ZONE 'Europe/Istanbul'), 'YYYY-MM-DD') AS day, sum(r.amount_minor)::bigint AS refunded
      FROM refund_items r JOIN refunds f ON f.id = r.refund_id WHERE r.status = 'SUCCEEDED' AND f.resolved_at BETWEEN ${from} AND ${to} GROUP BY 1`;
    const products = await this.prisma.$queryRaw<{ product_id: string; name: string; qty: bigint; gross: bigint; refunded: bigint }[]>`
      SELECT oi.product_id, p.name, sum(oi.quantity)::bigint AS qty, sum(oi.total_minor)::bigint AS gross, sum(oi.refunded_minor)::bigint AS refunded
      FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN products p ON p.id = oi.product_id
      WHERE o.status IN ('PAID', 'PARTIALLY_REFUNDED', 'REFUNDED') AND o.paid_at BETWEEN ${from} AND ${to}
      GROUP BY oi.product_id, p.name ORDER BY gross DESC LIMIT 20`;
    const [funnel] = await this.prisma.$queryRaw<{ placed: bigint; paid: bigint; abandoned: bigint }[]>`
      SELECT count(*)::bigint AS placed,
             count(*) FILTER (WHERE o.status IN ('PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'))::bigint AS paid,
             count(*) FILTER (WHERE o.status IN ('EXPIRED', 'AWAITING_PAYMENT') AND EXISTS (
               SELECT 1 FROM payments p JOIN payment_attempts a ON a.payment_id = p.id WHERE p.order_id = o.id AND a.status IN ('ABANDONED', 'FAILED')))::bigint AS abandoned
      FROM orders o WHERE o.status <> 'CANCELLED' AND o.placed_at BETWEEN ${from} AND ${to}`;

    const n = (v: bigint | null | undefined) => Number(v ?? 0);
    const gross = n(totals?.gross);
    const refunded = n(refunds?.refunded);
    const orders = n(totals?.orders);
    const refundByDay = new Map(dailyRefunds.map((d) => [d.day, n(d.refunded)]));
    const days = new Set([...daily.map((d) => d.day), ...refundByDay.keys()]);
    return {
      totals: { orders, grossMinor: gross, discountMinor: n(totals?.discount), taxMinor: n(totals?.tax), refundedMinor: refunded, netMinor: gross - refunded, averageOrderMinor: orders ? Math.round(gross / orders) : 0, refunds: n(refunds?.n) },
      checkout: { placed: n(funnel?.placed), paid: n(funnel?.paid), abandoned: n(funnel?.abandoned) },
      daily: [...days].sort().map((day) => {
        const d = daily.find((x) => x.day === day);
        return { day, grossMinor: n(d?.gross), orders: n(d?.orders), refundedMinor: refundByDay.get(day) ?? 0 };
      }),
      products: products.map((p) => ({ productId: p.product_id, name: p.name, quantity: n(p.qty), grossMinor: n(p.gross), refundedMinor: n(p.refunded) })),
    };
  }
}
