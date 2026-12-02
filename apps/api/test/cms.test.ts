import sharp from 'sharp';
import { seedAboutPage, seedLabsPages } from '@cozomia/database/seed';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, createUser, type Harness, mobileLogin } from './harness.js';

let h: Harness;
let editor: string; // CONTENT_MANAGER bearer
let crm: string; // CRM_MANAGER bearer
let student: string;
let admin: string;

const auth = (t: string) => ({ authorization: `Bearer ${t}` });

beforeAll(async () => {
  h = await createHarness();
  await createUser(h, 'editor@example.com', ['CONTENT_MANAGER']);
  await createUser(h, 'crm@example.com', ['CRM_MANAGER']);
  await createUser(h, 'student@example.com', ['STUDENT']);
  await createUser(h, 'admin@example.com', ['SUPER_ADMIN']);
  editor = `${(await mobileLogin(h, 'editor@example.com')).accessToken}`;
  crm = `${(await mobileLogin(h, 'crm@example.com')).accessToken}`;
  student = `${(await mobileLogin(h, 'student@example.com')).accessToken}`;
  admin = `${(await mobileLogin(h, 'admin@example.com')).accessToken}`;
});
afterAll(async () => {
  await h.close();
});

async function createPage(slug: string, heading = 'İlk başlık') {
  const res = await h
    .http()
    .post('/api/v1/cms/pages')
    .set(auth(editor))
    .send({ title: `Sayfa ${slug}`, slug, blocks: [{ type: 'CTA', data: { heading, cta: { label: 'Yaz', href: '/iletisim' } } }] })
    .expect(201);
  return res.body.data as { id: string };
}

describe('CMS permissions', () => {
  it('blocks anonymous and student access to the CMS', async () => {
    await h.http().get('/api/v1/cms/pages').expect(401);
    await h.http().get('/api/v1/cms/pages').set(auth(student)).expect(403);
    await h.http().post('/api/v1/cms/pages').set(auth(student)).send({ title: 'x', slug: 'x' }).expect(403);
  });

  it('separates content and CRM permissions', async () => {
    await h.http().get('/api/v1/cms/form-submissions').set(auth(editor)).expect(403);
    await h.http().get('/api/v1/cms/form-submissions').set(auth(crm)).expect(200);
    await h.http().post('/api/v1/cms/pages').set(auth(crm)).send({ title: 'x', slug: 'x' }).expect(403);
    // Content managers edit content but not site-wide settings.
    await h.http().put('/api/v1/cms/settings').set(auth(editor)).send({ siteName: 'X' }).expect(403);
  });
});

describe('Programme landing pages (ADR-040)', () => {
  it('renders a published page as the programme landing, validates the new sections and redirects the page path', async () => {
    const blocks = [
      { type: 'HERO', data: { title: 'Yazılımcı gibi *düşünmek.*', stats: [{ value: '{{baslangic}}', label: 'Tarih' }] } },
      { type: 'AGENDA', data: { eyebrow: 'Atölye akışı', anchor: 'akis', heading: 'Dört bölüm', items: [{ title: 'Isınma' }, { title: 'Parçala', text: 'Görevlere bölme' }] } },
      { type: 'MODULES', data: { items: [{ title: 'HTML ve CSS', meta: '4 sa · 1 canlı', tag: 'Yeni', text: 'Yerleşim' }] } },
      { type: 'ENROLL', data: { eyebrow: 'Kayıt', anchor: 'kayit', label: 'Atölye', items: [{ text: 'Canlı atölye' }, { text: 'Hediye şablon', gift: true }], relatedTitle: 'Tam program', relatedHref: '/egitimler/x' } },
    ];
    // Invalid section data is refused (agenda needs at least one item).
    await h.http().post('/api/v1/cms/pages').set(auth(editor)).send({ title: 'Bozuk', slug: 'bozuk-landing', blocks: [{ type: 'AGENDA', data: { items: [] } }] }).expect(422);
    const page = (await h.http().post('/api/v1/cms/pages').set(auth(editor)).send({ title: 'Landing', slug: 'atolye-landing', blocks }).expect(201)).body.data as { id: string };
    await h.http().post(`/api/v1/cms/pages/${page.id}/publish`).set(auth(editor)).send({}).expect(200);

    const program = (await h.http().post('/api/v1/admin/programs').set(auth(admin)).send({ title: 'Atölye', slug: 'atolye-x', status: 'PUBLISHED', kind: 'WORKSHOP', sku: 'ATL-X', landingPageId: page.id }).expect(201)).body.data as { id: string };
    const pub = await h.http().get('/api/v1/public/programs/atolye-x').expect(200);
    expect(pub.body.data.landing.blocks.map((b: { type: string }) => b.type)).toEqual(['HERO', 'AGENDA', 'MODULES', 'ENROLL']);
    expect(pub.body.data.landing.blocks[3].data).toMatchObject({ formKey: 'contact', showMeta: true, items: [{ text: 'Canlı atölye', gift: false }, { text: 'Hediye şablon', gift: true }] });

    // The page's own path now points to the programme.
    const asPage = await h.http().get('/api/v1/public/pages?slug=atolye-landing').expect(200);
    expect(asPage.body.data.programSlug).toBe('atolye-x');

    // One landing page per programme, never the home page.
    await h.http().post('/api/v1/admin/programs').set(auth(admin)).send({ title: 'Başka', slug: 'baska-x', sku: 'BSK-X', landingPageId: page.id }).expect(409);
    const home = await h.prisma.page.findFirstOrThrow({ where: { isHome: true } });
    await h.http().put(`/api/v1/admin/programs/${program.id}`).set(auth(admin)).send({ title: 'Atölye', slug: 'atolye-x', status: 'PUBLISHED', kind: 'WORKSHOP', sku: 'ATL-X', landingPageId: home.id }).expect(409);
  });
});

