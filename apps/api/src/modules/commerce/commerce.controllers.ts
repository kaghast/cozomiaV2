import { ERROR_CODES } from '@cozomia/shared';
import {
  abandonedQuerySchema,
  cartAddSchema,
  cartCouponSchema,
  cartUpdateSchema,
  checkoutSchema,
  cohortUpsertSchema,
  couponUpsertSchema,
  invoiceUpdateSchema,
  orderListQuerySchema,
  pageQuerySchema,
  pricePlanSchema,
  priceUpsertSchema,
  pricingRuleUpsertSchema,
  programListQuerySchema,
  programUpsertSchema,
  recoveryActionSchema,
  refundSchema,
  revenueQuerySchema,
  uuidSchema,
} from '@cozomia/validation';
import { Body, Controller, Delete, Get, Headers, HttpCode, HttpStatus, Inject, Param, Patch, Post, Put, Query, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { type Request, type Response } from 'express';
import { z } from 'zod';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { AppException } from '../../common/http/app-exception.js';
import { ApiZodBody, ApiZodQuery, zodPipe } from '../../common/http/zod.js';
import { clientIp } from '../../common/throttle/throttler.guard.js';
import { type AuthedRequest, CurrentUser, type AuthUser, Public, RequirePermissions, SkipCsrf } from '../identity/index.js';
import { CartService } from './cart.service.js';
import { CatalogService } from './catalog.service.js';
import { CouponsService } from './coupons.service.js';
import { OrdersService } from './orders.service.js';
import { PricingRulesService } from './pricing-rules.service.js';
import { FakePaymentProvider } from './payments/fake.provider.js';
import { PaymentsService } from './payments/payments.service.js';
import { PAYMENT_PROVIDER, type PaymentProvider } from './payments/provider.js';
import { RefundsService } from './payments/refunds.service.js';
import { RevenueService } from './revenue.service.js';

export const CART_COOKIE = 'cz_cart';
const idParam = zodPipe(uuidSchema);
const slugParam = z.string().regex(/^[a-z0-9-]{1,200}$/);
const kindQuery = z.object({ kind: z.enum(['PROGRAM', 'WORKSHOP', 'SHORT_COURSE', 'LIFELONG', 'CORPORATE', 'INDIVIDUAL']).optional() });
const priceUpdateSchema = z.object({ isActive: z.boolean(), validTo: z.union([z.coerce.date(), z.null()]).optional() });

function checkRange(from: Date, to: Date) {
  if (to < from) throw AppException.badRequest('VALIDATION_FAILED', 'Bitiş tarihi başlangıçtan önce olamaz.');
  if (to.getTime() - from.getTime() > 400 * 86400_000) throw AppException.badRequest('VALIDATION_FAILED', 'En fazla 400 günlük aralık seçilebilir.');
}

/* ───────────── public catalog ───────────── */

@ApiTags('public: catalog')
@Public()
@Controller('public/programs')
export class PublicCatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  @ApiZodQuery(kindQuery)
  async list(@Query(zodPipe(kindQuery)) q: z.output<typeof kindQuery>) {
    return { data: await this.catalog.publicList(q) };
  }

  @Get(':slug')
  async one(@Param('slug') slug: string) {
    if (!slugParam.safeParse(slug).success) throw AppException.notFound('Program bulunamadı.');
    const p = await this.catalog.publicBySlug(slug);
    if (!p) throw AppException.notFound('Program bulunamadı.');
    return { data: p };
  }
}

@ApiTags('public: catalog')
@Public()
@Controller('public/promotions')
export class PublicPromotionsController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  @ApiOperation({ summary: 'Live special-day discounts with the programmes they apply to (ADR-055).' })
  async list() {
    return { data: await this.catalog.publicPromotions() };
  }
}

/* ───────────── cart (anonymous or signed in) ───────────── */

