/**
 * Hakkımızda page (ADR-051), built from CMS blocks so editors can change every line in the admin.
 * The copy comes from the Cozomia design files (_html): positioning, the five-verb method and the
 * three divisions. No company facts (dates, numbers, team) are invented.
 *
 * Replaces the starter "[İçerik eklenecek]" draft and publishes it — only while that placeholder
 * is still the page's content, so a page already written in the admin is never overwritten.
 */
import { type DbClient } from './index.js';

type Block = { type: string; data: Record<string, unknown> };

const SLUG = 'hakkimizda';
const PLACEHOLDER = '[İçerik eklenecek]';
const SEO = 'Cozomia dijitalleşmeyi bir yöntem olarak ele alır: dijital ürünler geliştirir (Labs), bireylere dönemsel eğitimler sunar (Academy), kurumlara eğitim ve danışmanlık verir (Business).';

const t = (text: string) => ({ type: 'text', text });
const p = (text: string) => ({ type: 'paragraph', content: [t(text)] });

export const ABOUT_BLOCKS: Block[] = [
  {
    type: 'HERO',
    data: {
      eyebrow: 'Hakkımızda',
      title: 'Dijitalleşmeyi|*bir yöntem*|olarak ele alırız.',
      lead: 'Cozomia dijital ürünler geliştirir, bireylere dönemsel eğitimler sunar, kurumlara eğitim ve danışmanlık verir. Üçünde de aynı yöntemle çalışırız: anlamak, tasarlamak, üretmek.',
      layout: 'orbit',
      visualLabels: 'Anlamak, Tasarlamak, Üretmek',
      sideLabel: 'Cozomia — Hakkımızda',
      primaryCta: { label: 'Bize yazın', href: '#iletisim' },
      secondaryCta: { label: 'Yöntemimiz', href: '#yontem' },
    },
  },
  {
    type: 'RICH_TEXT',
    data: {
      eyebrow: 'Biz kimiz',
      heading: 'Veri, tasarım ve görselleştirmenin *kesiştiği yerde.*',
      background: 'plain',
      body: {
        type: 'doc',
        content: [
          p('Cozomia; veri analizi, görselleştirme ve tasarımı tek bir çatı altında buluşturur. Bir uygulama geliştirirken, bir eğitim programı hazırlarken ya da bir kurumla dönüşüm sürecini yürütürken aynı soruyla başlarız: neyi, kim için ve neden yapıyoruz?'),
          p('Labs’ta ürün geliştirirken öğrendiklerimizi Academy’de eğitime, Academy’de gördüklerimizi Business’ta kurumlara taşırız. Böylece anlattığımız yöntemler, önce kendi ürünlerimizde sınanmış olur.'),
        ],
      },
    },
  },
  { type: 'MARQUEE', data: { items: 'Dijitalleşin, Analiz edin, Anlayın, Tasarlayın, Görselleştirin' } },
  {
    type: 'METHOD',
    data: {
      eyebrow: 'Yöntem',
      anchor: 'yontem',
      background: 'wash',
      heading: 'Beş fiil,|*tek yöntem.*',
      intro: 'Her ürünü, eğitimi ve danışmanlık sürecini aynı beş adımla kurarız. Sıra değişebilir; adımlar değişmez.',
      items: [
        { word: 'Dijitalleşin', text: 'Süreçlerinizi, verinizi ve araçlarınızı dijital zemine taşıyın.' },
        { word: 'Analiz edin', text: 'Veriyi toplayın, ölçün, örüntüleri görünür kılın.' },
        { word: 'Anlayın', text: 'Kullanıcıyı, bağlamı ve ihtiyacı derinlemesine kavrayın.' },
        { word: 'Tasarlayın', text: 'Çözümü insan odaklı ve sınanabilir biçimde kurgulayın.' },
        { word: 'Görselleştirin', text: 'Bulguları ve fikirleri herkesin okuyabileceği bir dile çevirin.' },
      ],
    },
  },
  {
    type: 'FEATURE_CARDS',
    data: {
      eyebrow: 'Üç bölüm',
      anchor: 'bolumler',
      background: 'plain',
      heading: 'Üretir, öğretir, *dönüştürürüz.*',
      columns: '3',
      items: [
        { tag: 'Ürün', icon: 'flask', tone: 'dark', span: 'auto', title: 'Cozomia *Labs*', text: 'Dijital ürünler, SaaS uygulamaları, oyunlar ve araçlar geliştirdiğimiz ürün atölyesi.', tags: 'SaaS, Oyun, Araçlar', href: '/labs-projeleri', linkLabel: 'Labs projelerini gör' },
        { tag: 'Bireysel', icon: 'academy', tone: 'red', span: 'auto', title: 'Cozomia *Academy*', text: 'Dönemsel, uygulamalı ve hibrit formatta bireysel eğitimler.', href: '/egitimler', linkLabel: 'Açık eğitimleri gör' },
        { tag: 'Kurumsal', icon: 'business', tone: 'light', span: 'auto', title: 'Cozomia *Business*', text: 'Kurumsal eğitim kataloğu ve dijital dönüşüm danışmanlığı.', href: '/kurumsal-katalog', linkLabel: 'Kurumsal kataloğu incele' },
      ],
    },
  },
  {
    type: 'FEATURE_LIST',
    data: {
      eyebrow: 'Nasıl çalışırız',
      background: 'wash',
      heading: 'Uygulayarak öğrenir, *ölçerek* büyütürüz.',
      lead: 'Ürünlerimizde, eğitimlerimizde ve kurumsal çalışmalarımızda aynı dört ilkeye bağlı kalırız.',
      items: [
        { icon: 'pen', title: 'Uygulamalı öğrenme', text: 'Eğitimlerimiz dönemsel, uygulamalı ve hibrit formatta: katılımcılar her bölümde kendi işleri üzerinde çalışır.' },
        { icon: 'mind', title: 'İnsan odaklı tasarım', text: 'Çözümü kullanıcıyı, bağlamı ve ihtiyacı anladıktan sonra, sınanabilir biçimde kurgularız.' },
        { icon: 'target', title: 'Ölçülebilir gelişim', text: 'Kurumlarla çalışırken önce ekibin dijital yetkinliğini ölçer, programı bu ölçüme göre kurarız.' },
        { icon: 'layers', title: 'Herkesin okuyabileceği dil', text: 'Bulguları ve fikirleri; ekibin, yöneticinin ve kullanıcının aynı biçimde anlayacağı görsellere çeviririz.' },
      ],
    },
  },
  {
    type: 'CONTACT_FORM',
    data: {
      eyebrow: 'İletişim',
      anchor: 'iletisim',
      background: 'dark',
      heading: 'Birlikte *başlayalım.*',
      intro: 'Eğitimler, kurumsal programlar veya Labs ürünleri hakkında yazın; size dönüş yapalım.',
      formKey: 'contact',
    },
  },
];

