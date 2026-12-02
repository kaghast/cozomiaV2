import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, createUser, type Harness, mobileLogin, webLogin } from './harness.js';

let h: Harness;
let analyst: string;
let other: string;
let buyerId: string;

const auth = (t: string) => ({ authorization: `Bearer ${t}` });
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';

async function settle() {
  await h.jobs.drain();
}

const view = (path: string, extra: Record<string, unknown> = {}) => ({ id: crypto.randomUUID(), type: 'page_view', path, ts: new Date().toISOString(), title: 'x', ...extra });

beforeAll(async () => {
  h = await createHarness();
  await createUser(h, 'analist@example.com', ['ADMIN']);
  await createUser(h, 'ogrenci2@example.com');
  buyerId = (await createUser(h, 'alici@example.com')).id;
  analyst = (await mobileLogin(h, 'analist@example.com')).accessToken;
  other = (await mobileLogin(h, 'ogrenci2@example.com')).accessToken;
});
afterAll(async () => {
  await h.close();
});

describe('Ad traffic (ADR-059)', () => {
  const visitorId = crypto.randomUUID();
  const adSession = crypto.randomUUID();

  it('a Google Ads click without UTM tags is stored as google / cpc with its click id', async () => {
    await h
      .http()
      .post('/api/v1/collect')
      .set('user-agent', UA)
      .send({ visitorId, sessionId: adSession, consent: true, events: [view('/egitimler/ux-dedektifligi', { click: { type: 'gclid', id: 'Cj0KCQiA_test-123' } })] })
      .expect(202);
    // Tagged campaign with keyword; and an organic visit that must not count as an ad.
    await h
      .http()
      .post('/api/v1/collect')
      .set('user-agent', UA)
      .send({ visitorId: crypto.randomUUID(), sessionId: crypto.randomUUID(), consent: true, events: [view('/egitimler/ux-dedektifligi', { utm: { source: 'google', medium: 'cpc', campaign: 'ux-dedektifligi', term: 'ux eğitimi' } }), view('/egitimler')] })
      .expect(202);
    await h.http().post('/api/v1/collect').set('user-agent', UA).send({ visitorId: crypto.randomUUID(), sessionId: crypto.randomUUID(), consent: true, events: [view('/', { utm: { source: 'newsletter', medium: 'email' } })] }).expect(202);
    await h.http().post('/api/v1/collect').send({ visitorId, sessionId: adSession, consent: true, events: [view('/x', { click: { type: 'gclid', id: 'bad id!' } })] }).expect(422);
    await settle();
    const s = await h.prisma.visitorSession.findUniqueOrThrow({ where: { id: adSession } });
    expect(s).toMatchObject({ utmSource: 'google', utmMedium: 'cpc', utmCampaign: null, adClickType: 'gclid', adClickId: 'Cj0KCQiA_test-123', entryPath: '/egitimler/ux-dedektifligi' });
  });

  it('credits a later paid order to the last ad click of the buyer (30 days, last click)', async () => {
    // The visitor logs in on a later visit (identity linking), then pays.
    const { cookie } = await webLogin(h, 'alici@example.com');
    await h.http().post('/api/v1/collect').set('cookie', cookie).set('user-agent', UA).send({ visitorId, sessionId: crypto.randomUUID(), consent: true, events: [view('/hesabim')] }).expect(202);
    await settle();
    await h.prisma.order.create({
      data: { number: 'CZ-ADS-1', userId: buyerId, status: 'PAID', subtotalMinor: 250_000, taxMinor: 0, totalMinor: 250_000, billing: {}, consents: {}, expiresAt: new Date(Date.now() + 3600_000), paidAt: new Date() },
    });
    // An unpaid order is never credited.
    await h.prisma.order.create({ data: { number: 'CZ-ADS-2', userId: buyerId, subtotalMinor: 1000, taxMinor: 0, totalMinor: 1000, billing: {}, consents: {}, expiresAt: new Date(Date.now() + 3600_000) } });

    const from = new Date(Date.now() - 86400_000).toISOString();
    const to = new Date(Date.now() + 60_000).toISOString();
    await h.http().get(`/api/v1/analytics/ads?from=${from}&to=${to}`).set(auth(other)).expect(403);
    const r = (await h.http().get(`/api/v1/analytics/ads?from=${from}&to=${to}`).set(auth(analyst)).expect(200)).body.data;
    expect(r.totals).toMatchObject({ sessions: 2, visitors: 2, orders: 1, revenueMinor: 250_000 });
    expect(r.campaigns).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ source: 'google', medium: 'cpc', campaign: '(kampanya adı yok)', sessions: 1, orders: 1, revenueMinor: 250_000 }),
        expect.objectContaining({ source: 'google', medium: 'cpc', campaign: 'ux-dedektifligi', sessions: 1, orders: 0 }),
      ]),
    );
    expect(r.landings[0]).toMatchObject({ path: '/egitimler/ux-dedektifligi', sessions: 2, orders: 1 });
    expect(r.terms).toEqual([expect.objectContaining({ term: 'ux eğitimi', sessions: 1 })]);
    expect(r.orders).toEqual([expect.objectContaining({ number: 'CZ-ADS-1', totalMinor: 250_000, landingPath: '/egitimler/ux-dedektifligi' })]);

    // "All campaign links" also includes the newsletter visit.
    const all = (await h.http().get(`/api/v1/analytics/ads?from=${from}&to=${to}&scope=all`).set(auth(analyst)).expect(200)).body.data;
    expect(all.totals.sessions).toBe(3);
  });
});