describe('Pages: draft → publish → edit → republish', () => {
  it('serves only published revisions', async () => {
    const page = await createPage('hakkinda-test');
    await h.http().get('/api/v1/public/pages?slug=hakkinda-test').expect(404);

    await h.http().post(`/api/v1/cms/pages/${page.id}/publish`).set(auth(editor)).send({}).expect(200);
    const live = await h.http().get('/api/v1/public/pages?slug=hakkinda-test').expect(200);
    expect(live.body.data.blocks[0].data.heading).toBe('İlk başlık');

    // Editing changes the working copy only.
    await h
      .http()
      .put(`/api/v1/cms/pages/${page.id}`)
      .set(auth(editor))
      .send({ title: 'Sayfa', slug: 'hakkinda-test', blocks: [{ type: 'CTA', data: { heading: 'Yeni başlık', cta: { label: 'Yaz', href: '/iletisim' } } }] })
      .expect(200);
    const still = await h.http().get('/api/v1/public/pages?slug=hakkinda-test').expect(200);
    expect(still.body.data.blocks[0].data.heading).toBe('İlk başlık');
    const admin_ = await h.http().get(`/api/v1/cms/pages/${page.id}`).set(auth(editor)).expect(200);
    expect(admin_.body.data.status).toBe('PUBLISHED');
    expect(admin_.body.data.hasUnpublishedChanges).toBe(true);

    await h.http().post(`/api/v1/cms/pages/${page.id}/publish`).set(auth(editor)).send({}).expect(200);
    const updated = await h.http().get('/api/v1/public/pages?slug=hakkinda-test').expect(200);
    expect(updated.body.data.blocks[0].data.heading).toBe('Yeni başlık');
  });

  it('creates a 301 redirect when a published slug changes', async () => {
    const page = await createPage('eski-adres');
    await h.http().post(`/api/v1/cms/pages/${page.id}/publish`).set(auth(editor)).send({}).expect(200);
    await h.http().put(`/api/v1/cms/pages/${page.id}`).set(auth(editor)).send({ title: 'T', slug: 'yeni-adres', blocks: [] }).expect(200);
    await h.http().post(`/api/v1/cms/pages/${page.id}/publish`).set(auth(editor)).send({}).expect(200);

    await h.http().get('/api/v1/public/pages?slug=eski-adres').expect(404);
    await h.http().get('/api/v1/public/pages?slug=yeni-adres').expect(200);
    const redirects = await h.http().get('/api/v1/public/redirects').expect(200);
    expect(redirects.body.data).toContainEqual({ fromPath: '/eski-adres', toPath: '/yeni-adres', statusCode: 301 });
  });

  it('schedules publication and goes live once due', async () => {
    const page = await createPage('zamanli');
    const publishAt = new Date(Date.now() + 3600_000).toISOString();
    const res = await h.http().post(`/api/v1/cms/pages/${page.id}/publish`).set(auth(editor)).send({ publishAt }).expect(200);
    expect(res.body.data.status).toBe('SCHEDULED');
    await h.http().get('/api/v1/public/pages?slug=zamanli').expect(404);

    // Time passes…
    await h.prisma.pageTranslation.updateMany({ where: { pageId: page.id }, data: { scheduledAt: new Date(Date.now() - 1000) } });
    await h.http().get('/api/v1/public/pages?slug=zamanli').expect(200);
    const after = await h.http().get(`/api/v1/cms/pages/${page.id}`).set(auth(editor)).expect(200);
    expect(after.body.data.status).toBe('PUBLISHED');
    expect(after.body.data.scheduledAt).toBeNull();
  });

  it('restores an earlier revision into the working copy', async () => {
    const page = await createPage('surumlu', 'Sürüm 1');
    await h.http().post(`/api/v1/cms/pages/${page.id}/publish`).set(auth(editor)).send({ note: 'v1' }).expect(200);
    await h.http().put(`/api/v1/cms/pages/${page.id}`).set(auth(editor)).send({ title: 'T', slug: 'surumlu', blocks: [{ type: 'CTA', data: { heading: 'Sürüm 2', cta: { label: 'a', href: '/b' } } }] }).expect(200);
    const detail = await h.http().get(`/api/v1/cms/pages/${page.id}`).set(auth(editor)).expect(200);
    const v1 = detail.body.data.revisions.find((r: { note: string }) => r.note === 'v1');
    const restored = await h.http().post(`/api/v1/cms/pages/${page.id}/revisions/${v1.id}/restore`).set(auth(editor)).expect(200);
    expect(restored.body.data.blocks[0].data.heading).toBe('Sürüm 1');
    expect(restored.body.data.revisions[0].kind).toBe('RESTORE_POINT');
  });

  it('validates slugs and block data', async () => {
    const reserved = await h.http().post('/api/v1/cms/pages').set(auth(editor)).send({ title: 'x', slug: 'yonetim' }).expect(422);
    expect(reserved.body.errors[0].path).toBe('slug');
    await createPage('ikiz');
    const dup = await h.http().post('/api/v1/cms/pages').set(auth(editor)).send({ title: 'x', slug: 'ikiz' }).expect(409);
    expect(dup.body.errors[0].path).toBe('slug');
    const bad = await h
      .http()
      .post('/api/v1/cms/pages')
      .set(auth(editor))
      .send({ title: 'x', slug: 'kotu-blok', blocks: [{ type: 'CTA', data: { heading: 'h', cta: { label: 'x', href: 'javascript:alert(1)' } } }] })
      .expect(422);
    expect(bad.body.errors.map((e: { path: string }) => e.path)).toContain('blocks.0.data.cta.href');
  });

  it('protects the home page and serves it at the empty slug', async () => {
    const home = await h.http().get('/api/v1/public/pages?slug=').expect(200);
    expect(home.body.data.isHome).toBe(true);
    expect(home.body.data.path).toBe('/');
    const list = await h.http().get('/api/v1/cms/pages?pageSize=50').set(auth(editor)).expect(200);
    const homeRow = list.body.data.find((p: { isHome: boolean }) => p.isHome);
    await h.http().post(`/api/v1/cms/pages/${homeRow.id}/unpublish`).set(auth(editor)).expect(409);
    await h.http().delete(`/api/v1/cms/pages/${homeRow.id}`).set(auth(editor)).expect(409);
  });
});