/** Publishes the designed Hakkımızda page over the starter placeholder (idempotent). */
export async function seedAboutPage(db: DbClient): Promise<boolean> {
  const tr = await db.pageTranslation.findFirst({ where: { locale: 'tr', slug: SLUG, page: { deletedAt: null } }, include: { blocks: true, page: { select: { template: true } } } });
  if (!tr) return false;
  // Only the untouched starter page: its blocks (draft) and its live version, if any, still hold the placeholder.
  if (!JSON.stringify(tr.blocks.map((b) => b.data)).includes(PLACEHOLDER)) return false;
  if (tr.publishedRevisionId) {
    const live = await db.contentRevision.findUnique({ where: { id: tr.publishedRevisionId } });
    if (live && !JSON.stringify(live.snapshot).includes(PLACEHOLDER)) return false;
  }

  await db.$transaction(async (tx) => {
    await tx.pageBlock.deleteMany({ where: { translationId: tr.id } });
    await tx.pageBlock.createMany({ data: ABOUT_BLOCKS.map((b, position) => ({ translationId: tr.id, type: b.type, data: b.data as never, position })) });
    const snapshot = {
      title: tr.title,
      slug: tr.slug,
      template: tr.page.template,
      seoTitle: tr.seoTitle,
      seoDescription: SEO,
      ogImageId: tr.ogImageId,
      noindex: tr.noindex,
      blocks: ABOUT_BLOCKS.map((b) => ({ ...b, isVisible: true })),
    };
    const rev = await tx.contentRevision.create({ data: { entityType: 'PAGE', translationId: tr.id, locale: 'tr', kind: 'PUBLISH', snapshot: snapshot as never, note: 'Hakkımızda sayfası tasarımı (ADR-051)' } });
    await tx.pageTranslation.update({
      where: { id: tr.id },
      data: { seoDescription: SEO, publishedRevisionId: rev.id, publishedSlug: tr.slug, publishedAt: new Date(), status: 'PUBLISHED', hasUnpublishedChanges: false },
    });
  });
  return true;
}
