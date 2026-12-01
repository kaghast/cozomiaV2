/**
 * Navigation v2 (ADR-038): Anasayfa · Hakkımızda · LABS (mega) · Eğitimler (mega) · İletişim,
 * plus placeholder landing pages for the LABS products. Runs once per database (setting
 * `navigation.version`), so later edits made in Yönetim → Menüler are never overwritten.
 * Product copy is not invented: each landing page only says its page is being prepared.
 */
import { type DbClient } from './index.js';

const VERSION_KEY = 'navigation.version';
const VERSION = 4;

type Node = Record<string, unknown>;
const text = (t: string): Node => ({ type: 'text', text: t });
const p = (t: string): Node => ({ type: 'paragraph', content: [text(t)] });
const doc = (...content: Node[]) => ({ type: 'doc', content });

interface LandingSeed {
  slug: string;
  title: string;
  eyebrow: string;
  lead: string;
  /** Extra blocks after the hero (default: a "page in preparation" note). */
  extra?: { type: string; data: Record<string, unknown> }[];
}

const LANDINGS: LandingSeed[] = [
  {
    slug: 'labs',
    title: 'Cozomia Labs',
    eyebrow: 'Uygulamalar · Platformlar',
    lead: 'Cozomia Labs, kendi geliştirdiğimiz uygulama ve dijital platformların evi. Ürün sayfalarımız hazırlanıyor.',
  },
  { slug: 'inkwell', title: 'inkwell', eyebrow: 'Cozomia Apps', lead: 'inkwell tanıtım sayfası hazırlanıyor. Bilgi almak ve ilk kullanıcılar arasında yer almak için bize yazın.' },
  { slug: 'perdos', title: 'PERDOS', eyebrow: 'Cozomia Apps', lead: 'PERDOS tanıtım sayfası hazırlanıyor. Bilgi almak ve ilk kullanıcılar arasında yer almak için bize yazın.' },
  { slug: 'dointeractive', title: 'DoInteractive', eyebrow: 'Cozomia Labs', lead: 'DoInteractive tanıtım sayfası hazırlanıyor. Bilgi almak için bize yazın.' },
  { slug: 'beyaztahta', title: 'BeyazTahta', eyebrow: 'Cozomia Labs', lead: 'BeyazTahta tanıtım sayfası hazırlanıyor. Bilgi almak için bize yazın.' },
];

async function ensureLanding(db: DbClient, l: LandingSeed): Promise<string> {
  const existing = await db.pageTranslation.findFirst({ where: { locale: 'tr', slug: l.slug, page: { deletedAt: null } }, select: { pageId: true } });
  if (existing) return existing.pageId;
  const blocks = [
    {
      type: 'HERO',
      data: {
        eyebrow: l.eyebrow,
        title: l.title,
        lead: l.lead,
        layout: 'text',
        primaryCta: { label: 'İletişime geçin', href: '/iletisim' },
        ...(l.slug === 'labs' || l.extra ? {} : { secondaryCta: { label: 'Tüm Labs ürünleri', href: '/labs' } }),
      },
    },
    ...(l.extra ?? [{ type: 'RICH_TEXT', data: { body: doc(p('Bu sayfa yakında ürün tanıtımı, ekran görüntüleri ve kullanım senaryolarıyla güncellenecek.')) } }]),
  ];
  const page = await db.page.create({
    data: {
      template: 'LANDING',
      translations: { create: { locale: 'tr', title: l.title, slug: l.slug, blocks: { create: blocks.map((b, position) => ({ type: b.type, data: b.data as never, position })) } } },
    },
    include: { translations: true },
  });
  const t = page.translations[0]!;
  const snapshot = { title: l.title, slug: l.slug, template: 'LANDING', seoTitle: null, seoDescription: null, ogImageId: null, noindex: false, blocks: blocks.map((b) => ({ ...b, isVisible: true })) };
  const rev = await db.contentRevision.create({ data: { entityType: 'PAGE', translationId: t.id, locale: 'tr', kind: 'PUBLISH', snapshot: snapshot as never, note: 'Menü v2 kurulumu' } });
  await db.pageTranslation.update({
    where: { id: t.id },
    data: { publishedRevisionId: rev.id, publishedSlug: l.slug, publishedAt: new Date(), status: 'PUBLISHED', hasUnpublishedChanges: false },
  });
  return page.id;
}