describe('Media library', () => {
  it('re-encodes images, strips metadata and creates variants', async () => {
    const png = await sharp({ create: { width: 2000, height: 1000, channels: 3, background: '#336699' } })
      .withMetadata({ exif: { IFD0: { Copyright: 'secret-location' } } })
      .jpeg()
      .toBuffer();
    const res = await h.http().post('/api/v1/cms/media').set(auth(editor)).attach('file', png, 'kapak.jpg').field('alt', 'Mavi kapak').expect(201);
    const m = res.body.data;
    expect(m.kind).toBe('IMAGE');
    expect(m.alt).toBe('Mavi kapak');
    expect(Object.keys(m.variants).sort()).toEqual(['lg', 'md', 'sm']);
    expect(m.variants.sm.width).toBe(640);

    const file = await h.http().get(new URL(m.url).pathname).expect(200);
    expect(file.headers['content-type']).toBe('image/jpeg');
    const meta = await sharp(file.body as Buffer).metadata();
    expect(meta.exif).toBeUndefined();
  });

  it('accepts PDFs and rejects other file types by content', async () => {
    await h.http().post('/api/v1/cms/media').set(auth(editor)).attach('file', Buffer.from('%PDF-1.7\n%test'), 'brosur.pdf').expect(201);
    const fake = await h.http().post('/api/v1/cms/media').set(auth(editor)).attach('file', Buffer.from('<svg onload=alert(1)>'), 'resim.png').expect(415);
    expect(fake.body.code).toBe('VALIDATION_FAILED');
    await h.http().post('/api/v1/cms/media').set(auth(student)).attach('file', Buffer.from('%PDF-1.7'), 'x.pdf').expect(403);
  });

  it('refuses to delete media used on a live page', async () => {
    const img = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#000' } }).png().toBuffer();
    const media = (await h.http().post('/api/v1/cms/media').set(auth(editor)).attach('file', img, 'x.png').expect(201)).body.data;
    const page = (
      await h
        .http()
        .post('/api/v1/cms/pages')
        .set(auth(editor))
        .send({ title: 'Görselli', slug: 'gorselli', blocks: [{ type: 'HERO', data: { title: 'H', mediaId: media.id, layout: 'split' } }] })
        .expect(201)
    ).body.data;
    await h.http().post(`/api/v1/cms/pages/${page.id}/publish`).set(auth(editor)).send({}).expect(200);
    const live = await h.http().get('/api/v1/public/pages?slug=gorselli').expect(200);
    expect(live.body.data.media[media.id].variants.sm.url).toContain('/media/files/');
    const del = await h.http().delete(`/api/v1/cms/media/${media.id}`).set(auth(editor)).expect(409);
    expect(del.body.title).toContain('Görselli');
  });
});

