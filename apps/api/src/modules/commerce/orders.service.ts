import { ERROR_CODES } from '@cozomia/shared';
import { type CheckoutInput } from '@cozomia/validation';
import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@cozomia/database';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { AppException } from '../../common/http/app-exception.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { dataKey, decryptField, encryptField } from '../../common/security/crypto.js';
import { ContactsService } from '../crm/contacts.service.js';
import { AuditService, OutboxService, pageMeta } from '../system/index.js';
import { CartService } from './cart.service.js';
import { CouponsService } from './coupons.service.js';

type Tx = Prisma.TransactionClient;

export interface BillingSnapshot {
  type: 'INDIVIDUAL' | 'CORPORATE';
  fullName: string;
  email: string;
  phone: string;
  identityNumberEnc: string | null;
  identityNumberMasked: string | null;
  companyName: string | null;
  taxOffice: string | null;
  taxNumber: string | null;
  address: string;
  city: string;
  district: string | null;
  zipCode: string | null;
  country: string;
}

export const LEGAL_VERSIONS_KEY = 'commerce.legalVersions';

const orderInclude = {
  items: { orderBy: { id: 'asc' } },
  payment: { include: { attempts: { orderBy: { attemptNo: 'asc' } }, refunds: { include: { items: true }, orderBy: { createdAt: 'asc' } } } },
} satisfies Prisma.OrderInclude;

@Injectable()
export class OrdersService {
  private readonly key: Buffer;

  constructor(
    private readonly prisma: PrismaService,
    private readonly cart: CartService,
    private readonly coupons: CouponsService,
    private readonly contacts: ContactsService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {
    this.key = dataKey(config);
  }

  async legalVersions(): Promise<{ preInfo: string; distanceSales: string }> {
    const row = await this.prisma.setting.findUnique({ where: { key: LEGAL_VERSIONS_KEY } });
    const v = (row?.value ?? {}) as { preInfo?: string; distanceSales?: string };
    return { preInfo: v.preInfo ?? 'unversioned', distanceSales: v.distanceSales ?? 'unversioned' };
  }

  /**
   * Cart → order. One transaction: cohort rows and the coupon are locked, every line is
   * re-priced and re-validated against the live catalog, seats are held until `expiresAt`.
   * Earlier unpaid orders of the same cart are cancelled (their seats are released).
   */
  async checkout(userId: string, input: CheckoutInput) {
    if (this.config.PAYMENT_PROVIDER === 'disabled')
      throw AppException.conflict('Online ödeme henüz açılmadı. Kayıt için lütfen bizimle iletişime geçin.', ERROR_CODES.PAYMENT_PROVIDER_ERROR);
    const legal = await this.legalVersions();
    if (input.preInfoVersion !== legal.preInfo || input.distanceSalesVersion !== legal.distanceSales)
      throw AppException.conflict('Sözleşme metinleri güncellendi. Lütfen sayfayı yenileyip yeniden onaylayın.', ERROR_CODES.LEGAL_VERSION_MISMATCH);

    const { cartId } = await this.cart.resolve({ userId, token: null }, false);
    if (!cartId) throw AppException.badRequest(ERROR_CODES.CART_EMPTY, 'Sepetiniz boş.');
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { profile: true } });

