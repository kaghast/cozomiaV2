/**
 * Starter CMS content (runs only when no pages exist). Real company copy is not invented:
 * pages other than home, contact and the (draft-marked) KVKK notice are created as DRAFTS
 * with visible "[İçerik eklenecek]" placeholders for editors to fill in.
 */
import { type DbClient } from './index.js';

type Node = Record<string, unknown>;
const text = (t: string, marks?: Node[]): Node => ({ type: 'text', text: t, ...(marks ? { marks } : {}) });
const p = (...content: (string | Node)[]): Node => ({ type: 'paragraph', content: content.map((c) => (typeof c === 'string' ? text(c) : c)) });
const h = (level: 2 | 3, t: string): Node => ({ type: 'heading', attrs: { level }, content: [text(t)] });
const ul = (...items: string[]): Node => ({ type: 'bulletList', content: items.map((i) => ({ type: 'listItem', content: [p(i)] })) });
const doc = (...content: Node[]) => ({ type: 'doc', content });
const placeholder = (what: string) => doc(p(`[İçerik eklenecek] ${what}`));

interface SeedBlock {
  type: string;
  data: Record<string, unknown>;
}
interface SeedPage {
  title: string;
  slug: string;
  template?: 'DEFAULT' | 'LANDING' | 'LEGAL';
  isHome?: boolean;
  publish: boolean;
  seoDescription?: string;
  blocks: SeedBlock[];
}