type Target = { pageId: string | null; url: string | null };
interface Link extends Target {
  label: string;
  description?: string | null;
  style?: 'DEFAULT' | 'MUTED';
}
interface Column extends Target {
  label: string;
  items: Link[];
}
interface Top extends Target {
  label: string;
  columns?: Column[];
}

const CATALOG: LandingSeed = {
  slug: 'kurumsal-katalog',
  title: 'Kurumsal eğitim kataloğu',
  eyebrow: 'Kurumsal',
  lead: 'Ekibinize özel eğitim programları. Katalog sayfamız hazırlanıyor; ihtiyacınızı yazın, size uygun programları paylaşalım.',
  extra: [{ type: 'CONTACT_FORM', data: { heading: 'Katalog ve teklif isteyin', formKey: 'corporate-training' } }],
};

export async function seedNavigation(db: DbClient): Promise<void> {
  const done = await db.setting.findUnique({ where: { key: VERSION_KEY } });
  const current = typeof done?.value === 'number' ? done.value : 0;
  if (current < 2) await seedV2(db);
  if (current < 3) await seedV3(db);
  if (current < 4) await seedV4(db);
  await db.setting.upsert({ where: { key: VERSION_KEY }, create: { key: VERSION_KEY, value: VERSION }, update: { value: VERSION } });
}

/**
 * v3 (ADR-039): LABS columns renamed; Eğitimler becomes three columns — the soonest upcoming
 * programme (automatic), the three catalogue categories, and the corporate catalogue button.
 */
async function seedV3(db: DbClient) {
  const catalogPage = await ensureLanding(db, CATALOG);
  const menu = await db.navigationMenu.findUnique({ where: { key: 'HEADER' }, include: { items: true } });
  if (!menu) return;
  const rename: Record<string, string> = { 'Cozomia Apps': 'Dijital ürünlerimiz', Platformlar: 'Eğitim teknolojilerimiz' };
  for (const it of menu.items) if (it.parentId && rename[it.label]) await db.navigationItem.update({ where: { id: it.id }, data: { label: rename[it.label]! } });
  const edu = menu.items.find((i) => !i.parentId && i.label === 'Eğitimler');
  if (!edu) return;
  await db.$transaction(async (tx) => {
    await tx.navigationItem.deleteMany({ where: { parentId: edu.id } });
    const col = (label: string, position: number, style: string) =>
      tx.navigationItem.create({ data: { menuId: menu.id, parentId: edu.id, position, label, style }, select: { id: true } });
    const link = (parentId: string, position: number, data: { label: string; url?: string; pageId?: string; description?: string; style?: string }) =>
      tx.navigationItem.create({ data: { menuId: menu.id, parentId, position, label: data.label, url: data.url ?? null, pageId: data.pageId ?? null, description: data.description ?? null, style: data.style ?? 'DEFAULT' } });
    const next = await col('Yaklaşan eğitim', 0, 'NEXT_PROGRAM');
    await link(next.id, 0, { label: 'Tüm eğitimler', url: '/egitimler', style: 'MUTED' });
    const cats = await col('Eğitim programları', 1, 'LINKS');
    await link(cats.id, 0, { label: 'Kısa süreli uygulamalı atölyeler', url: '/egitimler?tur=atolye', description: 'Kısa sürede, uygulayarak öğrenin' });
    await link(cats.id, 1, { label: 'Sertifikalı uygulamalı eğitim programları', url: '/egitimler?tur=sertifikali', description: 'Dönemsel programlar, sertifikalı' });
    await link(cats.id, 2, { label: 'Ömür boyu eğitim programları', url: '/egitimler?tur=omur-boyu', description: 'Sürekli gelişim için' });
    const corp = await col('Kurumsal', 2, 'CTA');
    await link(corp.id, 0, { label: 'Kurumsal katalog', pageId: catalogPage, description: 'Ekibinize özel eğitim programlarımızı inceleyin.' });
  });
}

