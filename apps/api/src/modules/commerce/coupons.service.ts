import { type CouponUpsertInput, normalizeCouponCode } from '@cozomia/validation';
import { Injectable } from '@nestjs/common';
import { type Coupon, Prisma } from '@cozomia/database';
import { AppException } from '../../common/http/app-exception.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { AuditService, pageMeta } from '../system/index.js';

type Tx = Prisma.TransactionClient | PrismaService;

/** Orders that consume a redemption: paid (incl. refunded — the discount was used) or still holding. */
const COUNTED = Prisma.sql`(o.status IN ('PAID', 'PARTIALLY_REFUNDED', 'REFUNDED') OR (o.status = 'AWAITING_PAYMENT' AND o.expires_at > now()))`;

@Injectable()
export class CouponsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(q: { page: number; pageSize: number; q?: string }) {
    const where: Prisma.CouponWhereInput = q.q ? { code: { contains: normalizeCouponCode(q.q) } } : {};
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.coupon.count({ where }),
      this.prisma.coupon.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
    ]);
    const used = await this.redemptions(this.prisma, rows.map((r) => r.id));
    return { data: rows.map((r) => ({ ...r, redemptions: used.get(r.id) ?? 0 })), meta: pageMeta(q, total) };
  }

  async create(input: CouponUpsertInput, actorId: string) {
    if (await this.prisma.coupon.count({ where: { code: input.code } })) throw AppException.conflict('Bu kupon kodu zaten var.');
    const c = await this.prisma.coupon.create({ data: input });
    await this.audit.record({ actorUserId: actorId, action: 'catalog.coupon.create', entityType: 'coupon', entityId: c.id, after: input });
    return c;
  }

  async update(id: string, input: CouponUpsertInput, actorId: string) {
    const before = await this.prisma.coupon.findUnique({ where: { id } });
    if (!before) throw AppException.notFound('Kupon bulunamadı.');
    if (input.code !== before.code && (await this.redemptions(this.prisma, [id])).get(id)) throw AppException.conflict('Kullanılmış bir kuponun kodu değiştirilemez.');
    if (await this.prisma.coupon.count({ where: { code: input.code, id: { not: id } } })) throw AppException.conflict('Bu kupon kodu zaten var.');
    const c = await this.prisma.coupon.update({ where: { id }, data: input });
    await this.audit.record({ actorUserId: actorId, action: 'catalog.coupon.update', entityType: 'coupon', entityId: id, before, after: input });
    return c;
  }

  async redemptions(tx: Tx, couponIds: string[], userId?: string): Promise<Map<string, number>> {
    if (!couponIds.length) return new Map();
    const rows = await tx.$queryRaw<{ coupon_id: string; n: bigint }[]>`
      SELECT o.coupon_id, count(*)::bigint AS n FROM orders o
      WHERE o.coupon_id = ANY(${couponIds}::uuid[]) AND ${COUNTED} ${userId ? Prisma.sql`AND o.user_id = ${userId}::uuid` : Prisma.empty}
      GROUP BY o.coupon_id`;
    return new Map(rows.map((r) => [r.coupon_id, Number(r.n)]));
  }

  /**
   * Usability check for a coupon (code or row). Returns a Turkish reason when unusable.
   * `lock` serializes concurrent checkouts on the same coupon (max redemptions).
   */
  async check(tx: Tx, couponOrCode: Coupon | string, opts: { userId?: string | null; lock?: boolean; excludeOrderId?: string } = {}): Promise<{ coupon: Coupon | null; reason: string | null }> {
    const code = typeof couponOrCode === 'string' ? couponOrCode : couponOrCode.code;
    if (opts.lock) await tx.$queryRaw`SELECT id FROM coupons WHERE code = ${code} FOR UPDATE`;
    const coupon = typeof couponOrCode === 'string' || opts.lock ? await tx.coupon.findUnique({ where: { code } }) : couponOrCode;
    const now = new Date();
    if (!coupon || !coupon.isActive) return { coupon: null, reason: 'Kupon kodu geçersiz.' };
    if (coupon.validFrom && coupon.validFrom > now) return { coupon, reason: 'Kupon henüz geçerli değil.' };
    if (coupon.validTo && coupon.validTo < now) return { coupon, reason: 'Kuponun süresi dolmuş.' };
    if (coupon.maxRedemptions) {
      const used = (await this.redemptions(tx, [coupon.id])).get(coupon.id) ?? 0;
      if (used >= coupon.maxRedemptions) return { coupon, reason: 'Kupon kullanım limitine ulaştı.' };
    }
    if (coupon.perUserLimit && opts.userId) {
      const mine = (await this.redemptions(tx, [coupon.id], opts.userId)).get(coupon.id) ?? 0;
      if (mine >= coupon.perUserLimit) return { coupon, reason: 'Bu kuponu kullanım hakkınız doldu.' };
    }
    return { coupon, reason: null };
  }
}