describe('Page export / import (ADR-052)', () => {
  const image = (color: string) => sharp({ create: { width: 800, height: 600, channels: 3, background: color } }).png().toBuffer();
  const importFile = (bundle: unknown, overwrite = false, token = editor) => {
    const req = h.http().post('/api/v1/cms/pages/import').set(auth(token)).attach('file', Buffer.from(JSON.stringify(bundle)), 'sayfa.json');
    return overwrite ? req.field('overwrite', 'true') : req;
  };

  it('exports the working copy with its images and imports it as a draft, re-using or uploading images', async () => {
    const up = await h.http().post('/api/v1/cms/media').set(auth(editor)).attach('file', await image('#aa3322'), 'kapak.png').field('alt', 'Kırmızı kapak').expect(201);
    const mediaId = up.body.data.id as string;
    const created = await h
      .http()
      .post('/api/v1/cms/pages')
      .set(auth(editor))
      .send({ title: 'Aktarım', slug: 'aktarim-kaynak', ogImageId: mediaId, blocks: [{ type: 'TEXT_IMAGE', data: { heading: 'Görselli', body: { type: 'doc', content: [] }, mediaId } }] })
      .expect(201);

    const exp = await h.http().get(`/api/v1/cms/pages/${created.body.data.id}/export`).set(auth(editor)).expect(200);
    expect(exp.headers['content-disposition']).toMatch(/attachment; filename="cozomia-sayfa-aktarim-kaynak-\d{4}-\d{2}-\d{2}\.json"/);
    const bundle = exp.body;
    expect(bundle).toMatchObject({ format: 'cozomia-page', version: 1, page: { slug: 'aktarim-kaynak', ogImageId: mediaId } });
    expect(bundle.media).toHaveLength(1);
    expect(bundle.media[0]).toMatchObject({ ref: mediaId, alt: 'Kırmızı kapak' });

    // Same environment: the identical image is re-used, the page arrives as a draft.
    const same = await importFile({ ...bundle, page: { ...bundle.page, slug: 'aktarim-kopya' } }).expect(200);
    expect(same.body.data).toMatchObject({ created: true, media: { uploaded: 0, reused: 1 } });
    const copy = await h.http().get(`/api/v1/cms/pages/${same.body.data.page.id}`).set(auth(editor)).expect(200);
    expect(copy.body.data.status).toBe('DRAFT');
    expect(copy.body.data.blocks[0].data.mediaId).toBe(mediaId);
    await h.http().get('/api/v1/public/pages?slug=aktarim-kopya').expect(404);

    // Another environment: an unknown image id is uploaded and every reference is rewritten.
    const ref = crypto.randomUUID();
    const other = {
      ...bundle,
      page: { ...bundle.page, slug: 'aktarim-baska-ortam', ogImageId: ref, blocks: [{ ...bundle.page.blocks[0], data: { ...bundle.page.blocks[0].data, mediaId: ref } }] },
      media: [{ ref, name: 'yesil.png', alt: 'Yeşil', caption: 'Alt yazı', focalX: 20, focalY: 80, data: (await image('#22aa55')).toString('base64') }],
    };
    const res = await importFile(other).expect(200);
    expect(res.body.data.media).toEqual({ uploaded: 1, reused: 0 });
    const page = (await h.http().get(`/api/v1/cms/pages/${res.body.data.page.id}`).set(auth(editor)).expect(200)).body.data;
    const newId = page.blocks[0].data.mediaId as string;
    expect(newId).not.toBe(ref);
    expect(page.ogImageId).toBe(newId);
    expect(page.media[newId]).toMatchObject({ alt: 'Yeşil', caption: 'Alt yazı', focalX: 20, focalY: 80 });
  });

  it('asks before replacing a page with the same slug and keeps the replaced draft as a restore point', async () => {
    const created = await h.http().post('/api/v1/cms/pages').set(auth(editor)).send({ title: 'Hedef', slug: 'aktarim-hedef', blocks: [{ type: 'CTA', data: { heading: 'Eski taslak', cta: { label: 'Yaz', href: '/iletisim' } } }] }).expect(201);
    const bundle = { format: 'cozomia-page', version: 1, page: { title: 'Hedef', slug: 'aktarim-hedef', blocks: [{ type: 'CTA', data: { heading: 'Yeni tasarım', cta: { label: 'Yaz', href: '/iletisim' } } }] }, media: [] };

    const conflict = await importFile(bundle).expect(409);
    expect(conflict.body.code).toBe('PAGE_EXISTS');

    const res = await importFile(bundle, true).expect(200);
    expect(res.body.data).toMatchObject({ created: false, page: { id: created.body.data.id } });
    const page = (await h.http().get(`/api/v1/cms/pages/${created.body.data.id}`).set(auth(editor)).expect(200)).body.data;
    expect(page.blocks[0].data.heading).toBe('Yeni tasarım');
    const point = page.revisions.find((r: { kind: string }) => r.kind === 'RESTORE_POINT');
    expect(point.note).toBe('İçe aktarma öncesi çalışma kopyası');
    await h.http().post(`/api/v1/cms/pages/${created.body.data.id}/revisions/${point.id}/restore`).set(auth(editor)).expect(200);
    const back = (await h.http().get(`/api/v1/cms/pages/${created.body.data.id}`).set(auth(editor)).expect(200)).body.data;
    expect(back.blocks[0].data.heading).toBe('Eski taslak');
  });

  it('rejects broken files, missing required images and users without content rights', async () => {
    const bad = await h.http().post('/api/v1/cms/pages/import').set(auth(editor)).attach('file', Buffer.from('not json'), 'x.json').expect(400);
    expect(bad.body.title ?? bad.body.detail).toMatch(/JSON/);
    const wrong = await importFile({ format: 'baska', version: 1, page: {}, media: [] }).expect(422);
    expect(JSON.stringify(wrong.body)).toContain('Cozomia sayfa');
    const orphan = await importFile({
      format: 'cozomia-page',
      version: 1,
      page: { title: 'Eksik', slug: 'aktarim-eksik', blocks: [{ type: 'TEXT_IMAGE', data: { body: { type: 'doc', content: [] }, mediaId: crypto.randomUUID() } }] },
      media: [],
    }).expect(422);
    expect(JSON.stringify(orphan.body)).toContain('1. blok');
    await importFile({ format: 'cozomia-page', version: 1, page: { title: 'X', slug: 'aktarim-x', blocks: [] }, media: [] }, false, student).expect(403);
    await importFile({ format: 'cozomia-page', version: 1, page: { title: 'X', slug: 'aktarim-x', blocks: [] }, media: [] }, false, crm).expect(403);
  });
});