@ApiTags('cart')
@Public()
@Controller('cart')
export class CartController {
  constructor(
    private readonly cart: CartService,
    private readonly orders: OrdersService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private async current(req: AuthedRequest, res: Response, create: boolean) {
    const token = (req.cookies as Record<string, string | undefined>)[CART_COOKIE] ?? null;
    const r = await this.cart.resolve({ userId: req.user?.id ?? null, token }, create);
    const base = { httpOnly: true, sameSite: 'lax' as const, secure: this.config.cookieSecure, path: '/', ...(this.config.COOKIE_DOMAIN ? { domain: this.config.COOKIE_DOMAIN } : {}) };
    if (r.setToken) res.cookie(CART_COOKIE, r.setToken, { ...base, maxAge: 30 * 86400_000 });
    if (r.clearToken) res.clearCookie(CART_COOKIE, base);
    return r.cartId;
  }

  private async respond(req: AuthedRequest, cartId: string | null) {
    return { data: { ...(await this.cart.view(cartId, req.user?.id ?? null)), legal: await this.orders.legalVersions() } };
  }

  @Get()
  async get(@Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    return this.respond(req, await this.current(req, res, false));
  }

  @Post('items')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiZodBody(cartAddSchema)
  async add(@Body(zodPipe(cartAddSchema)) body: z.output<typeof cartAddSchema>, @Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    const cartId = (await this.current(req, res, true))!;
    await this.cart.add(cartId, body, req.user?.id ?? null);
    return this.respond(req, cartId);
  }

  @Patch('items/:id')
  @ApiZodBody(cartUpdateSchema)
  async update(@Param('id', idParam) id: string, @Body(zodPipe(cartUpdateSchema)) body: z.output<typeof cartUpdateSchema>, @Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    const cartId = await this.current(req, res, false);
    if (!cartId) throw AppException.notFound('Sepet bulunamadı.');
    await this.cart.setQuantity(cartId, id, body.quantity);
    return this.respond(req, cartId);
  }

  @Delete('items/:id')
  async remove(@Param('id', idParam) id: string, @Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    const cartId = await this.current(req, res, false);
    if (cartId) await this.cart.remove(cartId, id);
    return this.respond(req, cartId);
  }

  @Put('coupon')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiZodBody(cartCouponSchema)
  async coupon(@Body(zodPipe(cartCouponSchema)) body: z.output<typeof cartCouponSchema>, @Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    const cartId = await this.current(req, res, false);
    if (!cartId) throw AppException.badRequest(ERROR_CODES.CART_EMPTY, 'Sepetiniz boş.');
    await this.cart.applyCoupon(cartId, body.code, req.user?.id ?? null);
    return this.respond(req, cartId);
  }

  @Delete('coupon')
  async removeCoupon(@Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    const cartId = await this.current(req, res, false);
    if (cartId) await this.cart.removeCoupon(cartId);
    return this.respond(req, cartId);
  }
}

/* ───────────── checkout & buyer orders ───────────── */

@ApiTags('checkout')
@Controller()
export class CheckoutController {
  constructor(
    private readonly orders: OrdersService,
    private readonly payments: PaymentsService,
  ) {}

  @Post('checkout')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiZodBody(checkoutSchema)
  async checkout(@Body(zodPipe(checkoutSchema)) body: z.output<typeof checkoutSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.orders.checkout(user.id, body) };
  }

  /** Starts a payment attempt; requires an `Idempotency-Key` header (a retried request returns the same attempt). */
  @Post('orders/:id/payments')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async pay(@Param('id', idParam) id: string, @Headers('idempotency-key') key: string | undefined, @CurrentUser() user: AuthUser, @Req() req: Request) {
    if (!key || !/^[A-Za-z0-9_-]{8,100}$/.test(key)) throw AppException.badRequest('VALIDATION_FAILED', 'Idempotency-Key başlığı gerekli (8–100 karakter).');
    return { data: await this.payments.start(user.id, id, key, clientIp(req)) };
  }

  @Get('me/orders')
  async mine(@CurrentUser() user: AuthUser) {
    return { data: await this.orders.mine(user.id) };
  }

  @Get('me/orders/:id')
  async mineOne(@Param('id', idParam) id: string, @CurrentUser() user: AuthUser) {
    return { data: await this.orders.mineOne(user.id, id) };
  }
}

/* ───────────── provider callback (+ dev fake page) ───────────── */

