import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CART_COOKIE } from '../src/modules/commerce/commerce.controllers.js';
import { FakePaymentProvider } from '../src/modules/commerce/payments/fake.provider.js';
import { PaymentsService } from '../src/modules/commerce/payments/payments.service.js';
import { PAYMENT_PROVIDER } from '../src/modules/commerce/payments/provider.js';
import { cookieHeader, cookiesFrom, createHarness, createUser, type Harness, mobileLogin, webLogin } from './harness.js';

let h: Harness;
let admin: string;
let crm: string;
let content: string;
let fake: FakePaymentProvider;
let payments: PaymentsService;
const buyers: Record<string, string> = {};

const auth = (t: string) => ({ authorization: `Bearer ${t}` });
const MIN = 60_000;

async function settle() {
  await h.jobs.drain();
  const outbox = h.app.get((await import('../src/modules/system/outbox.service.js')).OutboxService);
  while ((await outbox.dispatchBatch()) > 0) {
    /* drain */
  }
  await h.jobs.drain();
}

const billing = {
  type: 'INDIVIDUAL',
  fullName: 'Ayşe Yılmaz',
  email: 'ayse@example.com',
  phone: '+90 532 000 00 00',
  identityNumber: '10000000146',
  address: 'Moda Cad. No: 1 Daire 2',
  city: 'İstanbul',
  district: 'Kadıköy',
  country: 'Türkiye',
};

async function createProgram(slug: string, opts: { capacity?: number; amount?: number } = {}) {
  const p = (
    await h
      .http()
      .post('/api/v1/admin/programs')
      .set(auth(admin))
      .send({ title: `Program ${slug}`, slug, status: 'PUBLISHED', sku: slug.toUpperCase(), summary: 'Özet' })
      .expect(201)
  ).body.data;
  const cohort = (await h.http().post(`/api/v1/admin/programs/${p.id}/cohorts`).set(auth(admin)).send({ name: 'Ocak 2027', capacity: opts.capacity ?? null, startsAt: '2027-01-10T09:00:00Z' }).expect(201)).body.data;
  await h.http().post(`/api/v1/admin/programs/${p.id}/prices`).set(auth(admin)).send({ amount: opts.amount ?? 1000 }).expect(201);
  return { programId: p.id as string, productId: p.product.id as string, cohortId: cohort.id as string };
}

async function buy(token: string, item: { productId: string; cohortId: string }, status = 201) {
  await h.http().post('/api/v1/cart/items').set(auth(token)).send(item).expect(201);
  const legal = (await h.http().get('/api/v1/cart').set(auth(token)).expect(200)).body.data.legal;
  return h
    .http()
    .post('/api/v1/checkout')
    .set(auth(token))
    .send({ billing, preInfoVersion: legal.preInfo, distanceSalesVersion: legal.distanceSales, acceptPreInfo: true, acceptDistanceSales: true })
    .expect(status);
}

async function startPayment(token: string, orderId: string, key = crypto.randomUUID()) {
  const r = (await h.http().post(`/api/v1/orders/${orderId}/payments`).set(auth(token)).set('idempotency-key', key).expect(201)).body.data;
  return { ...r, token: fake.tokenFor(r.attemptId)! };
}

const callback = (attemptId: string, token: string) => h.http().post(`/api/v1/payments/callback/${attemptId}`).type('form').send({ token });

beforeAll(async () => {
  h = await createHarness();
  fake = h.app.get(PAYMENT_PROVIDER);
  payments = h.app.get(PaymentsService);
  await createUser(h, 'admin@example.com', ['ADMIN']);
  await createUser(h, 'crm@example.com', ['CRM_MANAGER']);
  await createUser(h, 'content@example.com', ['CONTENT_MANAGER']);
  admin = (await mobileLogin(h, 'admin@example.com')).accessToken;
  crm = (await mobileLogin(h, 'crm@example.com')).accessToken;
  content = (await mobileLogin(h, 'content@example.com')).accessToken;
  for (const name of ['ayse', 'mert', 'zeynep', 'can', 'deniz']) {
    await createUser(h, `${name}@example.com`);
    buyers[name] = (await mobileLogin(h, `${name}@example.com`)).accessToken;
  }
});
afterAll(async () => {
  await h.close();
});