    const order = await this.prisma.$transaction(
      async (tx) => {
        const cart = await tx.cart.findUniqueOrThrow({ where: { id: cartId }, include: { coupon: true } });
        const items = await this.cart.loadItems(tx, cartId);
        if (!items.length) throw AppException.badRequest(ERROR_CODES.CART_EMPTY, 'Sepetiniz boş.');

        // Release seats held by this cart's earlier unpaid orders before counting capacity.
        await tx.order.updateMany({ where: { cartId, status: 'AWAITING_PAYMENT' }, data: { status: 'CANCELLED', cancelledAt: new Date() } });
        const cohortIds = [...new Set(items.flatMap((i) => (i.cohortId ? [i.cohortId] : [])))].sort();
        if (cohortIds.length) await tx.$queryRaw`SELECT id FROM program_cohorts WHERE id = ANY(${cohortIds}::uuid[]) ORDER BY id FOR UPDATE`;

        const lines = await this.cart.evaluateItems(tx, items, userId);
        const bad = lines.find((l) => l.issue);
        if (bad) throw AppException.conflict(`${bad.name}: ${bad.issue}`, bad.issueCode ?? ERROR_CODES.NOT_PURCHASABLE);

        let coupon = cart.coupon;
        if (coupon) {
          const c = await this.coupons.check(tx, coupon, { userId, lock: true });
          if (c.reason) throw AppException.conflict(`Kupon: ${c.reason}`, ERROR_CODES.COUPON_INVALID);
          coupon = c.coupon;
        }
        const priced = this.cart.price(lines, coupon);
        if (coupon && priced.couponIneligible) throw AppException.conflict('Kupon sepetinizdeki ürünlerde geçerli değil.', ERROR_CODES.COUPON_INVALID);

        const contact = await this.contacts.findOrCreateByEmail(
          { email: user.email, firstName: user.profile?.firstName ?? input.billing.fullName, lastName: user.profile?.lastName ?? '', phone: input.billing.phone, userId, leadSource: 'checkout', type: input.billing.type },
          tx,
        );
        const [seq] = await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('order_number_seq') AS n`;
        const n = seq!.n;
        const number = `CZ-${new Date().getFullYear()}-${String(n).padStart(6, '0')}`;
        const now = new Date();
        const b = input.billing;
        const billing: BillingSnapshot = {
          type: b.type,
          fullName: b.fullName,
          email: b.email,
          phone: b.phone,
          identityNumberEnc: b.type === 'INDIVIDUAL' && b.identityNumber ? encryptField(b.identityNumber, this.key) : null,
          identityNumberMasked: b.type === 'INDIVIDUAL' && b.identityNumber ? `${'•'.repeat(9)}${b.identityNumber.slice(-2)}` : null,
          companyName: b.companyName,
          taxOffice: b.taxOffice,
          taxNumber: b.type === 'CORPORATE' ? (b.taxNumber ?? null) : null,
          address: b.address,
          city: b.city,
          district: b.district,
          zipCode: b.zipCode,
          country: b.country,
        };
        const created = await tx.order.create({
          data: {
            number,
            userId,
            contactId: contact.id,
            cartId,
            subtotalMinor: priced.subtotalMinor,
            discountMinor: priced.discountMinor,
            taxMinor: priced.taxMinor,
            totalMinor: priced.totalMinor,
            couponId: coupon?.id ?? null,
            couponCode: coupon?.code ?? null,
            billing: billing as never,
            consents: { preInfoVersion: legal.preInfo, distanceSalesVersion: legal.distanceSales, acceptedAt: now.toISOString() },
            expiresAt: new Date(now.getTime() + this.config.ORDER_HOLD_MINUTES * 60_000),
            items: {
              create: lines.map((l) => {
                const p = priced.lines.find((x) => x.key === l.itemId)!;
                return {
                  productId: l.productId,
                  priceId: l.priceId,
                  cohortId: l.cohortId,
                  nameSnapshot: [l.name, l.cohortName].filter(Boolean).join(' — ').slice(0, 250),
                  unitPriceMinor: l.unitMinor,
                  quantity: l.quantity,
                  discountMinor: p.discountMinor,
                  totalMinor: p.totalMinor,
                  taxRateBp: l.taxRateBp,
                };
              }),
            },
            payment: { create: { provider: this.config.PAYMENT_PROVIDER === 'iyzico' ? 'IYZICO' : 'FAKE', amountMinor: priced.totalMinor } },
          },
        });
        await this.outbox.add(tx, { aggregateType: 'order', aggregateId: created.id, type: 'commerce.order.placed', payload: { orderId: created.id } });
        // Nothing to charge (100 % coupon): paid immediately.
        if (created.totalMinor === 0) await this.markPaid(tx, created.id, null);
        return created;
      },
      { isolationLevel: 'ReadCommitted', timeout: 15_000 },
    );
    await this.outbox.kick();
    return { id: order.id, number: order.number, totalMinor: order.totalMinor, status: order.totalMinor === 0 ? 'PAID' : order.status };
  }

  /**
   * Marks an order paid and fulfils it: enrollments for program seats, cart converted, CRM +
   * invoice via outbox. Idempotent. A late payment on an expired/cancelled order is honoured;
   * if that overbooks a cohort, or the order was already paid, staff attention is flagged.
   */
  async markPaid(tx: Tx, orderId: string, attemptId: string | null): Promise<{ alreadyPaid: boolean }> {
    await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: { include: { product: true } } } });
    if (order.status === 'PAID' || order.status === 'PARTIALLY_REFUNDED' || order.status === 'REFUNDED') return { alreadyPaid: true };

    const attention: string[] = [];
    if (order.status !== 'AWAITING_PAYMENT') attention.push(`Ödeme, sipariş ${order.status === 'EXPIRED' ? 'süresi dolduktan' : 'iptal edildikten'} sonra geldi.`);

    const cohortIds = [...new Set(order.items.flatMap((i) => (i.cohortId ? [i.cohortId] : [])))].sort();
    if (cohortIds.length) await tx.$queryRaw`SELECT id FROM program_cohorts WHERE id = ANY(${cohortIds}::uuid[]) ORDER BY id FOR UPDATE`;
    for (const item of order.items) {
      const programId = item.product.programId;
      if (!programId) continue;
      if (item.cohortId) {
        const cohort = await tx.programCohort.findUniqueOrThrow({ where: { id: item.cohortId } });
        const live = await tx.enrollment.count({ where: { cohortId: item.cohortId, status: { in: ['ACTIVE', 'COMPLETED'] } } });
        if (cohort.capacity && live + item.quantity > cohort.capacity) attention.push(`${item.nameSnapshot}: kapasite aşıldı (${live + item.quantity}/${cohort.capacity}).`);
      }
      const already = await tx.enrollment.findFirst({ where: { userId: order.userId, programId, cohortId: item.cohortId, status: { in: ['ACTIVE', 'COMPLETED'] } } });
      if (already) {
        attention.push(`${item.nameSnapshot}: kullanıcı zaten kayıtlı (mükerrer satın alma).`);
        continue;
      }
      const enrollment = await tx.enrollment.create({ data: { userId: order.userId, contactId: order.contactId, programId, cohortId: item.cohortId, orderItemId: item.id, source: 'PURCHASE' } });
      // Gift programmes (ADR-041): lifetime access, unless the buyer already has the programme.
      const gifts = await tx.programGift.findMany({ where: { programId, giftProgram: { deletedAt: null } }, select: { giftProgramId: true } });
      for (const g of gifts) {
        const has = await tx.enrollment.findFirst({ where: { userId: order.userId, programId: g.giftProgramId, status: { in: ['ACTIVE', 'COMPLETED'] } }, select: { id: true } });
        if (has) continue;
        await tx.enrollment.create({ data: { userId: order.userId, contactId: order.contactId, programId: g.giftProgramId, source: 'GIFT', giftOfId: enrollment.id, accessExpiresAt: null } });
      }
    }
    await tx.order.update({
      where: { id: orderId },
      data: { status: 'PAID', paidAt: new Date(), invoiceStatus: order.totalMinor > 0 ? 'PENDING' : 'NOT_REQUIRED', ...(attention.length ? { attentionReason: attention.join(' ').slice(0, 300) } : {}) },
    });
    if (order.cartId) await tx.cart.updateMany({ where: { id: order.cartId, status: 'ACTIVE' }, data: { status: 'CONVERTED' } });
    await this.outbox.add(tx, { aggregateType: 'order', aggregateId: orderId, type: 'commerce.order.paid', payload: { orderId, attemptId } });
    return { alreadyPaid: false };
  }

  /** Unpaid orders past their hold with no live payment attempt → EXPIRED (seats released). */
  async expireDue(now = new Date()): Promise<number> {
    return this.prisma.$executeRaw`
      UPDATE orders o SET status = 'EXPIRED', updated_at = now()
      WHERE o.status = 'AWAITING_PAYMENT' AND o.expires_at < ${now}
        AND NOT EXISTS (
          SELECT 1 FROM payments p JOIN payment_attempts a ON a.payment_id = p.id
          WHERE p.order_id = o.id AND a.status IN ('CREATED', 'REDIRECTED', 'PROCESSING'))`;
  }

  /* ───────────── buyer ───────────── */

  async mine(userId: string) {
    const rows = await this.prisma.order.findMany({ where: { userId, status: { not: 'CANCELLED' } }, orderBy: { placedAt: 'desc' }, take: 100, include: { items: true } });
    return rows.map((o) => this.buyerView(o));
  }

  async mineOne(userId: string, id: string) {
    const o = await this.prisma.order.findFirst({ where: { id, userId }, include: { items: true, payment: { include: { attempts: { orderBy: { attemptNo: 'desc' }, take: 1 } } } } });
    if (!o) throw AppException.notFound('Sipariş bulunamadı.');
    const last = o.payment?.attempts[0];
    return {
      ...this.buyerView(o),
      lastAttempt: last ? { status: last.status, failureMessage: last.failureMessage, cardFamily: last.cardFamily, cardLastFour: last.cardLastFour } : null,
      payable: o.status === 'AWAITING_PAYMENT' && o.expiresAt > new Date() && o.totalMinor > 0,
    };
  }

  private buyerView(o: Prisma.OrderGetPayload<{ include: { items: true } }>) {
    const b = o.billing as unknown as BillingSnapshot;
    return {
      id: o.id,
      number: o.number,
      status: o.status,
      placedAt: o.placedAt,
      paidAt: o.paidAt,
      expiresAt: o.expiresAt,
      subtotalMinor: o.subtotalMinor,
      discountMinor: o.discountMinor,
      taxMinor: o.taxMinor,
      totalMinor: o.totalMinor,
      currency: o.currency,
      couponCode: o.couponCode,
      billing: { type: b.type, fullName: b.fullName, companyName: b.companyName, city: b.city },
      items: o.items.map((i) => ({ id: i.id, name: i.nameSnapshot, quantity: i.quantity, unitPriceMinor: i.unitPriceMinor, discountMinor: i.discountMinor, totalMinor: i.totalMinor, refundedMinor: i.refundedMinor })),
    };
  }

  /* ───────────── admin ───────────── */

  async list(q: { page: number; pageSize: number; q?: string; status?: string; from?: Date; to?: Date; attention?: boolean }) {
    const where: Prisma.OrderWhereInput = {
      ...(q.status ? { status: q.status as 'PAID' } : { status: { not: 'CANCELLED' } }),
      ...(q.from || q.to ? { placedAt: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) } } : {}),
      ...(q.attention ? { attentionReason: { not: null } } : {}),
      ...(q.q
        ? { OR: [{ number: { contains: q.q, mode: 'insensitive' } }, { user: { email: { contains: q.q, mode: 'insensitive' } } }, { contact: { OR: [{ firstName: { contains: q.q, mode: 'insensitive' } }, { lastName: { contains: q.q, mode: 'insensitive' } }] } }] }
        : {}),
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.order.count({ where }),
      this.prisma.order.findMany({
        where,
        orderBy: { placedAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: { user: { select: { email: true } }, contact: { select: { id: true, firstName: true, lastName: true } }, _count: { select: { items: true } }, payment: { select: { status: true, provider: true } } },
      }),
    ]);
    return {
      data: rows.map(({ billing: _b, consents: _c, ...o }) => o),
      meta: pageMeta(q, total),
    };
  }

  async detail(id: string, opts: { revealIdentity?: boolean; actorId?: string } = {}) {
    const o = await this.prisma.order.findUnique({
      where: { id },
      include: { ...orderInclude, user: { select: { id: true, email: true } }, contact: { select: { id: true, firstName: true, lastName: true } }, recoveries: { orderBy: { createdAt: 'desc' }, take: 20 } },
    });
    if (!o) throw AppException.notFound('Sipariş bulunamadı.');
    const b = o.billing as unknown as BillingSnapshot;
    let identityNumber: string | null = null;
    if (opts.revealIdentity && b.identityNumberEnc) {
      identityNumber = decryptField(b.identityNumberEnc, this.key);
      await this.audit.record({ actorUserId: opts.actorId, action: 'orders.billing.reveal_identity', entityType: 'order', entityId: id });
    }
    const events = o.payment ? await this.prisma.paymentEvent.findMany({ where: { paymentId: o.payment.id }, orderBy: { createdAt: 'asc' }, take: 500 }) : [];
    const { identityNumberEnc: _enc, ...billing } = b;
    return {
      ...o,
      billing: { ...billing, ...(identityNumber ? { identityNumber } : {}) },
      payment: o.payment ? { ...o.payment, attempts: o.payment.attempts.map(({ tokenEnc: _t, tokenHash: _h, ...a }) => a) } : null,
      events,
    };
  }

  async setInvoice(id: string, input: { status: 'PENDING' | 'ISSUED' | 'FAILED'; invoiceNumber: string | null }, actorId: string) {
    const o = await this.prisma.order.findUnique({ where: { id } });
    if (!o) throw AppException.notFound('Sipariş bulunamadı.');
    if (!['PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(o.status)) throw AppException.conflict('Yalnızca ödenmiş siparişler faturalanır.');
    if (input.status === 'ISSUED' && !input.invoiceNumber) throw AppException.badRequest('VALIDATION_FAILED', 'Fatura numarası gerekli.');
    await this.prisma.order.update({ where: { id }, data: { invoiceStatus: input.status, invoiceNumber: input.invoiceNumber } });
    await this.audit.record({ actorUserId: actorId, action: 'orders.invoice.update', entityType: 'order', entityId: id, before: { status: o.invoiceStatus, number: o.invoiceNumber }, after: input });
  }

  async clearAttention(id: string, actorId: string) {
    const o = await this.prisma.order.update({ where: { id }, data: { attentionReason: null } });
    await this.audit.record({ actorUserId: actorId, action: 'orders.attention.resolve', entityType: 'order', entityId: id, before: { reason: o.attentionReason } });
  }

  /* ───────────── abandoned checkouts ───────────── */

  /** Unpaid orders whose buyer reached (or failed) the payment step — recovery work list. */
  async abandoned(q: { page: number; pageSize: number; q?: string; status?: string }) {
    const filters: Prisma.Sql[] = [
      Prisma.sql`o.status IN ('AWAITING_PAYMENT', 'EXPIRED', 'CANCELLED')`,
      Prisma.sql`EXISTS (SELECT 1 FROM payments p JOIN payment_attempts a ON a.payment_id = p.id WHERE p.order_id = o.id AND a.status IN ('ABANDONED', 'FAILED'))`,
      // A later paid order from the same user for the same cart means the sale was recovered elsewhere.
      Prisma.sql`NOT EXISTS (SELECT 1 FROM orders o2 WHERE o2.cart_id = o.cart_id AND o2.id <> o.id AND o2.status IN ('PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'))`,
    ];
    if (q.q) filters.push(Prisma.sql`(o.number ILIKE ${`%${q.q}%`} OR u.email ILIKE ${`%${q.q}%`})`);
    if (q.status) filters.push(Prisma.sql`coalesce(r.status::text, 'NEW') = ${q.status}`);
    const base = Prisma.sql`
      FROM orders o JOIN users u ON u.id = o.user_id
      LEFT JOIN contacts c ON c.id = o.contact_id
      LEFT JOIN LATERAL (SELECT status, note, created_at FROM checkout_recovery_actions x WHERE x.order_id = o.id ORDER BY created_at DESC LIMIT 1) r ON true
      LEFT JOIN LATERAL (SELECT a.status, a.failure_message, a.created_at FROM payments p JOIN payment_attempts a ON a.payment_id = p.id WHERE p.order_id = o.id ORDER BY a.attempt_no DESC LIMIT 1) la ON true
      WHERE ${Prisma.join(filters, ' AND ')}`;
    const [count] = await this.prisma.$queryRaw<{ total: bigint }[]>`SELECT count(*)::bigint AS total ${base}`;
    const total = count?.total ?? 0n;
    const rows = await this.prisma.$queryRaw<
      { id: string; number: string; placed_at: Date; status: string; total_minor: number; email: string; contact_id: string | null; first_name: string | null; last_name: string | null; recovery_status: string | null; recovery_note: string | null; attempt_status: string | null; failure_message: string | null; attempt_at: Date | null }[]
    >`SELECT o.id, o.number, o.placed_at, o.status::text, o.total_minor, u.email, c.id AS contact_id, c.first_name, c.last_name,
             r.status::text AS recovery_status, r.note AS recovery_note, la.status::text AS attempt_status, la.failure_message, la.created_at AS attempt_at
      ${base} ORDER BY o.placed_at DESC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`;
    return {
      data: rows.map((r) => ({
        id: r.id,
        number: r.number,
        placedAt: r.placed_at,
        status: r.status,
        totalMinor: r.total_minor,
        email: r.email,
        contact: r.contact_id ? { id: r.contact_id, name: `${r.first_name ?? ''} ${r.last_name ?? ''}`.trim() } : null,
        recoveryStatus: r.recovery_status ?? 'NEW',
        recoveryNote: r.recovery_note,
        lastAttempt: r.attempt_status ? { status: r.attempt_status, failureMessage: r.failure_message, at: r.attempt_at } : null,
      })),
      meta: pageMeta(q, Number(total)),
    };
  }

  async addRecovery(orderId: string, input: { status: 'NEW' | 'CONTACTED' | 'RECOVERED' | 'LOST' | 'IGNORED'; note: string | null }, actorId: string) {
    if (!(await this.prisma.order.count({ where: { id: orderId } }))) throw AppException.notFound('Sipariş bulunamadı.');
    return this.prisma.checkoutRecoveryAction.create({ data: { orderId, status: input.status, note: input.note, actorId } });
  }

  decryptIdentity(b: BillingSnapshot): string | null {
    return b.identityNumberEnc ? decryptField(b.identityNumberEnc, this.key) : null;
  }
}