@ApiTags('payments')
@Public()
@SkipCsrf()
@Controller('payments')
export class PaymentCallbackController {
  constructor(
    private readonly payments: PaymentsService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private resultUrl(orderId: string | null) {
    return `${this.config.WEB_ORIGIN}/odeme/sonuc${orderId ? `?siparis=${orderId}` : ''}`;
  }

  /** iyzico POSTs `token` here after the buyer finishes (or fails) on its page. Always ends on the result page. */
  @Post('callback/:attemptId')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async callback(@Param('attemptId') attemptId: string, @Body() body: Record<string, unknown>, @Res() res: Response) {
    let orderId: string | null = null;
    if (uuidSchema.safeParse(attemptId).success) {
      const token = typeof body?.token === 'string' ? body.token.slice(0, 200) : undefined;
      orderId = (await this.payments.handleCallback(attemptId, token).catch(() => ({ orderId: null }))).orderId;
    }
    res.redirect(HttpStatus.SEE_OTHER, this.resultUrl(orderId));
  }

  /** Development stand-in for the iyzico page (PAYMENT_PROVIDER=fake only). */
  @Get('fake/:token')
  fakePage(@Param('token') token: string, @Res() res: Response) {
    const fake = this.fake();
    const c = fake.get(token);
    if (!c) throw AppException.notFound('Ödeme oturumu bulunamadı.');
    const tl = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(c.input.priceMinor / 100);
    const btn = (outcome: string, label: string, style: string) =>
      `<form method="post" action="/api/v1/payments/fake/${token}"><input type="hidden" name="outcome" value="${outcome}"><button style="${style}">${label}</button></form>`;
    res.setHeader('Content-Security-Policy', `default-src 'none'; style-src 'unsafe-inline'; form-action 'self' ${this.config.WEB_ORIGIN}`);
    res.type('html').send(`<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Test ödeme sayfası</title></head>
<body style="font-family:system-ui,sans-serif;max-width:420px;margin:48px auto;padding:0 16px;color:#1c1c1c">
<p style="background:#fff4d6;border:1px solid #e0c060;padding:8px 12px;border-radius:6px;font-size:14px">Geliştirme ortamı — gerçek ödeme alınmaz.</p>
<h1 style="font-size:22px">Test ödeme sayfası</h1><p>Tutar: <strong>${tl}</strong></p>
<div style="display:grid;gap:8px">
${btn('success', 'Başarılı ödeme', 'width:100%;padding:12px;background:#1c7c3c;color:#fff;border:0;border-radius:6px;font-size:16px')}
${btn('failure', 'Kart reddedildi', 'width:100%;padding:12px;background:#b3261e;color:#fff;border:0;border-radius:6px;font-size:16px')}
${btn('abandon', 'Vazgeç (sayfayı terk et)', 'width:100%;padding:12px;background:#eee;border:1px solid #ccc;border-radius:6px;font-size:16px')}
</div></body></html>`);
  }

  @Post('fake/:token')
  async fakeComplete(@Param('token') token: string, @Body() body: Record<string, unknown>, @Res() res: Response) {
    const fake = this.fake();
    const c = fake.get(token);
    if (!c) throw AppException.notFound('Ödeme oturumu bulunamadı.');
    if (body?.outcome === 'abandon') return res.redirect(HttpStatus.SEE_OTHER, this.resultUrl(c.input.basketId));
    fake.setOutcome(token, body?.outcome === 'success' ? 'success' : 'failure');
    const { orderId } = await this.payments.handleCallback(c.input.conversationId, token);
    res.redirect(HttpStatus.SEE_OTHER, this.resultUrl(orderId));
  }

  private fake(): FakePaymentProvider {
    if (!(this.provider instanceof FakePaymentProvider) || this.config.APP_ENV === 'production') throw AppException.notFound();
    return this.provider;
  }
}

/* ───────────── admin: catalog ───────────── */

@ApiTags('admin: catalog')
@Controller('admin')
export class CatalogAdminController {
  constructor(
    private readonly catalog: CatalogService,
    private readonly coupons: CouponsService,
    private readonly rules: PricingRulesService,
  ) {}

  @Get('programs')
  @RequirePermissions('catalog.read')
  @ApiZodQuery(programListQuerySchema)
  list(@Query(zodPipe(programListQuerySchema)) q: z.output<typeof programListQuerySchema>) {
    return this.catalog.list(q);
  }

  @Get('programs/:id')
  @RequirePermissions('catalog.read')
  async get(@Param('id', idParam) id: string) {
    return { data: await this.catalog.get(id) };
  }

  @Post('programs')
  @RequirePermissions('catalog.manage')
  @ApiZodBody(programUpsertSchema)
  async create(@Body(zodPipe(programUpsertSchema)) body: z.output<typeof programUpsertSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.catalog.create(body, user.id) };
  }