describe('Sitemap', () => {
  it('lists published pages only', async () => {
    const sitemap = await h.http().get('/api/v1/public/sitemap').expect(200);
    const paths = sitemap.body.data.map((e: { path: string }) => e.path);
    expect(paths).toEqual(expect.arrayContaining(['/', '/iletisim']));
    expect(paths).not.toContain('/hizmetler'); // seeded as draft
    expect(paths.some((x: string) => x.startsWith('/blog'))).toBe(false);
  });
});

describe('Hakkımızda page (ADR-051)', () => {
  it('is published from blocks over the starter placeholder, and a re-seed keeps editor changes', async () => {
    const page = await h.http().get('/api/v1/public/pages?slug=hakkimizda').expect(200);
    const types = page.body.data.blocks.map((b: { type: string }) => b.type);
    expect(types).toEqual(['HERO', 'RICH_TEXT', 'MARQUEE', 'METHOD', 'FEATURE_CARDS', 'FEATURE_LIST', 'CONTACT_FORM']);
    expect(JSON.stringify(page.body.data)).not.toContain('[İçerik eklenecek]');

    // An editor's version is never replaced by the seed.
    const tr = await h.prisma.pageTranslation.findFirstOrThrow({ where: { slug: 'hakkimizda' } });
    await h.prisma.pageBlock.updateMany({ where: { translationId: tr.id, type: 'HERO' }, data: { data: { title: 'Editörün başlığı', layout: 'text' } } });
    expect(await seedAboutPage(h.prisma)).toBe(false);
    const hero = await h.prisma.pageBlock.findFirstOrThrow({ where: { translationId: tr.id, type: 'HERO' } });
    expect((hero.data as { title: string }).title).toBe('Editörün başlığı');
  });
});

