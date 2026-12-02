import { type CohortUpsertInput, planPriceRows, type PricePlanInput, type PriceUpsertInput, type ProgramUpsertInput } from '@cozomia/validation';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@cozomia/database';
import { AppException } from '../../common/http/app-exception.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { type MediaDto, MediaService } from '../cms/media.service.js';
import { PagesService } from '../cms/pages.service.js';
import { RevalidateService } from '../cms/revalidate.service.js';
import { AuditService, pageMeta } from '../system/index.js';
import { activeRule, effectivePrice, type RuleRow } from './price-rules.js';

type Tx = Prisma.TransactionClient | PrismaService;

/** Seats in use: live enrollments + seats held by unpaid, unexpired orders. */
export async function seatsTaken(tx: Tx, cohortIds: string[], now = new Date(), excludeOrderId?: string): Promise<Map<string, number>> {
  if (!cohortIds.length) return new Map();
  const rows = await tx.$queryRaw<{ cohort_id: string; n: bigint }[]>`
    SELECT cohort_id, sum(n)::bigint AS n FROM (
      SELECT e.cohort_id, count(*) AS n FROM enrollments e
      WHERE e.cohort_id = ANY(${cohortIds}::uuid[]) AND e.status IN ('ACTIVE', 'COMPLETED') GROUP BY e.cohort_id
      UNION ALL
      SELECT oi.cohort_id, sum(oi.quantity) AS n FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE oi.cohort_id = ANY(${cohortIds}::uuid[]) AND o.status = 'AWAITING_PAYMENT' AND o.expires_at > ${now}
        ${excludeOrderId ? Prisma.sql`AND o.id <> ${excludeOrderId}::uuid` : Prisma.empty}
      GROUP BY oi.cohort_id
    ) t GROUP BY cohort_id`;
  return new Map(rows.map((r) => [r.cohort_id, Number(r.n)]));
}

export function cohortOpen(c: { status: string; enrollmentOpensAt: Date | null; enrollmentClosesAt: Date | null }, now = new Date()) {
  return c.status === 'OPEN' && (!c.enrollmentOpensAt || c.enrollmentOpensAt <= now) && (!c.enrollmentClosesAt || c.enrollmentClosesAt >= now);
}

export { currentPrice } from './price-rules.js';

/** Special-day rules that are on or still ahead (ADR-047); effectivePrice picks the live one. */
export function loadPricingRules(tx: Tx, now = new Date()) {
  return tx.pricingRule.findMany({ where: { isActive: true, endsAt: { gt: now } } });
}

function priceDto(e: ReturnType<typeof effectivePrice>) {
  const { row, amountMinor, regularMinor, label, validTo } = e!;
  return { id: row.id, amountMinor, currency: row.currency, label, validTo, regularMinor, earlyBird: row.earlyDays !== null, specialDay: e!.ruleId !== null, ruleId: e!.ruleId };
}

const programInclude = {
  product: { include: { prices: { orderBy: { createdAt: 'asc' } } } },
  gifts: { orderBy: { createdAt: 'asc' }, include: { giftProgram: { select: { id: true, title: true, slug: true, status: true, deletedAt: true } } } },
  cohorts: { orderBy: [{ startsAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }] },
} satisfies Prisma.ProgramInclude;