const PAGES: SeedPage[] = [
  {
    title: 'Ana sayfa',
    slug: 'ana-sayfa',
    template: 'LANDING',
    isHome: true,
    publish: true,
    seoDescription: 'Veri analizi, görselleştirme, tasarım eğitimi ve kurumsal danışmanlık.',
    blocks: [
      {
        type: 'HERO',
        data: {
          eyebrow: 'Veri, tasarım ve görselleştirme üzerine eğitim ve danışmanlık',
          title: 'Cozomia',
          lead: 'Veri analizi, görselleştirme, tasarım eğitimi ve kurumsal danışmanlık için yeni dijital platformumuz hazırlanıyor.',
          layout: 'text',
          primaryCta: { label: 'İletişime geçin', href: '/iletisim' },
          secondaryCta: { label: 'Eğitimler', href: '/egitimler' },
        },
      },
      {
        type: 'RICH_TEXT',
        data: {
          body: doc(p('Web sitemizin içerikleri yakında yayında olacak. Kurumsal eğitim ve danışmanlık talepleriniz için iletişim formunu kullanabilirsiniz.')),
        },
      },
      { type: 'POST_LIST', data: { heading: 'Son yazılar', limit: '3' } },
    ],
  },
  {
    title: 'İletişim',
    slug: 'iletisim',
    publish: true,
    seoDescription: 'Cozomia ile iletişime geçin.',
    blocks: [
      { type: 'HERO', data: { title: 'İletişim', lead: 'Eğitim, atölye ve kurumsal danışmanlık talepleriniz için bize yazın.', layout: 'text' } },
      { type: 'CONTACT_FORM', data: { formKey: 'contact' } },
    ],
  },
  {
    title: 'KVKK Aydınlatma Metni',
    slug: 'kvkk-aydinlatma-metni',
    template: 'LEGAL',
    publish: true,
    blocks: [
      {
        type: 'RICH_TEXT',
        data: {
          body: doc(
            p(text('Taslak metin — hukuki inceleme bekliyor. ', [{ type: 'bold' }]), 'Köşeli parantez içindeki bilgiler tamamlanmalı ve metin yayın öncesinde hukuk danışmanı tarafından onaylanmalıdır.'),
            p('Sürüm: 2026-01 (taslak)'),
            h(2, '1. Veri sorumlusu'),
            p('6698 sayılı Kişisel Verilerin Korunması Kanunu ("KVKK") uyarınca veri sorumlusu [şirket unvanı], [adres], [MERSİS no] ("Cozomia")\'dır. İletişim: [kvkk e-posta adresi].'),
            h(2, '2. İşlenen kişisel veriler ve amaçlar'),
            ul(
              'Kimlik ve iletişim verileri (ad, soyad, e-posta, telefon): hesabın oluşturulması ve yönetimi, eğitim hizmetlerinin sunulması, sizinle iletişim.',
              'Müşteri işlem verileri (kayıt, sipariş, ödeme sonucu): sözleşmenin kurulması ve ifası, yasal yükümlülükler.',
              'İşlem güvenliği verileri (oturum kayıtları, maskelenmiş IP özetleri): bilgi güvenliğinin sağlanması.',
              'Pazarlama: yalnızca ayrıca açık rıza vermeniz halinde, eğitim ve etkinlik duyuruları.',
            ),
            h(2, '3. Hukuki sebepler'),
            p('KVKK m.5/2 (c) sözleşmenin kurulması ve ifası, (ç) hukuki yükümlülük, (f) meşru menfaat; pazarlama iletişimi için m.5/1 açık rıza. [Hukuk danışmanı tarafından teyit edilecektir.]'),
            h(2, '4. Aktarım'),
            p('Veriler; barındırma, e-posta gönderimi ve ödeme hizmeti sağlayıcılarına, hizmetin gerektirdiği ölçüde aktarılabilir. Yurt dışına aktarım yapılması halinde KVKK m.9 kapsamındaki güvencelere uyulur. [Sağlayıcılar ve ülkeleri listelenecektir.]'),
            h(2, '5. Toplama yöntemi'),
            p('Veriler, web sitesi ve mobil uygulama formları aracılığıyla elektronik ortamda toplanır.'),
            h(2, '6. Haklarınız'),
            p('KVKK m.11 kapsamında verilerinizin işlenip işlenmediğini öğrenme, bilgi talep etme, düzeltilmesini veya silinmesini isteme ve diğer haklarınızı [başvuru kanalı] üzerinden kullanabilirsiniz. Başvurular en geç 30 gün içinde sonuçlandırılır.'),
          ),
        },
      },
    ],
  },
  { title: 'Hakkımızda', slug: 'hakkimizda', publish: false, blocks: [{ type: 'HERO', data: { title: 'Hakkımızda', layout: 'text' } }, { type: 'RICH_TEXT', data: { body: placeholder('Cozomia\'nın hikâyesi, misyonu ve ekibi.') } }] },
  { title: 'Hizmetler', slug: 'hizmetler', publish: false, blocks: [{ type: 'HERO', data: { title: 'Hizmetler', layout: 'text' } }, { type: 'RICH_TEXT', data: { body: placeholder('Veri analizi, görselleştirme, UX/UI ve danışmanlık hizmetleri.') } }] },
  {
    title: 'Kurumsal eğitim',
    slug: 'kurumsal-egitim',
    publish: false,
    blocks: [
      { type: 'HERO', data: { title: 'Kurumsal eğitim', layout: 'text' } },
      { type: 'RICH_TEXT', data: { body: placeholder('Kurumlara özel eğitim programlarının kapsamı ve süreci.') } },
      { type: 'CONTACT_FORM', data: { heading: 'Teklif isteyin', formKey: 'corporate-training' } },
    ],
  },
  { title: 'Sıkça sorulan sorular', slug: 'sss', publish: false, blocks: [{ type: 'FAQ', data: { heading: 'Sıkça sorulan sorular', items: [{ question: '[Soru eklenecek]', answer: '[Cevap eklenecek]' }] } }] },
  { title: 'Gizlilik politikası', slug: 'gizlilik-politikasi', template: 'LEGAL', publish: false, blocks: [{ type: 'RICH_TEXT', data: { body: placeholder('Hukuk danışmanı tarafından hazırlanacak gizlilik politikası.') } }] },
  { title: 'Çerez politikası', slug: 'cerez-politikasi', template: 'LEGAL', publish: false, blocks: [{ type: 'RICH_TEXT', data: { body: placeholder('Kullanılan çerezler (zorunlu: oturum, güvenlik, çerez tercihi) ve süreleri.') } }] },
  { title: 'Kullanım koşulları', slug: 'kullanim-kosullari', template: 'LEGAL', publish: false, blocks: [{ type: 'RICH_TEXT', data: { body: placeholder('Hukuk danışmanı tarafından hazırlanacak kullanım koşulları.') } }] },
  { title: 'Ön bilgilendirme formu', slug: 'on-bilgilendirme-formu', template: 'LEGAL', publish: false, blocks: [{ type: 'RICH_TEXT', data: { body: placeholder('Mesafeli Sözleşmeler Yönetmeliği kapsamında ön bilgilendirme formu (hukuk danışmanı hazırlayacak).') } }] },
  { title: 'Mesafeli satış sözleşmesi', slug: 'mesafeli-satis-sozlesmesi', template: 'LEGAL', publish: false, blocks: [{ type: 'RICH_TEXT', data: { body: placeholder('Mesafeli satış sözleşmesi (hukuk danışmanı hazırlayacak).') } }] },
];

