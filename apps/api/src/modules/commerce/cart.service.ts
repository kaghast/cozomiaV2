import { ERROR_CODES } from '@cozomia/shared';
import { Injectable } from '@nestjs/common';
import { type Coupon, Prisma } from '@cozomia/database';
import { AppException } from '../../common/http/app-exception.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { randomToken, sha256 } from '../../common/security/crypto.js';
import { cohortOpen, loadPricingRules, seatsTaken } from './catalog.service.js';
import { effectivePrice } from './price-rules.js';
import { CouponsService } from './coupons.service.js';
import { type PricedCart, priceCart } from './pricing.js';

type Tx = Prisma.TransactionClient | PrismaService;

const CAPACITY_ISSUE = 'Bu dönemde yer kalmadı.';

const itemInclude = {
  product: { include: { prices: true, program: { select: { id: true, title: true, slug: true, status: true, deletedAt: true, coverMediaId: true } } } },
  cohort: true,
} satisfies Prisma.CartItemInclude;
export type CartItemRow = Prisma.CartItemGetPayload<{ include: typeof itemInclude }>;

export interface EvaluatedLine {
  itemId: string;
  productId: string;
  priceId: string | null;
  cohortId: string | null;
  programId: string | null;
  name: string;
  programSlug: string | null;
  cohortName: string | null;
  startsAt: Date | null;
  unitMinor: number;
  /** Normal price when a tier or special-day discount applies. */
  regularMinor: number | null;
  priceLabel: string | null;
  quantity: number;
  taxRateBp: number;
  /** Why the line cannot be bought now (null = fine). */
  issue: string | null;
  issueCode: 'CAPACITY_FULL' | 'NOT_PURCHASABLE' | null;
}

export interface CartIdentity {
  userId: string | null;
  /** Raw anonymous cart token from the cookie. */
  token: string | null;
}

/**
 * Carts: anonymous (cookie token, stored hashed) or owned by a user. On the first request where
 * both exist the anonymous cart merges into the user's (anonymous → user merge).
 */