  @Put('programs/:id')
  @RequirePermissions('catalog.manage')
  @ApiZodBody(programUpsertSchema)
  async update(@Param('id', idParam) id: string, @Body(zodPipe(programUpsertSchema)) body: z.output<typeof programUpsertSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.catalog.update(id, body, user.id) };
  }

  @Delete('programs/:id')
  @RequirePermissions('catalog.manage')
  async remove(@Param('id', idParam) id: string, @CurrentUser() user: AuthUser) {
    return { data: await this.catalog.remove(id, user.id) };
  }

  @Post('programs/:id/cohorts')
  @RequirePermissions('catalog.manage')
  @ApiZodBody(cohortUpsertSchema)
  async addCohort(@Param('id', idParam) id: string, @Body(zodPipe(cohortUpsertSchema)) body: z.output<typeof cohortUpsertSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.catalog.addCohort(id, body, user.id) };
  }

  @Put('cohorts/:id')
  @RequirePermissions('catalog.manage')
  @ApiZodBody(cohortUpsertSchema)
  async updateCohort(@Param('id', idParam) id: string, @Body(zodPipe(cohortUpsertSchema)) body: z.output<typeof cohortUpsertSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.catalog.updateCohort(id, body, user.id) };
  }

  @Delete('cohorts/:id')
  @RequirePermissions('catalog.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeCohort(@Param('id', idParam) id: string, @CurrentUser() user: AuthUser) {
    await this.catalog.removeCohort(id, user.id);
  }

  @Post('programs/:id/prices')
  @RequirePermissions('catalog.manage')
  @ApiZodBody(priceUpsertSchema)
  async addPrice(@Param('id', idParam) id: string, @Body(zodPipe(priceUpsertSchema)) body: z.output<typeof priceUpsertSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.catalog.addPrice(id, body, user.id) };
  }

  @Put('programs/:id/price-plan')
  @RequirePermissions('catalog.manage')
  @ApiZodBody(pricePlanSchema)
  async setPricePlan(@Param('id', idParam) id: string, @Body(zodPipe(pricePlanSchema)) body: z.output<typeof pricePlanSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.catalog.setPricePlan(id, body, user.id) };
  }

  @Get('pricing-rules')
  @RequirePermissions('catalog.read')
  async pricingRules() {
    return { data: await this.rules.list() };
  }

  @Post('pricing-rules')
  @RequirePermissions('catalog.manage')
  @ApiZodBody(pricingRuleUpsertSchema)
  async createRule(@Body(zodPipe(pricingRuleUpsertSchema)) body: z.output<typeof pricingRuleUpsertSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.rules.create(body, user.id) };
  }

  @Put('pricing-rules/:id')
  @RequirePermissions('catalog.manage')
  @ApiZodBody(pricingRuleUpsertSchema)
  async updateRule(@Param('id', idParam) id: string, @Body(zodPipe(pricingRuleUpsertSchema)) body: z.output<typeof pricingRuleUpsertSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.rules.update(id, body, user.id) };
  }

  @Delete('pricing-rules/:id')
  @RequirePermissions('catalog.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeRule(@Param('id', idParam) id: string, @CurrentUser() user: AuthUser) {
    await this.rules.remove(id, user.id);
  }

  @Patch('prices/:id')
  @RequirePermissions('catalog.manage')
  @ApiZodBody(priceUpdateSchema)
  async updatePrice(@Param('id', idParam) id: string, @Body(zodPipe(priceUpdateSchema)) body: z.output<typeof priceUpdateSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.catalog.updatePrice(id, body, user.id) };
  }

  @Delete('prices/:id')
  @RequirePermissions('catalog.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removePrice(@Param('id', idParam) id: string, @CurrentUser() user: AuthUser) {
    await this.catalog.removePrice(id, user.id);
  }

  @Delete('programs/:id/prices/inactive')
  @RequirePermissions('catalog.manage')
  async purgeInactivePrices(@Param('id', idParam) id: string, @CurrentUser() user: AuthUser) {
    return { data: await this.catalog.purgeInactivePrices(id, user.id) };
  }

  @Get('coupons')
  @RequirePermissions('catalog.read')
  @ApiZodQuery(pageQuerySchema)
  coupons_(@Query(zodPipe(pageQuerySchema)) q: z.output<typeof pageQuerySchema>) {
    return this.coupons.list(q);
  }

  @Post('coupons')
  @RequirePermissions('catalog.manage')
  @ApiZodBody(couponUpsertSchema)
  async createCoupon(@Body(zodPipe(couponUpsertSchema)) body: z.output<typeof couponUpsertSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.coupons.create(body, user.id) };
  }

  @Put('coupons/:id')
  @RequirePermissions('catalog.manage')
  @ApiZodBody(couponUpsertSchema)
  async updateCoupon(@Param('id', idParam) id: string, @Body(zodPipe(couponUpsertSchema)) body: z.output<typeof couponUpsertSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.coupons.update(id, body, user.id) };
  }
}

