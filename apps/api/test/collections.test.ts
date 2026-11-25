import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, createUser, type Harness, mobileLogin } from './harness.js';

let h: Harness;
let content: string;
let support: string;
const auth = (t: string) => ({ authorization: `Bearer ${t}` });
const INTERNAL = 'internal-token-internal-token-internal-token';

beforeAll(async () => {
  process.env.INTERNAL_API_TOKEN = INTERNAL;
  h = await createHarness();
  await createUser(h, 'content@example.com', ['CONTENT_MANAGER']);
  await createUser(h, 'support@example.com', ['SUPPORT_AGENT']);
  content = (await mobileLogin(h, 'content@example.com')).accessToken;
  support = (await mobileLogin(h, 'support@example.com')).accessToken;
});
afterAll(async () => {
  delete process.env.INTERNAL_API_TOKEN;
  await h.close();
});

describe('CMS collections', () => {
  it('validates kind-specific fields and requires slugs only for kinds with pages', async () => {
    await h.http().post('/api/v1/cms/collections/faq').set(auth(support)).send({ title: 'S?', data: { answer: 'C' } }).expect(403);
    const bad = await h.http().post('/api/v1/cms/collections/faq').set(auth(content)).send({ title: 'Soru?', data: {} }).expect(422);
    expect(bad.body.errors.map((e: { path: string }) => e.path)).toContain('data.answer');
    const noSlug = await h.http().post('/api/v1/cms/collections/project').set(auth(content)).send({ title: 'Proje', data: {} }).expect(422);
    expect(noSlug.body.errors.map((e: { path: string }) => e.path)).toContain('slug');
    const noConsent = await h.http().post('/api/v1/cms/collections/testimonial').set(auth(content)).send({ title: 'Ece', data: { quote: 'Harika' } }).expect(422);
    expect(noConsent.body.errors.map((e: { path: string }) => e.path)).toContain('data.consentConfirmed');
    await h.http().post('/api/v1/cms/collections/unknown').set(auth(content)).send({ title: 'x', data: {} }).expect(404);
  });

  it('publishes FAQs in manual order, filtered by group, drafts hidden', async () => {
    const mk = (title: string, group: string, status = 'PUBLISHED') =>
      h.http().post('/api/v1/cms/collections/faq').set(auth(content)).send({ title, group, status, data: { answer: `${title} cevap` } }).expect(201).then((r) => r.body.data.id as string);
    const a = await mk('Ücret?', 'Ödeme');
    const b = await mk('Sertifika?', 'Eğitim');
    const c = await mk('Taksit?', 'Ödeme');
    await mk('Taslak?', 'Ödeme', 'DRAFT');
    await h.http().put('/api/v1/cms/collections/faq/order').set(auth(content)).send({ ids: [c, b, a] }).expect(200);

    const all = (await h.http().get('/api/v1/public/collections/faq').expect(200)).body.data;
    expect(all.map((x: { title: string }) => x.title)).toEqual(['Taksit?', 'Sertifika?', 'Ücret?']);
    const pay = (await h.http().get('/api/v1/public/collections/faq?group=ödeme').expect(200)).body.data;
    expect(pay.map((x: { title: string }) => x.title)).toEqual(['Taksit?', 'Ücret?']);
  });

  it('serves project and event pages by slug, upcoming events only in lists, and adds them to the sitemap', async () => {
    const project = (await h.http().post('/api/v1/cms/collections/project').set(auth(content)).send({ title: 'Belediye paneli', slug: 'belediye-paneli', status: 'PUBLISHED', summary: 'Açık veri', data: { client: 'Belediye', year: '2026' } }).expect(201)).body.data;
    expect(project.data.gallery).toEqual([]);
    const one = (await h.http().get('/api/v1/public/collections/project/belediye-paneli').expect(200)).body.data;
    expect(one).toMatchObject({ title: 'Belediye paneli', path: '/projeler/belediye-paneli', data: { client: 'Belediye' } });
    await h.http().post('/api/v1/cms/collections/project').set(auth(content)).send({ title: 'Kopya', slug: 'belediye-paneli', data: {} }).expect(409);

    const soon = new Date(Date.now() + 7 * 86400_000).toISOString();
    const past = new Date(Date.now() - 30 * 86400_000).toISOString();
    await h.http().post('/api/v1/cms/collections/event').set(auth(content)).send({ title: 'Gelecek atölye', slug: 'gelecek', status: 'PUBLISHED', data: { startsAt: soon, isOnline: true } }).expect(201);
    await h.http().post('/api/v1/cms/collections/event').set(auth(content)).send({ title: 'Geçmiş atölye', slug: 'gecmis', status: 'PUBLISHED', data: { startsAt: past } }).expect(201);
    const bad = await h.http().post('/api/v1/cms/collections/event').set(auth(content)).send({ title: 'Ters', slug: 'ters', data: { startsAt: soon, endsAt: past } }).expect(422);
    expect(bad.body.errors.map((e: { path: string }) => e.path)).toContain('data.endsAt');
    const events = (await h.http().get('/api/v1/public/collections/event').expect(200)).body.data;
    expect(events.map((e: { slug: string }) => e.slug)).toEqual(['gelecek']);
    await h.http().get('/api/v1/public/collections/event/gecmis').expect(200); // past events keep their page

    const sitemap = (await h.http().get('/api/v1/public/sitemap').expect(200)).body.data.map((e: { path: string }) => e.path);
    expect(sitemap).toEqual(expect.arrayContaining(['/projeler/belediye-paneli', '/etkinlikler/gelecek', '/etkinlikler/gecmis']));
  });

  it('hides testimonial consent flags from the public and blocks deleting media in use', async () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64');
    const media = (await h.http().post('/api/v1/cms/media').set(auth(content)).attach('file', png, 'yuz.png').expect(201)).body.data;
    const t = (await h.http().post('/api/v1/cms/collections/testimonial').set(auth(content)).send({ title: 'Ece Yıldız', status: 'PUBLISHED', coverMediaId: media.id, data: { quote: 'Çok faydalı', role: 'Katılımcı', consentConfirmed: true } }).expect(201)).body.data;
    const pub = (await h.http().get('/api/v1/public/collections/testimonial').expect(200)).body.data[0];
    expect(pub.data).toEqual({ quote: 'Çok faydalı', role: 'Katılımcı' });
    expect(pub.cover.id).toBe(media.id);
    const del = await h.http().delete(`/api/v1/cms/media/${media.id}`).set(auth(content)).expect(409);
    expect(del.body.title).toContain('Koleksiyon: Ece Yıldız');
    await h.http().delete(`/api/v1/cms/collection-items/${t.id}`).set(auth(content)).expect(200);
    expect((await h.http().get('/api/v1/public/collections/testimonial').expect(200)).body.data).toEqual([]);
  });
});