const HEADER = ['hakkimizda', 'hizmetler', 'kurumsal-egitim', 'iletisim'];
const FOOTER = ['kvkk-aydinlatma-metni', 'gizlilik-politikasi', 'cerez-politikasi', 'kullanim-kosullari', 'sss'];

export async function seedContent(db: DbClient): Promise<void> {
  await db.formDefinition.upsert({
    where: { key: 'contact' },
    create: { key: 'contact', title: 'Genel iletişim', successMessage: 'Mesajınız bize ulaştı. En kısa sürede size dönüş yapacağız.' },
    update: {},
  });
  await db.formDefinition.upsert({
    where: { key: 'corporate-training' },
    create: { key: 'corporate-training', title: 'Kurumsal eğitim talebi', successMessage: 'Talebiniz alındı. Ekibimiz ihtiyaçlarınızı görüşmek için sizinle iletişime geçecek.' },
    update: {},
  });
  // Customer requests from Hesabım → Taleplerim (ADR-057).
  await db.formDefinition.upsert({
    where: { key: 'support-request' },
    create: { key: 'support-request', title: 'Müşteri talebi', successMessage: 'Talebiniz alındı. Yanıtımızı Hesabım → Taleplerim sayfasından takip edebilirsiniz.' },
    update: {},
  });
  await db.setting.upsert({
    where: { key: 'site' },
    create: { key: 'site', value: { siteName: 'Cozomia', tagline: 'Veri, tasarım ve görselleştirme üzerine eğitim ve danışmanlık', topBarText: 'Anlamak. Tasarlamak. Üretmek.', contactEmail: 'bilgi@cozomia.com', contactPhone: '0532 682 07 17', defaultSeoDescription: 'Veri analizi, görselleştirme, tasarım eğitimi ve kurumsal danışmanlık.' } },
    update: {},
  });

  if ((await db.page.count()) > 0) return;

  const ids = new Map<string, string>();
  for (const sp of PAGES) {
    const page = await db.page.create({
      data: {
        template: sp.template ?? 'DEFAULT',
        isHome: sp.isHome ?? false,
        translations: {
          create: {
            locale: 'tr',
            title: sp.title,
            slug: sp.slug,
            seoDescription: sp.seoDescription ?? null,
            blocks: { create: sp.blocks.map((b, position) => ({ type: b.type, data: b.data as never, position })) },
          },
        },
      },
      include: { translations: true },
    });
    const t = page.translations[0]!;
    ids.set(sp.slug, page.id);
    if (!sp.publish) continue;
    const snapshot = {
      title: sp.title,
      slug: sp.slug,
      template: sp.template ?? 'DEFAULT',
      seoTitle: null,
      seoDescription: sp.seoDescription ?? null,
      ogImageId: null,
      noindex: false,
      blocks: sp.blocks.map((b) => ({ ...b, isVisible: true })),
    };
    const rev = await db.contentRevision.create({ data: { entityType: 'PAGE', translationId: t.id, locale: 'tr', kind: 'PUBLISH', snapshot: snapshot as never, note: 'İlk kurulum' } });
    await db.pageTranslation.update({
      where: { id: t.id },
      data: { publishedRevisionId: rev.id, publishedSlug: sp.slug, publishedAt: new Date(), status: 'PUBLISHED', hasUnpublishedChanges: false },
    });
  }

  for (const [key, entries] of [['HEADER', HEADER], ['FOOTER', FOOTER]] as const) {
    const menu = await db.navigationMenu.upsert({ where: { key }, create: { key }, update: {} });
    await db.navigationItem.createMany({
      data: entries.map((e, position) => {
        const sp = PAGES.find((x) => x.slug === e)!;
        return { menuId: menu.id, position, label: sp.title, pageId: ids.get(e)! };
      }),
    });
  }
}