describe('Labs projects (ADR-049)', () => {
  it('fills the LABS mega menu from projects marked “show in menu” and lists every project', async () => {
    type Col = { label: string; style: string; items: { label: string; href: string; description?: string | null }[] };
    const labsMenu = async () => {
      const site = await h.http().get('/api/v1/public/site').expect(200);
      return site.body.data.navigation.HEADER.find((i: { label: string }) => i.label === 'LABS') as { href: string; columns: Col[] };
    };
    const before = await labsMenu();
    expect(before.href).toBe('/labs-projeleri');
    expect(before.columns.map((c) => [c.label, c.style])).toEqual([
      ['Dijital ürünlerimiz', 'LABS_PRODUCT'],
      ['Eğitim teknolojilerimiz', 'LABS_EDTECH'],
    ]);
    expect(before.columns[1]!.items.map((x) => [x.label, x.href, x.description])).toEqual([
      ['DoInteractive', '/dointeractive', 'QR ile katılım, anonim soru, canlı yoklama'],
      ['BeyazTahta', '/beyaztahta', 'Çizerek anlatın, birlikte düşünün'],
      ['PersonaLoop', '/personaloop', 'Rol oyunu ve UX testi için yapay zekâ personaları'],
    ]);

    // A new project that is not shown in the menu: listed on the page, not in the menu.
    const created = await h
      .http()
      .post('/api/v1/cms/collections/labs_project')
      .set(auth(editor))
      .send({ kind: 'LABS_PROJECT', status: 'PUBLISHED', title: 'Quizler', summary: 'Sınıf içi hızlı testler', data: { category: 'EDTECH', href: '/quizler', showInMenu: false } })
      .expect(201);
    await h.http().post('/api/v1/cms/collections/labs_project').set(auth(editor)).send({ kind: 'LABS_PROJECT', title: 'Grupsuz', data: { href: '/x' } }).expect(422);
    const list = await h.http().get('/api/v1/public/collections/labs_project').expect(200);
    expect(list.body.data.map((x: { title: string }) => x.title)).toEqual(expect.arrayContaining(['inkwell', 'PERDOS', 'DoInteractive', 'BeyazTahta', 'Quizler']));
    expect((await labsMenu()).columns[1]!.items.map((x) => x.label)).toEqual(['DoInteractive', 'BeyazTahta', 'PersonaLoop']);

    // Marked for the menu: it appears in its group's column.
    const id = created.body.data.id as string;
    await h
      .http()
      .put(`/api/v1/cms/collection-items/${id}`)
      .set(auth(editor))
      .send({ kind: 'LABS_PROJECT', status: 'PUBLISHED', title: 'Quizler', data: { category: 'EDTECH', href: '/quizler', showInMenu: true } })
      .expect(200);
    expect((await labsMenu()).columns[1]!.items.map((x) => x.label)).toEqual(['DoInteractive', 'BeyazTahta', 'PersonaLoop', 'Quizler']);
  });
});