@Injectable()
export class CartService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly coupons: CouponsService,
  ) {}

  /** Finds (and merges) the current cart; `create` makes one if missing. Returns a new token to set, if any. */
  async resolve(id: CartIdentity, create: boolean): Promise<{ cartId: string | null; setToken?: string; clearToken?: boolean }> {
    const anon = id.token ? await this.prisma.cart.findUnique({ where: { tokenHash: sha256(id.token) } }) : null;
    const anonActive = anon && anon.status === 'ACTIVE' && !anon.userId ? anon : null;

    if (id.userId) {
      let mine = await this.prisma.cart.findFirst({ where: { userId: id.userId, status: 'ACTIVE' }, orderBy: { updatedAt: 'desc' } });
      if (anonActive) {
        if (!mine) {
          // Adopt the anonymous cart.
          await this.prisma.cart.update({ where: { id: anonActive.id }, data: { userId: id.userId, tokenHash: null } });
          return { cartId: anonActive.id, clearToken: true };
        }
        await this.merge(anonActive.id, mine.id);
        return { cartId: mine.id, clearToken: true };
      }
      if (!mine && create) mine = await this.prisma.cart.create({ data: { userId: id.userId } });
      return { cartId: mine?.id ?? null, clearToken: Boolean(id.token && anon && !anonActive) };
    }

    if (anonActive) return { cartId: anonActive.id };
    if (!create) return { cartId: null };
    const token = randomToken(24);
    const cart = await this.prisma.cart.create({ data: { tokenHash: sha256(token) } });
    return { cartId: cart.id, setToken: token };
  }

  private async merge(fromId: string, toId: string) {
    await this.prisma.$transaction(async (tx) => {
      const [from, to] = await Promise.all([tx.cart.findUniqueOrThrow({ where: { id: fromId }, include: { items: true } }), tx.cart.findUniqueOrThrow({ where: { id: toId }, include: { items: true } })]);
      for (const item of from.items) {
        const dupe = to.items.find((i) => i.productId === item.productId && i.cohortId === item.cohortId);
        if (!dupe) await tx.cartItem.update({ where: { id: item.id }, data: { cartId: toId } });
      }
      if (from.couponId && !to.couponId) await tx.cart.update({ where: { id: toId }, data: { couponId: from.couponId } });
      await tx.cart.update({ where: { id: fromId }, data: { status: 'MERGED', tokenHash: null } });
    });
  }

  async add(cartId: string, input: { productId: string; cohortId?: string | null; quantity: number }, userId: string | null) {
    const product = await this.prisma.product.findFirst({ where: { id: input.productId, deletedAt: null, isActive: true }, include: { prices: true, program: { include: { cohorts: true } } } });
    if (!product || (product.program && (product.program.status !== 'PUBLISHED' || product.program.deletedAt))) throw AppException.badRequest(ERROR_CODES.NOT_PURCHASABLE, 'Bu ürün şu anda satın alınamıyor.');
    const cohorts = product.program?.cohorts ?? [];
    if (cohorts.length && !input.cohortId) throw AppException.badRequest('VALIDATION_FAILED', 'Lütfen bir dönem seçin.');
    if (input.cohortId && !cohorts.some((c) => c.id === input.cohortId)) throw AppException.badRequest('VALIDATION_FAILED', 'Dönem bu programa ait değil.');
    const quantity = product.type === 'PROGRAM_SEAT' ? 1 : input.quantity;

    const issue = (await this.evaluateItems(this.prisma, [{ id: 'new', cartId, productId: product.id, priceId: '', cohortId: input.cohortId ?? null, quantity, createdAt: new Date(), product: { ...product, program: product.program }, cohort: cohorts.find((c) => c.id === input.cohortId) ?? null } as CartItemRow], userId))[0]!;
    if (issue.issue) throw AppException.badRequest(issue.issueCode ?? ERROR_CODES.NOT_PURCHASABLE, issue.issue);

    const existing = await this.prisma.cartItem.findFirst({ where: { cartId, productId: product.id, cohortId: input.cohortId ?? null } });
    if (existing) await this.prisma.cartItem.update({ where: { id: existing.id }, data: { quantity, priceId: issue.priceId! } });
    else await this.prisma.cartItem.create({ data: { cartId, productId: product.id, cohortId: input.cohortId ?? null, priceId: issue.priceId!, quantity } });
    await this.prisma.cart.update({ where: { id: cartId }, data: { updatedAt: new Date() } });
  }

  async setQuantity(cartId: string, itemId: string, quantity: number) {
    const item = await this.prisma.cartItem.findFirst({ where: { id: itemId, cartId }, include: { product: true } });
    if (!item) throw AppException.notFound('Sepet kalemi bulunamadı.');
    await this.prisma.cartItem.update({ where: { id: itemId }, data: { quantity: item.product.type === 'PROGRAM_SEAT' ? 1 : quantity } });
  }

  async remove(cartId: string, itemId: string) {
    await this.prisma.cartItem.deleteMany({ where: { id: itemId, cartId } });
  }

  async applyCoupon(cartId: string, code: string, userId: string | null) {
    const { coupon, reason } = await this.coupons.check(this.prisma, code, { userId });
    if (!coupon || reason) throw AppException.badRequest(ERROR_CODES.COUPON_INVALID, reason ?? 'Kupon kodu geçersiz.');
    const view = await this.view(cartId, userId, coupon);
    if (view.totals.couponIneligible) throw AppException.badRequest(ERROR_CODES.COUPON_INVALID, 'Kupon sepetinizdeki ürünlerde geçerli değil.');
    await this.prisma.cart.update({ where: { id: cartId }, data: { couponId: coupon.id } });
  }

  async removeCoupon(cartId: string) {
    await this.prisma.cart.update({ where: { id: cartId }, data: { couponId: null } });
  }

  /** Cart as the buyer sees it: current prices, per-line issues, coupon state and totals. */
  async view(cartId: string | null, userId: string | null, couponOverride?: Coupon) {
    if (!cartId) return { id: null, items: [], coupon: null, totals: { ...priceCart([]), couponIneligible: false } };
    const cart = await this.prisma.cart.findUniqueOrThrow({ where: { id: cartId }, include: { items: { include: itemInclude, orderBy: { createdAt: 'asc' } }, coupon: true } });
    const lines = await this.evaluateItems(this.prisma, cart.items, userId);
    let coupon = couponOverride ?? cart.coupon;
    let couponReason: string | null = null;
    if (coupon && !couponOverride) {
      const c = await this.coupons.check(this.prisma, coupon, { userId });
      couponReason = c.reason;
      if (c.reason) coupon = null;
    }
    const totals = this.price(lines.filter((l) => !l.issue), coupon);
    return {
      id: cart.id,
      items: lines.map((l) => {
        const p = totals.lines.find((x) => x.key === l.itemId);
        return { ...l, subtotalMinor: p?.subtotalMinor ?? l.unitMinor * l.quantity, discountMinor: p?.discountMinor ?? 0, totalMinor: p?.totalMinor ?? l.unitMinor * l.quantity };
      }),
      coupon: cart.coupon ? { code: cart.coupon.code, type: cart.coupon.type, value: cart.coupon.value, valid: !couponReason && !totals.couponIneligible, reason: couponReason ?? (totals.couponIneligible ? 'Kupon sepetinizdeki ürünlerde geçerli değil.' : null) } : null,
      totals: { subtotalMinor: totals.subtotalMinor, discountMinor: totals.discountMinor, taxMinor: totals.taxMinor, totalMinor: totals.totalMinor, couponIneligible: totals.couponIneligible },
    };
  }

  price(lines: EvaluatedLine[], coupon: Coupon | null): PricedCart {
    return priceCart(
      lines.map((l) => ({ key: l.itemId, productId: l.productId, unitMinor: l.unitMinor, quantity: l.quantity, taxRateBp: l.taxRateBp })),
      coupon ? { type: coupon.type, value: coupon.value, productIds: coupon.productIds } : null,
    );
  }

  async loadItems(tx: Tx, cartId: string) {
    return tx.cartItem.findMany({ where: { cartId }, include: itemInclude, orderBy: { createdAt: 'asc' } });
  }

  /** Re-checks every line against the live catalog (price, cohort window, capacity, existing enrollment). */
  async evaluateItems(tx: Tx, items: CartItemRow[], userId: string | null, excludeOrderId?: string): Promise<EvaluatedLine[]> {
    const now = new Date();
    const taken = await seatsTaken(tx, items.flatMap((i) => (i.cohortId ? [i.cohortId] : [])), now, excludeOrderId);
    const rules = items.length ? await loadPricingRules(tx, now) : [];
    const enrolled = userId
      ? await tx.enrollment.findMany({ where: { userId, status: { in: ['ACTIVE', 'COMPLETED'] }, programId: { in: items.flatMap((i) => (i.product.programId ? [i.product.programId] : [])) } }, select: { programId: true, cohortId: true } })
      : [];
    return items.map((i) => {
      const p = i.product;
      const program = p.program;
      // Early-bird tier or normal price with the live special-day discount (ADR-047).
      const effective = effectivePrice(p.prices, i.cohortId, rules, program?.id ?? null, now);
      const price = effective?.row ?? null;
      let issue: string | null = null;
      if (!p.isActive || p.deletedAt || (program && (program.status !== 'PUBLISHED' || program.deletedAt))) issue = 'Bu ürün artık satışta değil.';
      else if (!price) issue = 'Bu ürün için geçerli bir fiyat yok.';
      else if (i.cohort && !cohortOpen(i.cohort, now)) issue = 'Bu dönemin kayıtları kapalı.';
      else if (i.cohort?.capacity && (taken.get(i.cohort.id) ?? 0) + i.quantity > i.cohort.capacity) issue = CAPACITY_ISSUE;
      else if (program && enrolled.some((e) => e.programId === program.id && (e.cohortId === i.cohortId || !i.cohortId))) issue = 'Bu programa zaten kayıtlısınız.';
      return {
        itemId: i.id,
        productId: p.id,
        priceId: price?.id ?? null,
        cohortId: i.cohortId,
        programId: program?.id ?? null,
        name: program?.title ?? p.name,
        programSlug: program?.slug ?? null,
        cohortName: i.cohort?.name ?? null,
        startsAt: i.cohort?.startsAt ?? null,
        unitMinor: effective?.amountMinor ?? 0,
        regularMinor: effective?.regularMinor ?? null,
        priceLabel: effective?.label ?? null,
        quantity: i.quantity,
        taxRateBp: p.taxRateBp,
        issue,
        issueCode: issue ? (issue === CAPACITY_ISSUE ? 'CAPACITY_FULL' : 'NOT_PURCHASABLE') : null,
      };
    });
  }
}