/** Fallback menu lines for products whose menu link had none (fresh databases). */
const LABS_DESCRIPTIONS: Record<string, string> = {
  DoInteractive: 'QR ile katılım, anonim soru, canlı yoklama',
  BeyazTahta: 'Çizerek anlatın, birlikte düşünün',
};

/**
 * v4 (ADR-049): Labs products become a collection (Koleksiyonlar → Labs projeleri). The products
 * linked in the two LABS columns are copied there (shown in the menu, same order), and the columns
 * switch to the automatic LABS_PRODUCT / LABS_EDTECH types. Their hand-made links (incl. the
 * “Uygulama Vitrini” and “Tüm Labs projeleri” shortcuts) are removed: the menu now ends with a
 * “Tüm Labs projeleri” link to /labs-projeleri.
 */
async function seedV4(db: DbClient) {
  const menu = await db.navigationMenu.findUnique({ where: { key: 'HEADER' }, include: { items: { orderBy: { position: 'asc' } } } });
  if (!menu) return;
  const top = menu.items.find((i) => !i.parentId && i.label.toLocaleUpperCase('tr-TR') === 'LABS');
  if (!top) return;
  const columns = menu.items.filter((i) => i.parentId === top.id);
  const category = (label: string, index: number) => (/eğitim/i.test(label) ? 'EDTECH' : /ürün|apps/i.test(label) ? 'PRODUCT' : index === 0 ? 'PRODUCT' : 'EDTECH');
  const pages = await db.pageTranslation.findMany({ where: { locale: 'tr', pageId: { in: menu.items.flatMap((i) => (i.pageId ? [i.pageId] : [])) } }, select: { pageId: true, slug: true } });
  const pathOf = (i: { pageId: string | null; url: string | null }) => (i.pageId ? (pages.find((x) => x.pageId === i.pageId)?.slug ?? null) : i.url)?.replace(/^(?!\/|https?:)/, '/') ?? null;
  let order = 0;
  for (const [index, col] of columns.entries()) {
    const kind = category(col.label, index);
    const links = menu.items.filter((i) => i.parentId === col.id && i.style !== 'MUTED');
    for (const l of links) {
      const href = pathOf(l);
      if (!href) continue;
      const exists = await db.collectionItem.findFirst({ where: { kind: 'LABS_PROJECT', title: l.label, deletedAt: null }, select: { id: true } });
      if (exists) continue;
      const description = l.description ?? LABS_DESCRIPTIONS[l.label] ?? null;
      await db.collectionItem.create({
        data: {
          kind: 'LABS_PROJECT',
          status: 'PUBLISHED',
          publishedAt: new Date(),
          title: l.label,
          summary: description,
          sortOrder: order++,
          data: { category: kind, href, showInMenu: true, ...(description ? { menuDescription: description } : {}) },
        },
      });
    }
    await db.$transaction([
      db.navigationItem.deleteMany({ where: { parentId: col.id } }),
      db.navigationItem.update({ where: { id: col.id }, data: { style: kind === 'PRODUCT' ? 'LABS_PRODUCT' : 'LABS_EDTECH' } }),
    ]);
  }
}