describe('Navigation, forms and consent', () => {
  it('omits links to unpublished pages from public navigation', async () => {
    const site = await h.http().get('/api/v1/public/site').expect(200);
    type Item = { label: string; href: string; columns?: { label: string; style?: string; items: { label: string; href: string; style: string }[] }[] };
    const header: Item[] = site.body.data.navigation.HEADER;
    // Hakkımızda is published by the seed (ADR-051); LABS and Eğitimler are mega menus (ADR-038).
    expect(header.map((i) => i.label)).toEqual(['Anasayfa', 'Hakkımızda', 'LABS', 'Eğitimler', 'İletişim']);
    expect(header.map((i) => i.href)).toEqual(['/', '/hakkimizda', '/labs-projeleri', '/egitimler', '/iletisim']);
    // Footer links to draft pages (SSS, policies) are hidden; the published KVKK notice stays.
    const footer: Item[] = site.body.data.navigation.FOOTER;
    expect(footer.map((i) => i.href)).toContain('/kvkk-aydinlatma-metni');
    expect(footer.map((i) => i.href)).not.toContain('/sss');
    const labs = header.find((i) => i.label === 'LABS')!;
    expect(labs.columns!.map((c) => c.label)).toEqual(['Dijital ürünlerimiz', 'Eğitim teknolojilerimiz']);
    expect(labs.columns![0]!.items.map((x) => [x.label, x.href, x.style])).toEqual([
      ['inkwell', '/inkwell', 'DEFAULT'],
      ['PERDOS', '/perdos', 'DEFAULT'],
    ]);
    // Eğitimler (ADR-039): soonest programme (automatic, kept without links), categories, corporate catalogue button.
    const edu = header.find((i) => i.label === 'Eğitimler')! as Item & { columns: { label: string; style: string; items: { label: string; href: string }[] }[] };
    expect(edu.columns.map((c) => [c.label, c.style])).toEqual([
      ['Yaklaşan eğitim', 'NEXT_PROGRAM'],
      ['Eğitim programları', 'LINKS'],
      ['Kurumsal', 'CTA'],
    ]);
    expect(edu.columns[1]!.items.map((x) => x.href)).toEqual(['/egitimler?tur=atolye', '/egitimler?tur=sertifikali', '/egitimler?tur=omur-boyu']);
    expect(edu.columns[2]!.items).toMatchObject([{ label: 'Kurumsal katalog', href: '/kurumsal-katalog' }]);
    expect(site.body.data.navigation.HEADER_CTA).toEqual([]);
    expect(site.body.data.settings.siteName).toBe('Cozomia');
  });

  it('saves a mega menu from the admin and validates its links', async () => {
    const labs = (await h.prisma.pageTranslation.findFirstOrThrow({ where: { slug: 'labs' } })).pageId;
    const mega = {
      items: [
        { label: 'LABS', pageId: labs, columns: [{ label: 'Yaklaşan', style: 'NEXT_PROGRAM', items: [] }, { label: 'Uygulamalar', items: [{ label: 'inkwell', url: '/inkwell', description: 'Yazı aracı' }, { label: 'Tümü', url: '/labs', style: 'MUTED' }] }] },
        { label: 'İletişim', url: '/iletisim' },
      ],
    };
    // A column link without a target and a plain item without a target are refused.
    await h.http().put('/api/v1/cms/navigation/header').set(auth(admin)).send({ items: [{ label: 'X', columns: [{ label: 'C', items: [{ label: 'boş' }] }] }] }).expect(422);
    await h.http().put('/api/v1/cms/navigation/header').set(auth(admin)).send({ items: [{ label: 'Hedefsiz' }] }).expect(422);
    const saved = await h.http().put('/api/v1/cms/navigation/header').set(auth(admin)).send(mega).expect(200);
    expect(saved.body.data[0].columns[0]).toMatchObject({ label: 'Yaklaşan', style: 'NEXT_PROGRAM', items: [] });
    expect(saved.body.data[0].columns[1].items[0]).toMatchObject({ label: 'inkwell', url: '/inkwell', description: 'Yazı aracı', style: 'DEFAULT' });
    expect(saved.body.data[1].columns).toEqual([]);
    const site = await h.http().get('/api/v1/public/site').expect(200);
    expect(site.body.data.navigation.HEADER[0]).toMatchObject({ label: 'LABS', href: '/labs', columns: [{ label: 'Yaklaşan', style: 'NEXT_PROGRAM', items: [] }, { label: 'Uygulamalar', href: null, style: 'LINKS' }] });
    expect(site.body.data.navigation.HEADER[1]).toEqual({ label: 'İletişim', href: '/iletisim', external: false, openInNewTab: false });
  });

  it('stores submissions, flags honeypot spam silently and notifies staff', async () => {
    await h
      .http()
      .put(`/api/v1/cms/forms/${(await h.prisma.formDefinition.findUniqueOrThrow({ where: { key: 'contact' } })).id}`)
      .set(auth(admin))
      .send({ title: 'Genel iletişim', successMessage: 'Teşekkürler!', notifyEmail: 'ekip@example.com', isActive: true })
      .expect(200);
    h.mail.outbox.length = 0;
    const body = { name: 'Ayşe Y', email: 'ayse@example.com', message: 'Kurumsal eğitim hakkında bilgi almak istiyorum.', privacyAck: true, phone: '0532 682 07 17' };

    const ok = await h.http().post('/api/v1/public/forms/contact/submissions').send(body).expect(201);
    expect(ok.body.data.message).toBe('Teşekkürler!');
    const spam = await h.http().post('/api/v1/public/forms/contact/submissions').send({ ...body, website: 'http://spam' }).expect(201);
    expect(spam.body).toEqual(ok.body);
    await h.jobs.drain();
    expect(h.mail.outbox.filter((m) => m.to === 'ekip@example.com')).toHaveLength(1);

    const list = await h.http().get('/api/v1/cms/form-submissions').set(auth(crm)).expect(200);
    expect(list.body.meta.total).toBe(1); // spam hidden by default
    const spamList = await h.http().get('/api/v1/cms/form-submissions?status=SPAM').set(auth(crm)).expect(200);
    expect(spamList.body.meta.total).toBe(1);
    await h.http().post('/api/v1/public/forms/olmayan/submissions').send(body).expect(404);
    await h.http().post('/api/v1/public/forms/contact/submissions').send({ ...body, privacyAck: false }).expect(422);
  });

  it('switches PersonaLoop texts still at the English defaults to Turkish, keeping edited ones', async () => {
    await h.prisma.formDefinition.update({
      where: { key: 'personaloop' },
      data: { title: 'PersonaLoop early access', successMessage: 'Kendi yazdığım mesaj.' },
    });
    const entry = await h.prisma.collectionItem.findFirstOrThrow({ where: { kind: 'LABS_PROJECT', title: 'PersonaLoop' } });
    await h.prisma.collectionItem.update({
      where: { id: entry.id },
      data: {
        summary: 'AI personas for roleplay training and synthetic user testing, in one platform.',
        data: { ...(entry.data as object), menuDescription: 'AI personas for roleplay and UX testing', badge: 'Beta' },
      },
    });
    await seedLabsPages(h.prisma);
    const form = await h.prisma.formDefinition.findUniqueOrThrow({ where: { key: 'personaloop' } });
    expect([form.title, form.successMessage]).toEqual(['PersonaLoop erken erişim', 'Kendi yazdığım mesaj.']);
    const after = await h.prisma.collectionItem.findUniqueOrThrow({ where: { id: entry.id } });
    expect(after.summary).toBe('Rol oyunu eğitimleri ve sentetik kullanıcı testleri için yapay zekâ personaları, tek platformda.');
    expect(after.data).toMatchObject({ menuDescription: 'Rol oyunu ve UX testi için yapay zekâ personaları', badge: 'Beta' });
    // Leave the seeded success message in place for the next test.
    await h.prisma.formDefinition.update({ where: { key: 'personaloop' }, data: { successMessage: 'Teşekkürler — PersonaLoop erken erişim listesindesiniz. İlk stüdyo teste açıldığında size yazacağız.' } });
  });

  it('stores early-access sign-ups without a phone, with the use case as the subject (ADR-050)', async () => {
    const base = { name: 'Ada Lovelace', email: 'Ada@Example.com', privacyAck: true };
    const bad = await h.http().post('/api/v1/public/forms/personaloop/early-access').send(base).expect(422);
    expect(JSON.stringify(bad.body)).toContain('Lütfen PersonaLoop’u en çok ne için kullanacağınızı seçin.');
    const ok = await h
      .http()
      .post('/api/v1/public/forms/personaloop/early-access')
      .send({ ...base, useCase: 'Rol oyunu ve mesleki eğitim', role: 'Eğitim yöneticisi', company: 'Analytical Engines', marketingConsent: true, pagePath: '/personaloop' })
      .expect(201);
    expect(ok.body.data.message).toContain('erken erişim listesindesiniz'); // seeded with the Labs pages
    const row = await h.prisma.formSubmission.findFirstOrThrow({ where: { form: { key: 'personaloop' } } });
    expect(row).toMatchObject({ email: 'ada@example.com', phone: null, subject: 'Rol oyunu ve mesleki eğitim', company: 'Analytical Engines', marketingConsent: true });
    expect(row.message).toContain('Rol / mesleki geçmiş: Eğitim yöneticisi');
  });

  it('records cookie consent choices', async () => {
    const consentId = crypto.randomUUID();
    await h.http().post('/api/v1/public/consents').send({ consentId, analytics: false, marketing: false, policyVersion: '2026-01' }).expect(201);
    const rows = await h.prisma.consentRecord.findMany({ where: { visitorId: consentId } });
    expect(rows.map((r) => [r.purpose, r.granted]).sort()).toEqual([
      ['ANALYTICS', false],
      ['MARKETING', false],
      ['NECESSARY', true],
    ]);
  });
});