describe('Catalog', () => {
  it('lets catalog managers publish programs with cohorts and prices; others are refused', async () => {
    await h.http().post('/api/v1/admin/programs').set(auth(content)).send({ title: 'X', slug: 'x', sku: 'X1' }).expect(403);
    const { programId } = await createProgram('veri-gorsellestirme', { capacity: 20, amount: 2499.9 });
    const list = (await h.http().get('/api/v1/public/programs').expect(200)).body.data;
    expect(list.map((p: { slug: string }) => p.slug)).toContain('veri-gorsellestirme');
    const detail = (await h.http().get('/api/v1/public/programs/veri-gorsellestirme').expect(200)).body.data;
    expect(detail).toMatchObject({ id: programId, purchasable: true, fromMinor: 249_990 });
    expect(detail.cohorts[0]).toMatchObject({ seatsLeft: 20, purchasable: true, price: { amountMinor: 249_990 } });
    expect(detail).not.toHaveProperty('product');
  });
});

describe('Scenario 6 — successful payment', () => {
  it('pays via the provider callback, enrolls once, and ignores duplicate callbacks', async () => {
    const item = await createProgram('basarili-odeme');
    const order = (await buy(buyers.ayse!, item)).body.data;
    expect(order).toMatchObject({ status: 'AWAITING_PAYMENT', totalMinor: 100_000 });

    const key = crypto.randomUUID();
    const a = await startPayment(buyers.ayse!, order.id, key);
    const again = await startPayment(buyers.ayse!, order.id, key); // same Idempotency-Key → same attempt
    expect(again.attemptId).toBe(a.attemptId);
    expect(a.paymentPageUrl).toContain('/payments/fake/');

    // Redirect alone grants nothing.
    expect((await h.http().get(`/api/v1/me/orders/${order.id}`).set(auth(buyers.ayse!)).expect(200)).body.data.status).toBe('AWAITING_PAYMENT');

    fake.setOutcome(a.token, 'success');
    const res = await callback(a.attemptId, a.token).expect(303);
    expect(res.headers.location).toBe(`http://localhost:3000/odeme/sonuc?siparis=${order.id}`);
    await callback(a.attemptId, a.token).expect(303); // duplicate callback
    await payments.verify(a.attemptId, 'admin'); // and a manual re-verify
    await settle();

    const mine = (await h.http().get(`/api/v1/me/orders/${order.id}`).set(auth(buyers.ayse!)).expect(200)).body.data;
    expect(mine).toMatchObject({ status: 'PAID', lastAttempt: { status: 'SUCCEEDED', cardLastFour: '0008' } });
    expect(await h.prisma.enrollment.count({ where: { cohortId: item.cohortId, status: 'ACTIVE' } })).toBe(1);
    const payment = await h.prisma.payment.findUniqueOrThrow({ where: { orderId: order.id } });
    expect(payment).toMatchObject({ status: 'SUCCEEDED', capturedMinor: 100_000 });

    const events = await h.prisma.paymentEvent.findMany({ where: { paymentId: payment.id }, orderBy: { createdAt: 'asc' } });
    expect(events.map((e) => e.type)).toEqual(expect.arrayContaining(['INIT_REQUEST', 'INIT_RESPONSE', 'CALLBACK', 'RETRIEVE_RESPONSE', 'STATUS_CHANGE']));
    expect(JSON.stringify(events.map((e) => e.payload))).not.toContain('10000000146'); // TCKN redacted
    await expect(h.prisma.paymentEvent.deleteMany({ where: { paymentId: payment.id } })).rejects.toThrow(); // append-only

    // TCKN stored encrypted only; the admin view masks it.
    const row = await h.prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(JSON.stringify(row.billing)).not.toContain('10000000146');
    const adminView = (await h.http().get(`/api/v1/admin/orders/${order.id}`).set(auth(admin)).expect(200)).body.data;
    expect(adminView.billing.identityNumberMasked).toBe('•••••••••46');
    expect((await h.http().get(`/api/v1/admin/orders/${order.id}/identity`).set(auth(admin)).expect(200)).body.data.identityNumber).toBe('10000000146');

    // CRM: timeline entries, customer lifecycle, confirmation e-mail, invoice waiting for finance.
    const contact = await h.prisma.contact.findFirstOrThrow({ where: { email: 'ayse@example.com' } });
    expect(contact.lifecycle).toBe('CUSTOMER');
    const types = (await h.prisma.crmActivity.findMany({ where: { contactId: contact.id } })).map((x) => x.type);
    expect(types).toEqual(expect.arrayContaining(['ORDER_PLACED', 'CHECKOUT_STARTED', 'ORDER_PAID']));
    expect(h.mail.outbox.some((m) => m.to === 'ayse@example.com' && m.subject.includes(order.number))).toBe(true);
    expect(row.invoiceStatus).toBe('PENDING');
  });

  it('refuses to mark paid when the provider response does not match the order', async () => {
    const item = await createProgram('kurcalanmis');
    const order = (await buy(buyers.mert!, item)).body.data;
    const a = await startPayment(buyers.mert!, order.id);
    fake.setOutcome(a.token, 'success', 'amount');
    await callback(a.attemptId, a.token).expect(303);
    const row = await h.prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(row.status).toBe('AWAITING_PAYMENT');
    expect(row.attentionReason).toContain('tutar uyuşmuyor');
    expect(await h.prisma.enrollment.count({ where: { cohortId: item.cohortId } })).toBe(0);
  });
});