async function seedV2(db: DbClient) {
  const pageIds = new Map<string, string>();
  for (const l of LANDINGS) pageIds.set(l.slug, await ensureLanding(db, l));
  const pageBySlug = async (slug: string) =>
    (await db.pageTranslation.findFirst({ where: { locale: 'tr', slug, page: { deletedAt: null } }, select: { pageId: true } }))?.pageId ?? null;
  const page = (id: string | null): Target => ({ pageId: id, url: null });
  const url = (u: string): Target => ({ pageId: null, url: u });

  const home = await pageBySlug('ana-sayfa');
  const about = await pageBySlug('hakkimizda');
  const contact = await pageBySlug('iletisim');
  const corporate = await pageBySlug('kurumsal-egitim');
  const programs = await db.program.findMany({ where: { status: 'PUBLISHED' }, orderBy: { createdAt: 'asc' }, take: 5, select: { title: true, slug: true, summary: true } });

  const header: Top[] = [
    { label: 'Anasayfa', ...(home ? page(home) : url('/')) },
    ...(about ? [{ label: 'Hakkımızda', ...page(about) }] : []),
    {
      label: 'LABS',
      ...page(pageIds.get('labs')!),
      columns: [
        {
          label: 'Cozomia Apps',
          pageId: null,
          url: null,
          items: [
            { label: 'inkwell', ...page(pageIds.get('inkwell')!) },
            { label: 'PERDOS', ...page(pageIds.get('perdos')!) },
            { label: 'Uygulama Vitrini', ...page(pageIds.get('labs')!), style: 'MUTED' },
          ],
        },
        {
          label: 'Platformlar',
          pageId: null,
          url: null,
          items: [
            { label: 'DoInteractive', ...page(pageIds.get('dointeractive')!) },
            { label: 'BeyazTahta', ...page(pageIds.get('beyaztahta')!) },
            { label: 'Tüm Labs projeleri', ...url('/projeler'), style: 'MUTED' },
          ],
        },
      ],
    },
    {
      label: 'Eğitimler',
      ...url('/egitimler'),
      columns: [
        {
          label: 'Eğitim programları',
          pageId: null,
          url: null,
          items: [
            ...programs.map((pr) => ({ label: pr.title.slice(0, 80), ...url(`/egitimler/${pr.slug}`), description: pr.summary?.slice(0, 160) ?? null })),
            { label: 'Tüm eğitimler', ...url('/egitimler'), style: 'MUTED' as const },
          ],
        },
        {
          label: 'Kurumsal',
          pageId: null,
          url: null,
          items: [
            ...(corporate ? [{ label: 'Kurumsal eğitim', ...page(corporate), description: 'Ekibinize özel programlar' }] : []),
            { label: 'Etkinlikler', ...url('/etkinlikler'), description: 'Atölyeler, buluşmalar ve webinarlar' },
            { label: 'Teklif isteyin', ...(contact ? page(contact) : url('/iletisim')), style: 'MUTED' },
          ],
        },
      ],
    },
    { label: 'İletişim', ...(contact ? page(contact) : url('/iletisim')) },
  ];

  await db.$transaction(async (tx) => {
    const menu = await tx.navigationMenu.upsert({ where: { key: 'HEADER' }, create: { key: 'HEADER' }, update: {} });
    await tx.navigationItem.deleteMany({ where: { menuId: menu.id } });
    const row = (i: Target & { label: string; description?: string | null; style?: string }, position: number, parentId: string | null) =>
      tx.navigationItem.create({
        data: { menuId: menu.id, position, parentId, label: i.label, pageId: i.pageId, url: i.url || null, description: i.description ?? null, style: i.style ?? 'DEFAULT' },
        select: { id: true },
      });
    for (const [ti, top] of header.entries()) {
      const t = await row(top, ti, null);
      for (const [ci, col] of (top.columns ?? []).entries()) {
        const c = await row(col, ci, t.id);
        for (const [li, link] of col.items.entries()) await row(link, li, c.id);
      }
    }
    // Header buttons are replaced by the cart + sign-in/sign-up group (ADR-038).
    const cta = await tx.navigationMenu.findUnique({ where: { key: 'HEADER_CTA' } });
    if (cta) await tx.navigationItem.deleteMany({ where: { menuId: cta.id } });
  });
}