/* ───────────── admin: orders & payments ───────────── */

@ApiTags('admin: orders')
@Controller('admin')
export class OrdersAdminController {
  constructor(
    private readonly orders: OrdersService,
    private readonly payments: PaymentsService,
    private readonly refunds: RefundsService,
    private readonly revenue: RevenueService,
  ) {}

  @Get('orders')
  @RequirePermissions('orders.read')
  @ApiZodQuery(orderListQuerySchema)
  list(@Query(zodPipe(orderListQuerySchema)) q: z.output<typeof orderListQuerySchema>) {
    return this.orders.list(q);
  }

  @Get('orders/:id')
  @RequirePermissions('orders.read')
  async detail(@Param('id', idParam) id: string) {
    return { data: await this.orders.detail(id) };
  }

  /** Reveals the buyer's TCKN (audited) — finance only. */
  @Get('orders/:id/identity')
  @RequirePermissions('payments.refund')
  async identity(@Param('id', idParam) id: string, @CurrentUser() user: AuthUser) {
    const d = await this.orders.detail(id, { revealIdentity: true, actorId: user.id });
    return { data: { identityNumber: (d.billing as { identityNumber?: string }).identityNumber ?? null } };
  }

  @Post('orders/:id/refunds')
  @RequirePermissions('payments.refund')
  @ApiZodBody(refundSchema)
  async refund(@Param('id', idParam) id: string, @Body(zodPipe(refundSchema)) body: z.output<typeof refundSchema>, @CurrentUser() user: AuthUser, @Req() req: Request) {
    return { data: await this.refunds.refund(id, body, user.id, clientIp(req)) };
  }

  @Put('orders/:id/invoice')
  @RequirePermissions('payments.refund')
  @ApiZodBody(invoiceUpdateSchema)
  async invoice(@Param('id', idParam) id: string, @Body(zodPipe(invoiceUpdateSchema)) body: z.output<typeof invoiceUpdateSchema>, @CurrentUser() user: AuthUser) {
    await this.orders.setInvoice(id, body, user.id);
    return { data: { status: 'ok' } };
  }

  @Delete('orders/:id/attention')
  @RequirePermissions('payments.refund')
  @HttpCode(HttpStatus.NO_CONTENT)
  async clearAttention(@Param('id', idParam) id: string, @CurrentUser() user: AuthUser) {
    await this.orders.clearAttention(id, user.id);
  }

  /** Manual "re-verify with the provider" for a stuck or disputed attempt. */
  @Post('payment-attempts/:id/verify')
  @RequirePermissions('payments.read')
  async verify(@Param('id', idParam) id: string) {
    return { data: { status: await this.payments.verify(id, 'admin') } };
  }

  @Get('abandoned-checkouts')
  @RequirePermissions('orders.read')
  @ApiZodQuery(abandonedQuerySchema)
  abandoned(@Query(zodPipe(abandonedQuerySchema)) q: z.output<typeof abandonedQuerySchema>) {
    return this.orders.abandoned(q);
  }

  @Post('orders/:id/recovery')
  @RequirePermissions('crm.update')
  @ApiZodBody(recoveryActionSchema)
  async recovery(@Param('id', idParam) id: string, @Body(zodPipe(recoveryActionSchema)) body: z.output<typeof recoveryActionSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.orders.addRecovery(id, body, user.id) };
  }

  @Get('reports/revenue')
  @RequirePermissions('payments.read')
  @ApiZodQuery(revenueQuerySchema)
  async revenueReport(@Query(zodPipe(revenueQuerySchema)) q: z.output<typeof revenueQuerySchema>) {
    checkRange(q.from, q.to);
    return { data: await this.revenue.report(q.from, q.to) };
  }
}