describe('Scenarios 7 & 9 — failed payment, then retry', () => {
  it('records the failure, keeps the order payable and succeeds on a new attempt', async () => {
    const item = await createProgram('basarisiz-sonra-basarili');
    const order = (await buy(buyers.zeynep!, item)).body.data;
    const first = await startPayment(buyers.zeynep!, order.id);
    fake.setOutcome(first.token, 'failure');
    await callback(first.attemptId, first.token).expect(303);
    const failed = (await h.http().get(`/api/v1/me/orders/${order.id}`).set(auth(buyers.zeynep!)).expect(200)).body.data;
    expect(failed).toMatchObject({ status: 'AWAITING_PAYMENT', payable: true, lastAttempt: { status: 'FAILED', failureMessage: 'Kart limiti yetersiz' } });

    const second = await startPayment(buyers.zeynep!, order.id);
    expect(second.attemptId).not.toBe(first.attemptId);
    fake.setOutcome(second.token, 'success');
    await callback(second.attemptId, second.token).expect(303);
    const attempts = await h.prisma.paymentAttempt.findMany({ where: { payment: { orderId: order.id } }, orderBy: { attemptNo: 'asc' } });
    expect(attempts.map((x) => [x.attemptNo, x.status])).toEqual([
      [1, 'FAILED'],
      [2, 'SUCCEEDED'],
    ]);
    expect((await h.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('PAID');
    await settle();
    const contact = await h.prisma.contact.findFirstOrThrow({ where: { email: 'zeynep@example.com' } });
    expect((await h.prisma.crmActivity.findMany({ where: { contactId: contact.id } })).map((x) => x.type)).toContain('PAYMENT_FAILED');
  });
});

describe('Scenarios 8 & 10 — abandoned checkout, seat release, late success', () => {
  it('abandons after the timeout, frees the seat, and still honours a late payment', async () => {
    const item = await createProgram('yarim-kalan', { capacity: 1 });
    const order = (await buy(buyers.can!, item)).body.data;
    const a = await startPayment(buyers.can!, order.id);

    // The only seat is held: another buyer cannot even add it to the cart.
    const blocked = await h.http().post('/api/v1/cart/items').set(auth(buyers.deniz!)).send(item).expect(400);
    expect(blocked.body.code).toBe('CAPACITY_FULL');

    // Buyer leaves the provider page. Before the timeout nothing changes…
    await payments.reconcileDue(new Date(Date.now() + 5 * MIN));
    expect((await h.prisma.paymentAttempt.findUniqueOrThrow({ where: { id: a.attemptId } })).status).toBe('REDIRECTED');
    // …after it, the attempt is ABANDONED and the unpaid order EXPIRES (seat released).
    const r = await payments.reconcileDue(new Date(Date.now() + 31 * MIN));
    expect(r.expired).toBeGreaterThanOrEqual(1);
    expect((await h.prisma.paymentAttempt.findUniqueOrThrow({ where: { id: a.attemptId } })).status).toBe('ABANDONED');
    expect((await h.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('EXPIRED');
    await settle();

    const list = (await h.http().get('/api/v1/admin/abandoned-checkouts').set(auth(crm)).expect(200)).body.data;
    expect(list.find((x: { id: string }) => x.id === order.id)).toMatchObject({ recoveryStatus: 'NEW', lastAttempt: { status: 'ABANDONED' } });
    await h.http().post(`/api/v1/admin/orders/${order.id}/recovery`).set(auth(crm)).send({ status: 'CONTACTED', note: 'Telefonla arandı' }).expect(201);
    const after = (await h.http().get('/api/v1/admin/abandoned-checkouts?status=CONTACTED').set(auth(crm)).expect(200)).body.data;
    expect(after.map((x: { id: string }) => x.id)).toContain(order.id);

    // The released seat can be bought by someone else.
    const other = (await buy(buyers.deniz!, item)).body.data;

    // Late success: the bank confirms the first buyer's payment after all.
    fake.setOutcome(a.token, 'success');
    await payments.verify(a.attemptId, 'reconcile');
    const late = await h.prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(late.status).toBe('PAID');
    expect(late.attentionReason).toContain('süresi dolduktan');
    expect(await h.prisma.enrollment.count({ where: { orderItem: { orderId: order.id }, status: 'ACTIVE' } })).toBe(1);

    // If the second buyer now also pays, the cohort is overbooked → staff attention, never a silent refusal.
    const b = await startPayment(buyers.deniz!, other.id);
    fake.setOutcome(b.token, 'success');
    await callback(b.attemptId, b.token).expect(303);
    expect((await h.prisma.order.findUniqueOrThrow({ where: { id: other.id } })).attentionReason).toContain('kapasite aşıldı');
  });
});

describe('Coupons', () => {
  it('discounts eligible items and enforces the redemption limit', async () => {
    const item = await createProgram('kuponlu', { amount: 800 });
    await h.http().post('/api/v1/admin/coupons').set(auth(admin)).send({ code: 'erken50', type: 'PERCENT', value: 50, maxRedemptions: 1 }).expect(201);
    await createUser(h, 'kupon1@example.com');
    await createUser(h, 'kupon2@example.com');
    const t1 = (await mobileLogin(h, 'kupon1@example.com')).accessToken;
    const t2 = (await mobileLogin(h, 'kupon2@example.com')).accessToken;

    await h.http().post('/api/v1/cart/items').set(auth(t1)).send(item).expect(201);
    await h.http().put('/api/v1/cart/coupon').set(auth(t1)).send({ code: 'yanlis' }).expect(400);
    const cart = (await h.http().put('/api/v1/cart/coupon').set(auth(t1)).send({ code: 'Erken50' }).expect(200)).body.data;
    expect(cart.totals).toMatchObject({ subtotalMinor: 80_000, discountMinor: 40_000, totalMinor: 40_000, taxMinor: Math.round((40_000 * 2000) / 12_000) });
    const order = (await buy(t1, item)).body.data;
    expect(order.totalMinor).toBe(40_000);

    await h.http().post('/api/v1/cart/items').set(auth(t2)).send(item).expect(201);
    const refused = await h.http().put('/api/v1/cart/coupon').set(auth(t2)).send({ code: 'ERKEN50' }).expect(400);
    expect(refused.body.title).toContain('limit');
  });

  it('completes a fully discounted order without a payment step', async () => {
    const item = await createProgram('ucretsiz', { amount: 100 });
    await h.http().post('/api/v1/admin/coupons').set(auth(admin)).send({ code: 'HEDIYE', type: 'FIXED', value: 100 }).expect(201);
    await createUser(h, 'hediye@example.com');
    const t = (await mobileLogin(h, 'hediye@example.com')).accessToken;
    await h.http().post('/api/v1/cart/items').set(auth(t)).send(item).expect(201);
    await h.http().put('/api/v1/cart/coupon').set(auth(t)).send({ code: 'hediye' }).expect(200);
    const order = (await buy(t, item)).body.data;
    expect(order).toMatchObject({ status: 'PAID', totalMinor: 0 });
    expect(await h.prisma.enrollment.count({ where: { cohortId: item.cohortId, status: 'ACTIVE' } })).toBe(1);
  });
});

describe('Checkout rules', () => {
  it('requires current legal versions, valid billing and a non-empty cart', async () => {
    await createUser(h, 'kurallar@example.com');
    const t = (await mobileLogin(h, 'kurallar@example.com')).accessToken;
    const legal = { preInfoVersion: '2026-11-taslak', distanceSalesVersion: '2026-11-taslak', acceptPreInfo: true, acceptDistanceSales: true };
    expect((await h.http().post('/api/v1/checkout').set(auth(t)).send({ billing, ...legal }).expect(400)).body.code).toBe('CART_EMPTY');
    const item = await createProgram('kurallar');
    await h.http().post('/api/v1/cart/items').set(auth(t)).send(item).expect(201);
    expect((await h.http().post('/api/v1/checkout').set(auth(t)).send({ billing, ...legal, preInfoVersion: 'eski' }).expect(409)).body.code).toBe('LEGAL_VERSION_MISMATCH');
    await h.http().post('/api/v1/checkout').set(auth(t)).send({ billing: { ...billing, identityNumber: '12345678901' }, ...legal }).expect(422);
    await h.http().post('/api/v1/checkout').set(auth(t)).send({ billing, ...legal, acceptDistanceSales: false }).expect(422);
    await h.http().post('/api/v1/checkout').send({ billing, ...legal }).expect(401);
  });

  it('merges an anonymous cart into the account cart after login', async () => {
    const item = await createProgram('anonim-sepet');
    await createUser(h, 'anonim@example.com');
    const anon = await h.http().post('/api/v1/cart/items').send(item).expect(201);
    const cartCookie = cookiesFrom(anon)[CART_COOKIE]!;
    expect(cartCookie).toBeTruthy();
    const { jar, csrf } = await webLogin(h, 'anonim@example.com');
    const merged = (await h.http().get('/api/v1/cart').set('cookie', cookieHeader({ ...jar, [CART_COOKIE]: cartCookie })).set('x-csrf-token', csrf).expect(200)).body.data;
    expect(merged.items.map((i: { productId: string }) => i.productId)).toEqual([item.productId]);
    expect(await h.prisma.cart.count({ where: { user: { email: 'anonim@example.com' }, status: 'ACTIVE' } })).toBe(1);
  });
});

describe('Refunds and revenue', () => {
  it('refunds partially then fully per item, revokes the seat, and reports net revenue', async () => {
    const item = await createProgram('iade', { amount: 1200 });
    await createUser(h, 'iade@example.com');
    const t = (await mobileLogin(h, 'iade@example.com')).accessToken;
    const order = (await buy(t, item)).body.data;
    const a = await startPayment(t, order.id);
    fake.setOutcome(a.token, 'success');
    await callback(a.attemptId, a.token).expect(303);
    const orderItem = await h.prisma.orderItem.findFirstOrThrow({ where: { orderId: order.id } });
    expect(orderItem.providerItemTxId).toBe(`tx-${orderItem.id}`);

    await h.http().post(`/api/v1/admin/orders/${order.id}/refunds`).set(auth(crm)).send({ reason: 'x', items: [{ orderItemId: orderItem.id, amount: 1 }] }).expect(403);
    await h.http().post(`/api/v1/admin/orders/${order.id}/refunds`).set(auth(admin)).send({ reason: 'Fazla', items: [{ orderItemId: orderItem.id, amount: 5000 }] }).expect(400);

    await h.http().post(`/api/v1/admin/orders/${order.id}/refunds`).set(auth(admin)).send({ reason: 'Kısmi iade', items: [{ orderItemId: orderItem.id, amount: 200 }] }).expect(201);
    expect((await h.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('PARTIALLY_REFUNDED');
    expect(await h.prisma.enrollment.count({ where: { orderItemId: orderItem.id, status: 'ACTIVE' } })).toBe(1);

    // A failed provider refund changes nothing.
    fake.failRefunds = true;
    const failed = (await h.http().post(`/api/v1/admin/orders/${order.id}/refunds`).set(auth(admin)).send({ reason: 'Deneme', items: [{ orderItemId: orderItem.id, amount: 1000 }] }).expect(201)).body.data;
    expect(failed.status).toBe('FAILED');
    fake.failRefunds = false;
    expect((await h.prisma.orderItem.findUniqueOrThrow({ where: { id: orderItem.id } })).refundedMinor).toBe(20_000);

    await h.http().post(`/api/v1/admin/orders/${order.id}/refunds`).set(auth(admin)).send({ reason: 'Kalan', items: [{ orderItemId: orderItem.id, amount: 1000 }] }).expect(201);
    expect((await h.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('REFUNDED');
    expect(await h.prisma.enrollment.count({ where: { orderItemId: orderItem.id, status: 'REFUNDED' } })).toBe(1);
    expect((await h.prisma.payment.findUniqueOrThrow({ where: { orderId: order.id } })).status).toBe('REFUNDED');

    const from = new Date(Date.now() - 86400_000).toISOString();
    const to = new Date(Date.now() + 86400_000).toISOString();
    await h.http().get(`/api/v1/admin/reports/revenue?from=${from}&to=${to}`).set(auth(content)).expect(403);
    const rep = (await h.http().get(`/api/v1/admin/reports/revenue?from=${from}&to=${to}`).set(auth(crm)).expect(200)).body.data;
    expect(rep.totals.refundedMinor).toBe(120_000);
    expect(rep.totals.netMinor).toBe(rep.totals.grossMinor - 120_000);
    expect(rep.products.find((p: { productId: string }) => p.productId === item.productId)).toMatchObject({ grossMinor: 120_000, refundedMinor: 120_000 });
  });
});

describe('Gift programmes (ADR-041)', () => {
  it('grants the gift with lifetime access on payment, skips owners, announces it and takes it back on a full refund', async () => {
    const workshop = await createProgram('ux-atolye', { amount: 500 });
    const figma = (await h.http().post('/api/v1/admin/programs').set(auth(admin)).send({ title: 'Figma', slug: 'figma-hediye', status: 'PUBLISHED', kind: 'LIFELONG', delivery: 'ASYNC', sku: 'FIGMA-H' }).expect(201)).body.data as { id: string };
    const base = { title: 'Program ux-atolye', slug: 'ux-atolye', status: 'PUBLISHED', sku: 'UX-ATOLYE', summary: 'Özet' };
    // A programme cannot gift itself; unknown programmes are refused.
    await h.http().put(`/api/v1/admin/programs/${workshop.programId}`).set(auth(admin)).send({ ...base, giftProgramIds: [workshop.programId] }).expect(409);
    await h.http().put(`/api/v1/admin/programs/${workshop.programId}`).set(auth(admin)).send({ ...base, giftProgramIds: [crypto.randomUUID()] }).expect(400);
    const saved = await h.http().put(`/api/v1/admin/programs/${workshop.programId}`).set(auth(admin)).send({ ...base, giftProgramIds: [figma.id] }).expect(200);
    expect(saved.body.data.giftProgramIds).toEqual([figma.id]);
    const pub = await h.http().get('/api/v1/public/programs/ux-atolye').expect(200);
    expect(pub.body.data.gifts).toEqual([{ title: 'Figma', slug: 'figma-hediye' }]);

    await createUser(h, 'ux-hediye@example.com');
    const t = (await mobileLogin(h, 'ux-hediye@example.com')).accessToken;
    const order = (await buy(t, workshop)).body.data;
    const a = await startPayment(t, order.id);
    fake.setOutcome(a.token, 'success');
    await callback(a.attemptId, a.token).expect(303);
    await settle();

    const user = await h.prisma.user.findFirstOrThrow({ where: { email: 'ux-hediye@example.com' } });
    const gift = await h.prisma.enrollment.findFirstOrThrow({ where: { userId: user.id, programId: figma.id } });
    expect(gift).toMatchObject({ source: 'GIFT', status: 'ACTIVE', accessExpiresAt: null, orderItemId: null });
    const purchased = await h.prisma.enrollment.findFirstOrThrow({ where: { userId: user.id, programId: workshop.programId } });
    expect(gift.giftOfId).toBe(purchased.id);
    const mail = h.mail.outbox.find((m) => m.to === 'ux-hediye@example.com' && m.subject.includes(order.number));
    expect(mail?.text).toContain('Hediye: Figma');

    // Someone who already has the gift programme does not get a second enrolment.
    await createUser(h, 'zatenvar@example.com');
    const owner = await h.prisma.user.findFirstOrThrow({ where: { email: 'zatenvar@example.com' } });
    await h.prisma.enrollment.create({ data: { userId: owner.id, programId: figma.id, source: 'MANUAL' } });
    const t2 = (await mobileLogin(h, 'zatenvar@example.com')).accessToken;
    const order2 = (await buy(t2, workshop)).body.data;
    const a2 = await startPayment(t2, order2.id);
    fake.setOutcome(a2.token, 'success');
    await callback(a2.attemptId, a2.token).expect(303);
    expect(await h.prisma.enrollment.count({ where: { userId: owner.id, programId: figma.id } })).toBe(1);

    // A full refund of the workshop ends the gift as well.
    const orderItem = await h.prisma.orderItem.findFirstOrThrow({ where: { orderId: order.id } });
    await h.http().post(`/api/v1/admin/orders/${order.id}/refunds`).set(auth(admin)).send({ reason: 'İade', items: [{ orderItemId: orderItem.id, amount: 500 }] }).expect(201);
    expect((await h.prisma.enrollment.findUniqueOrThrow({ where: { id: gift.id } })).status).toBe('CANCELLED');
  });
});

describe('Price deletion', () => {
  it('deletes unsold prices, keeps sold ones, and clears out inactive prices in one go', async () => {
    const { programId, productId, cohortId } = await createProgram('fiyat-silme', { amount: 1000 });
    const prices = async () => (await h.http().get(`/api/v1/admin/programs/${programId}`).set(auth(admin)).expect(200)).body.data.product.prices as { id: string; amountMinor: number; isActive: boolean }[];
    const sold = (await prices())[0]!;
    await createUser(h, 'fiyat@example.com');
    const buyer = (await mobileLogin(h, 'fiyat@example.com')).accessToken;
    await buy(buyer, { productId, cohortId });

    const refused = await h.http().delete(`/api/v1/admin/prices/${sold.id}`).set(auth(admin)).expect(409);
    expect(JSON.stringify(refused.body)).toContain('pasifleştirin');
    await h.http().delete(`/api/v1/admin/prices/${sold.id}`).set(auth(content)).expect(403);

    const extra = (await h.http().post(`/api/v1/admin/programs/${programId}/prices`).set(auth(admin)).send({ amount: 900 }).expect(201)).body.data;
    await h.http().delete(`/api/v1/admin/prices/${extra.id}`).set(auth(admin)).expect(204);
    expect((await prices()).map((p) => p.id)).not.toContain(extra.id);

    const stale = (await h.http().post(`/api/v1/admin/programs/${programId}/prices`).set(auth(admin)).send({ amount: 800 }).expect(201)).body.data;
    for (const id of [sold.id, stale.id]) await h.http().patch(`/api/v1/admin/prices/${id}`).set(auth(admin)).send({ isActive: false }).expect(200);
    const purged = (await h.http().delete(`/api/v1/admin/programs/${programId}/prices/inactive`).set(auth(admin)).expect(200)).body.data;
    expect(purged).toEqual({ deleted: 1, kept: 1 });
    expect((await prices()).map((p) => p.id)).toEqual([sold.id]);
  });
});

describe('Live promotions (ADR-055)', () => {
  it('lists running discounts with the programmes they apply to, strongest first', async () => {
    const { programId } = await createProgram('kampanyali', { amount: 1000 });
    const now = Date.now();
    const rule = (body: object) => h.http().post('/api/v1/admin/pricing-rules').set(auth(admin)).send(body).expect(201).then((r) => r.body.data.id as string);
    const strong = await rule({ name: '23 Nisan', percent: 20, startsAt: new Date(now - 3600_000).toISOString(), endsAt: new Date(now + 86_400_000).toISOString(), programIds: [programId] });
    const weak = await rule({ name: 'Bahar', percent: 10, startsAt: new Date(now - 3600_000).toISOString(), endsAt: new Date(now + 86_400_000).toISOString() });
    const future = await rule({ name: 'Yılbaşı', percent: 30, startsAt: new Date(now + 5 * 86_400_000).toISOString(), endsAt: new Date(now + 6 * 86_400_000).toISOString() });

    const promos = (await h.http().get('/api/v1/public/promotions').expect(200)).body.data as { id: string; percent: number; allPrograms: boolean; programs: { slug: string; amountMinor: number; regularMinor: number }[] }[];
    expect(promos.map((p) => p.id)).toEqual([strong, weak]); // not started yet → not listed
    expect(promos[0]).toMatchObject({ percent: 20, allPrograms: false, programs: [{ slug: 'kampanyali', amountMinor: 80_000, regularMinor: 100_000 }] });
    // The stronger rule wins for its programme, so the 10 % rule lists every other programme only.
    expect(promos[1]!.allPrograms).toBe(true);
    expect(promos[1]!.programs.map((p) => p.slug)).not.toContain('kampanyali');
    expect(promos[1]!.programs.length).toBeGreaterThan(0);

    for (const id of [strong, weak, future]) await h.http().delete(`/api/v1/admin/pricing-rules/${id}`).set(auth(admin)).expect(204);
    expect((await h.http().get('/api/v1/public/promotions').expect(200)).body.data).toEqual([]);
  });

  it('announces a running rule even while a cheaper early-bird tier is on sale (ADR-056)', async () => {
    const { programId } = await createProgram('erken-kampanya', { amount: 1000 });
    const far = new Date(Date.now() + 200 * 86_400_000).toISOString().slice(0, 10);
    // Normal 1.000 TL from a far date; 60-day tier 200 TL → cheaper than 20 % off (800 TL).
    await h.http().put(`/api/v1/admin/programs/${programId}/price-plan`).set(auth(admin)).send({ amount: 1000, regularFrom: far, tiers: [{ days: 60, amount: 200 }] }).expect(200);
    const now = Date.now();
    const id = (await h.http().post('/api/v1/admin/pricing-rules').set(auth(admin)).send({ name: 'Kış', percent: 20, startsAt: new Date(now - 3600_000).toISOString(), endsAt: new Date(now + 86_400_000).toISOString(), programIds: [programId] }).expect(201)).body.data.id as string;
    const promos = (await h.http().get('/api/v1/public/promotions').expect(200)).body.data as { id: string; programs: { slug: string; amountMinor: number; earlyBird: boolean }[] }[];
    expect(promos.find((p) => p.id === id)?.programs).toEqual([expect.objectContaining({ slug: 'erken-kampanya', amountMinor: 20_000, earlyBird: true })]);

    // A 90 % rule beats the 200 TL tier: the special-day price (100 TL) is sold instead.
    await h.http().put(`/api/v1/admin/pricing-rules/${id}`).set(auth(admin)).send({ name: 'Kış', percent: 90, startsAt: new Date(now - 3600_000).toISOString(), endsAt: new Date(now + 86_400_000).toISOString(), programIds: [programId] }).expect(200);
    const again = (await h.http().get('/api/v1/public/promotions').expect(200)).body.data as typeof promos;
    expect(again.find((p) => p.id === id)?.programs).toEqual([expect.objectContaining({ amountMinor: 10_000, earlyBird: false })]);
    await h.http().delete(`/api/v1/admin/pricing-rules/${id}`).set(auth(admin)).expect(204);
  });
});