describe('Media folders and focal point', () => {
  it('files media into folders and stores a focal point', async () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64');
    const folder = (await h.http().post('/api/v1/cms/media/folders').set(auth(content)).send({ name: 'Projeler' }).expect(201)).body.data;
    const m = (await h.http().post('/api/v1/cms/media').set(auth(content)).field('folderId', folder.id).attach('file', png, 'a.png').expect(201)).body.data;
    expect(m).toMatchObject({ folderId: folder.id, focalX: 50, focalY: 50 });
    const upd = (await h.http().patch(`/api/v1/cms/media/${m.id}`).set(auth(content)).send({ focalX: 20, focalY: 80 }).expect(200)).body.data;
    expect(upd).toMatchObject({ focalX: 20, focalY: 80 });
    await h.http().patch(`/api/v1/cms/media/${m.id}`).set(auth(content)).send({ focalX: 120 }).expect(422);

    const inFolder = (await h.http().get(`/api/v1/cms/media?folder=${folder.id}`).set(auth(content)).expect(200)).body.data;
    expect(inFolder.map((x: { id: string }) => x.id)).toEqual([m.id]);
    const folders = (await h.http().get('/api/v1/cms/media/folders').set(auth(content)).expect(200)).body.data;
    expect(folders).toEqual([{ id: folder.id, name: 'Projeler', count: 1 }]);
    await h.http().delete(`/api/v1/cms/media/folders/${folder.id}`).set(auth(content)).expect(200);
    expect((await h.http().get(`/api/v1/cms/media/${m.id}`).set(auth(content)).expect(200)).body.data.folderId).toBeNull();
  });
});

describe('Redirect hit counting', () => {
  it('accepts batched hits only from the web server', async () => {
    const admin = await createUser(h, 'seo@example.com', ['ADMIN']);
    void admin;
    const seo = (await mobileLogin(h, 'seo@example.com')).accessToken;
    await h.http().post('/api/v1/cms/redirects').set(auth(seo)).send({ fromPath: '/eski-sayfa', toPath: '/iletisim', statusCode: 301 }).expect(201);
    await h.http().post('/api/v1/public/redirects/hits').send({ hits: [{ fromPath: '/eski-sayfa', count: 3 }] }).expect(403);
    await h.http().post('/api/v1/public/redirects/hits').set('x-internal-token', INTERNAL).send({ hits: [{ fromPath: '/eski-sayfa', count: 3 }, { fromPath: '/yok', count: 1 }] }).expect(202);
    const row = await h.prisma.redirect.findUniqueOrThrow({ where: { fromPath: '/eski-sayfa' } });
    expect(row.hitCount).toBe(3);
    expect(row.lastHitAt).not.toBeNull();
  });
});