@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly media: MediaService,
    private readonly revalidate: RevalidateService,
    private readonly pages: PagesService,
  ) {}

  private covers(rows: { coverMediaId: string | null }[]) {
    return this.media.resolveMany(rows.flatMap((r) => (r.coverMediaId ? [r.coverMediaId] : [])));
  }

  /* ───────────── admin ───────────── */

  async list(q: { page: number; pageSize: number; q?: string; status?: string; kind?: string }) {
    const where: Prisma.ProgramWhereInput = {
      deletedAt: null,
      ...(q.status ? { status: q.status as 'DRAFT' } : {}),
      ...(q.kind ? { kind: q.kind as 'PROGRAM' } : {}),
      ...(q.q ? { OR: [{ title: { contains: q.q, mode: 'insensitive' } }, { product: { sku: { contains: q.q, mode: 'insensitive' } } }] } : {}),
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.program.count({ where }),
      this.prisma.program.findMany({ where, orderBy: { updatedAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize, include: programInclude }),
    ]);
    const taken = await seatsTaken(this.prisma, rows.flatMap((r) => r.cohorts.map((c) => c.id)));
    const covers = await this.covers(rows);
    return { data: rows.map((r) => this.adminView(r, taken, covers)), meta: pageMeta(q, total) };
  }

  async get(id: string) {
    const p = await this.prisma.program.findFirst({ where: { id, deletedAt: null }, include: programInclude });
    if (!p) throw AppException.notFound('Program bulunamadı.');
    return this.adminView(p, await seatsTaken(this.prisma, p.cohorts.map((c) => c.id)), await this.covers([p]));
  }

  async create(input: ProgramUpsertInput, actorId: string) {
    const program = await this.prisma.$transaction(async (tx) => {
      await this.assertUnique(tx, input);
      const p = await tx.program.create({ data: { ...this.programData(input), publishedAt: input.status === 'PUBLISHED' ? new Date() : null } });
      await tx.product.create({ data: { type: 'PROGRAM_SEAT', sku: input.sku, name: input.title, programId: p.id, isActive: input.isPurchasable, taxRateBp: input.taxRateBp } });
      await this.setGifts(tx, p.id, input.giftProgramIds);
      await this.audit.record({ actorUserId: actorId, action: 'catalog.program.create', entityType: 'program', entityId: p.id, after: input }, tx);
      return p;
    });
    await this.revalidate.trigger('catalog');
    return this.get(program.id);
  }

  async update(id: string, input: ProgramUpsertInput, actorId: string) {
    const before = await this.get(id);
    await this.prisma.$transaction(async (tx) => {
      await this.assertUnique(tx, input, id);
      await tx.program.update({
        where: { id },
        data: { ...this.programData(input), ...(input.status === 'PUBLISHED' && before.status !== 'PUBLISHED' ? { publishedAt: new Date() } : {}) },
      });
      await tx.product.upsert({
        where: { programId: id },
        create: { type: 'PROGRAM_SEAT', sku: input.sku, name: input.title, programId: id, isActive: input.isPurchasable, taxRateBp: input.taxRateBp },
        update: { sku: input.sku, name: input.title, isActive: input.isPurchasable, taxRateBp: input.taxRateBp },
      });
      await this.setGifts(tx, id, input.giftProgramIds);
      await this.audit.record({ actorUserId: actorId, action: 'catalog.program.update', entityType: 'program', entityId: id, before, after: input }, tx);
    });
    await this.revalidate.trigger('catalog');
    return this.get(id);
  }

  async remove(id: string, actorId: string) {
    const p = await this.get(id);
    const sold = await this.prisma.orderItem.count({ where: { product: { programId: id } } });
    // Sold programs are archived (orders keep their snapshots); unsold drafts are soft-deleted.
    await this.prisma.$transaction(async (tx) => {
      if (sold) await tx.program.update({ where: { id }, data: { status: 'ARCHIVED' } });
      else await tx.program.update({ where: { id }, data: { deletedAt: new Date(), slug: `${p.slug}-silindi-${Date.now()}` } });
      await tx.product.updateMany({ where: { programId: id }, data: { isActive: false, ...(sold ? {} : { deletedAt: new Date(), sku: `${p.product?.sku ?? 'X'}-DEL-${Date.now()}` }) } });
      await this.audit.record({ actorUserId: actorId, action: sold ? 'catalog.program.archive' : 'catalog.program.delete', entityType: 'program', entityId: id, before: p }, tx);
    });
    await this.revalidate.trigger('catalog');
    return { archived: Boolean(sold) };
  }

  async addCohort(programId: string, input: CohortUpsertInput, actorId: string) {
    await this.get(programId);
    const c = await this.prisma.programCohort.create({ data: { ...input, programId } });
    await this.audit.record({ actorUserId: actorId, action: 'catalog.cohort.create', entityType: 'cohort', entityId: c.id, after: input });
    await this.revalidate.trigger('catalog');
    return c;
  }

  async updateCohort(id: string, input: CohortUpsertInput, actorId: string) {
    const before = await this.prisma.programCohort.findUnique({ where: { id } });
    if (!before) throw AppException.notFound('Dönem bulunamadı.');
    if (input.capacity) {
      const taken = (await seatsTaken(this.prisma, [id])).get(id) ?? 0;
      if (input.capacity < taken) throw AppException.conflict(`Kapasite dolu koltuk sayısının (${taken}) altına indirilemez.`);
    }
    const c = await this.prisma.programCohort.update({ where: { id }, data: input });
    await this.audit.record({ actorUserId: actorId, action: 'catalog.cohort.update', entityType: 'cohort', entityId: id, before, after: input });
    await this.revalidate.trigger('catalog');
    return c;
  }

  async removeCohort(id: string, actorId: string) {
    const used = (await this.prisma.orderItem.count({ where: { cohortId: id } })) + (await this.prisma.enrollment.count({ where: { cohortId: id } }));
    if (used) throw AppException.conflict('Bu dönemde sipariş veya kayıt var; silmek yerine kapatın ya da iptal edin.');
    await this.prisma.programCohort.delete({ where: { id } });
    await this.audit.record({ actorUserId: actorId, action: 'catalog.cohort.delete', entityType: 'cohort', entityId: id });
    await this.revalidate.trigger('catalog');
  }

  async addPrice(programId: string, input: PriceUpsertInput, actorId: string) {
    const p = await this.get(programId);
    if (!p.product) throw AppException.conflict('Programın ürün kaydı yok.');
    if (input.cohortId && !p.cohorts.some((c) => c.id === input.cohortId)) throw AppException.badRequest('VALIDATION_FAILED', 'Dönem bu programa ait değil.');
    const { amount, ...rest } = input;
    const price = await this.prisma.price.create({ data: { ...rest, amountMinor: amount, productId: p.product.id } });
    await this.audit.record({ actorUserId: actorId, action: 'catalog.price.create', entityType: 'price', entityId: price.id, after: input });
    await this.revalidate.trigger('catalog');
    return price;
  }

  /**
   * Price plan (ADR-047): replaces the active prices of one scope (programme-wide or a cohort) with
   * the normal price and its early-bird tiers. Old rows are deactivated, never changed (orders
   * reference them).
   */
  async setPricePlan(programId: string, input: PricePlanInput, actorId: string) {
    const p = await this.get(programId);
    if (!p.product) throw AppException.conflict('Programın ürün kaydı yok.');
    const productId = p.product.id;
    const cohortId = input.cohortId ?? null;
    if (cohortId && !p.cohorts.some((c) => c.id === cohortId)) throw AppException.badRequest('VALIDATION_FAILED', 'Dönem bu programa ait değil.');
    const rows = planPriceRows({ amount: input.amount, regularFrom: input.regularFrom, tiers: input.tiers });
    await this.prisma.$transaction(async (tx) => {
      await tx.price.updateMany({ where: { productId, cohortId, isActive: true }, data: { isActive: false } });
      await tx.price.createMany({ data: rows.map((row) => ({ ...row, productId, cohortId })) });
      await this.audit.record({ actorUserId: actorId, action: 'catalog.price.plan', entityType: 'program', entityId: programId, after: input }, tx);
    });
    await this.revalidate.trigger('catalog');
    return this.get(programId);
  }

  /** Prices are immutable once created (orders reference them); only activity and validity change. */
  async updatePrice(id: string, input: { isActive: boolean; validTo?: Date | null }, actorId: string) {
    const before = await this.prisma.price.findUnique({ where: { id } });
    if (!before) throw AppException.notFound('Fiyat bulunamadı.');
    const p = await this.prisma.price.update({ where: { id }, data: { isActive: input.isActive, ...(input.validTo !== undefined ? { validTo: input.validTo } : {}) } });
    await this.audit.record({ actorUserId: actorId, action: 'catalog.price.update', entityType: 'price', entityId: id, before, after: input });
    await this.revalidate.trigger('catalog');
    return p;
  }

  /**
   * Deletes a price for good. Only prices that were never sold: an order line keeps the price it
   * was bought at (refunds and invoices rely on it), so a sold price can only be deactivated.
   * Cart lines holding the price are removed with it.
   */
  async removePrice(id: string, actorId: string) {
    const before = await this.prisma.price.findUnique({ where: { id } });
    if (!before) throw AppException.notFound('Fiyat bulunamadı.');
    if (await this.prisma.orderItem.count({ where: { priceId: id } }))
      throw AppException.conflict('Bu fiyatla satış yapılmış; sipariş kayıtları için saklanıyor. Silmek yerine pasifleştirin.');
    await this.prisma.price.delete({ where: { id } });
    await this.audit.record({ actorUserId: actorId, action: 'catalog.price.delete', entityType: 'price', entityId: id, before });
    await this.revalidate.trigger('catalog');
  }

  /** Deletes the programme's inactive prices that were never sold; returns how many were deleted and kept. */
  async purgeInactivePrices(programId: string, actorId: string) {
    const p = await this.get(programId);
    if (!p.product) return { deleted: 0, kept: 0 };
    const inactive = await this.prisma.price.findMany({ where: { productId: p.product.id, isActive: false }, select: { id: true, _count: { select: { orderItems: true } } } });
    const ids = inactive.filter((x) => x._count.orderItems === 0).map((x) => x.id);
    if (ids.length) {
      await this.prisma.price.deleteMany({ where: { id: { in: ids } } });
      await this.audit.record({ actorUserId: actorId, action: 'catalog.price.purge', entityType: 'program', entityId: programId, after: { deleted: ids } });
      await this.revalidate.trigger('catalog');
    }
    return { deleted: ids.length, kept: inactive.length - ids.length };
  }

  /* ───────────── public ───────────── */

  /**
   * Live special-day discounts for the site (ADR-055): the promotion strip under the header and the
   * campaign sections on the home and programme pages. A rule is listed with the programmes it
   * actually discounts right now (where several rules are live, the highest percentage wins per
   * programme, so a weaker rule may end up with none and is left out).
   */
  async publicPromotions() {
    const now = new Date();
    const live = (await loadPricingRules(this.prisma, now)).filter((r) => r.startsAt <= now);
    if (!live.length) return [];
    const cards = await this.publicList({});
    const prices = (c: (typeof cards)[number]) => [c.price, ...c.cohorts.map((x) => (x.purchasable ? x.price : null))].filter((x): x is NonNullable<typeof x> => Boolean(x));
    return live
      .sort((a, b) => b.percent - a.percent || a.endsAt.getTime() - b.endsAt.getTime())
      .map((r) => ({
        id: r.id,
        name: r.name,
        percent: r.percent,
        startsAt: r.startsAt,
        endsAt: r.endsAt,
        allPrograms: r.programIds.length === 0,
        // Programmes the rule is the strongest live discount for. Where an early-bird tier is still
        // cheaper than the special-day price, the card shows that (lower) price instead (ADR-056).
        programs: cards.flatMap((c) => {
          if (activeRule(live, c.id, now)?.id !== r.id) return [];
          const hit = prices(c).sort((a, b) => a.amountMinor - b.amountMinor)[0];
          return hit ? [{ id: c.id, title: c.title, slug: c.slug, kind: c.kind, summary: c.summary, cover: c.cover, amountMinor: hit.amountMinor, regularMinor: hit.regularMinor, earlyBird: hit.ruleId === null && hit.earlyBird }] : [];
        }),
      }))
      .filter((r) => r.programs.length);
  }

  async publicList(q: { kind?: string }) {
    const rows = await this.prisma.program.findMany({
      where: { status: 'PUBLISHED', deletedAt: null, ...(q.kind ? { kind: q.kind as 'PROGRAM' } : {}) },
      orderBy: [{ publishedAt: 'desc' }],
      include: programInclude,
      take: 200,
    });
    const taken = await seatsTaken(this.prisma, rows.flatMap((r) => r.cohorts.map((c) => c.id)));
    const covers = await this.covers(rows);
    const rules = await loadPricingRules(this.prisma);
    return rows.map((r) => {
      const v = this.publicView(r, taken, covers, rules);
      const { description: _d, ...card } = v;
      return card;
    });
  }

  async publicBySlug(slug: string) {
    const p = await this.prisma.program.findFirst({ where: { slug, status: 'PUBLISHED', deletedAt: null }, include: programInclude });
    if (!p) return null;
    // Public outline only: titles and durations of published lessons, never lesson content.
    const modules = await this.prisma.courseModule.findMany({
      where: { programId: p.id },
      orderBy: { position: 'asc' },
      include: { lessons: { where: { status: 'PUBLISHED' }, orderBy: { position: 'asc' }, select: { title: true, type: true, durationMinutes: true, access: true } } },
    });
    const curriculum = modules
      .filter((m) => m.lessons.length)
      .map((m) => ({
        title: m.title,
        summary: m.summary,
        lessons: m.lessons.map((l) => ({ title: l.title, type: l.type, durationMinutes: l.durationMinutes, isPreview: l.access === 'PREVIEW' })),
      }));
    // Landing page (ADR-040): the linked CMS page's published blocks replace the built-in layout.
    const landing = p.landingPageId ? await this.pages.publicByPageId(p.landingPageId) : null;
    // Programmes that give this one for free (ADR-041/047), for the gift showcase.
    const givers = await this.prisma.program.findMany({
      where: { status: 'PUBLISHED', deletedAt: null, gifts: { some: { giftProgramId: p.id } } },
      orderBy: { publishedAt: 'asc' },
      include: programInclude,
      take: 4,
    });
    const all = [p, ...givers];
    const [taken, covers, rules] = await Promise.all([seatsTaken(this.prisma, all.flatMap((x) => x.cohorts.map((c) => c.id))), this.covers(all), loadPricingRules(this.prisma)]);
    const giftedBy = givers.map((g) => {
      const { description: _d, gifts: _g, ...card } = this.publicView(g, taken, covers, rules);
      return card;
    });
    return {
      ...this.publicView(p, taken, covers, rules),
      giftedBy,
      curriculum,
      landing: landing ? { blocks: landing.blocks, media: landing.media, updatedAt: landing.updatedAt } : null,
    };
  }

  /* ───────────── helpers ───────────── */

  private programData(input: ProgramUpsertInput) {
    const { sku: _s, isPurchasable: _i, taxRateBp: _t, giftProgramIds: _g, ...data } = input;
    return data;
  }

  /** Replaces the gift programmes of a programme (ADR-041). A programme cannot gift itself. */
  private async setGifts(tx: Prisma.TransactionClient, programId: string, giftIds: string[]) {
    const ids = [...new Set(giftIds)];
    if (ids.includes(programId)) throw AppException.conflict('Bir program kendisini hediye edemez.');
    if (ids.length && (await tx.program.count({ where: { id: { in: ids }, deletedAt: null } })) !== ids.length)
      throw AppException.badRequest('VALIDATION_FAILED', 'Hediye programlarından biri bulunamadı.');
    await tx.programGift.deleteMany({ where: { programId } });
    if (ids.length) await tx.programGift.createMany({ data: ids.map((giftProgramId) => ({ programId, giftProgramId })) });
  }

  private async assertUnique(tx: Prisma.TransactionClient, input: ProgramUpsertInput, id?: string) {
    if (input.landingPageId) {
      const page = await tx.page.findFirst({ where: { id: input.landingPageId, deletedAt: null }, select: { isHome: true, landingOf: { select: { id: true } } } });
      if (!page) throw AppException.badRequest('VALIDATION_FAILED', 'Landing sayfası bulunamadı.');
      if (page.isHome) throw AppException.conflict('Ana sayfa bir programın landing sayfası olamaz.');
      if (page.landingOf && page.landingOf.id !== id) throw AppException.conflict('Bu sayfa başka bir programın landing sayfası.');
    }
    if (await tx.program.count({ where: { slug: input.slug, ...(id ? { id: { not: id } } : {}) } })) throw AppException.conflict('Bu kısa ad başka bir programda kullanılıyor.');
    if (await tx.product.count({ where: { sku: input.sku, ...(id ? { NOT: { programId: id } } : {}) } })) throw AppException.conflict('Bu SKU başka bir üründe kullanılıyor.');
  }

  private adminView(p: Prisma.ProgramGetPayload<{ include: typeof programInclude }>, taken: Map<string, number>, covers: Record<string, MediaDto>) {
    const { gifts, ...rest } = p;
    return {
      ...rest,
      giftProgramIds: gifts.map((g) => g.giftProgramId),
      cover: p.coverMediaId ? (covers[p.coverMediaId] ?? null) : null,
      cohorts: p.cohorts.map((c) => ({ ...c, seatsTaken: taken.get(c.id) ?? 0 })),
    };
  }

  private publicView(p: Prisma.ProgramGetPayload<{ include: typeof programInclude }>, taken: Map<string, number>, covers: Record<string, MediaDto>, rules: RuleRow[]) {
    const now = new Date();
    const prices = p.product?.isActive && !p.product.deletedAt ? p.product.prices : [];
    const cohorts = p.cohorts
      .filter((c) => c.status !== 'CANCELLED' && (!c.endsAt || c.endsAt > now))
      .map((c) => {
        const price = effectivePrice(prices, c.id, rules, p.id, now);
        const seatsLeft = c.capacity === null ? null : Math.max(0, c.capacity - (taken.get(c.id) ?? 0));
        return {
          id: c.id,
          name: c.name,
          startsAt: c.startsAt,
          endsAt: c.endsAt,
          enrollmentClosesAt: c.enrollmentClosesAt,
          seatsLeft,
          price: price ? priceDto(price) : null,
          purchasable: Boolean(price) && cohortOpen(c, now) && seatsLeft !== 0,
        };
      });
    const noCohortPrice = p.cohorts.length ? null : effectivePrice(prices, null, rules, p.id, now);
    const fromMinor = Math.min(...[...cohorts.filter((c) => c.price).map((c) => c.price!.amountMinor), ...(noCohortPrice ? [noCohortPrice.amountMinor] : [])]);
    return {
      id: p.id,
      kind: p.kind,
      delivery: p.delivery,
      title: p.title,
      slug: p.slug,
      summary: p.summary,
      description: p.description,
      durationMinutes: p.durationMinutes,
      level: p.level,
      seoTitle: p.seoTitle,
      seoDescription: p.seoDescription,
      cover: p.coverMediaId ? (covers[p.coverMediaId] ?? null) : null,
      productId: p.product && p.product.isActive && !p.product.deletedAt ? p.product.id : null,
      cohorts,
      price: noCohortPrice ? priceDto(noCohortPrice) : null,
      fromMinor: Number.isFinite(fromMinor) ? fromMinor : null,
      purchasable: p.cohorts.length ? cohorts.some((c) => c.purchasable) : Boolean(noCohortPrice && p.product?.isActive),
      /** Published programmes given with this one (lifetime access). */
      gifts: p.gifts.filter((g) => g.giftProgram.status === 'PUBLISHED' && !g.giftProgram.deletedAt).map((g) => ({ title: g.giftProgram.title, slug: g.giftProgram.slug })),
    };
  }
}
