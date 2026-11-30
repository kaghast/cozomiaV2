/**
 * DoInteractive landing page (ADR-043) from the product description: problem → how it works →
 * features → a classroom example → who it is for → demo / purchase request form → FAQ.
 *
 * Replaces the “page in preparation” placeholder created by navigation seed v2, and only while
 * that placeholder is still the live version — a page already edited in the admin is left alone.
 */
import { type DbClient } from './index.js';

type Block = { type: string; data: Record<string, unknown> };

const PLACEHOLDER = 'Bu sayfa yakında ürün tanıtımı';

export const DOINTERACTIVE_BLOCKS: Block[] = [
  {
    type: 'HERO',
    data: {
      eyebrow: 'Cozomia Labs · Eğitim teknolojisi',
      title: 'Sınıfta olmak değil,|*dersin parçası olmak.*',
      lead: 'DoInteractive, eğitmenin başlattığı etkinliğe öğrencilerin QR kodla, uygulama indirmeden katıldığı interaktif ders aracı. Ortak yanıtlar, anonim sorular ve ders akışına yerleşen yoklama tek bir deneyimde.',
      layout: 'orbit',
      visualLabels: 'Katıl, Yanıtla, Sor',
      sideLabel: 'DoInteractive — Canlı ders etkileşimi',
      primaryCta: { label: 'Demo talep edin', href: '#talep' },
      secondaryCta: { label: 'Nasıl çalışır?', href: '#nasil' },
      stats: [
        { value: '0', label: 'Uygulama indirme' },
        { value: '1', label: 'QR kodla katılım' },
        { value: 'Anonim', label: 'Soru iletimi' },
        { value: 'Canlı', label: 'Katılım ve yoklama' },
      ],
    },
  },
  {
    type: 'FEATURE_LIST',
    data: {
      eyebrow: 'Problem',
      anchor: 'problem',
      background: 'plain',
      heading: 'Sınıfta bulunmak ile *dersin bir parçası olmak* aynı şey değil.',
      lead: 'Bir ders düşünün: eğitmen anlatıyor, öğrenciler dinliyor. Arada bir soru soruluyor, birkaç kişi cevap veriyor ve ders kaldığı yerden devam ediyor. Peki ya diğerleri?',
      items: [
        { title: 'Aklındaki soruyu soramayanlar', text: 'Söz almak istemediği için sorusunu kendine saklayan öğrenciler.', icon: 'chat' },
        { title: 'Yanlış yapmaktan çekinenler', text: 'Cevabı bildiği hâlde arkadaşlarının önünde konuşmaya çekinenler.', icon: 'mind' },
        { title: 'Sınıfı görmek isteyen eğitmen', text: 'Anlatılan konuyu kaç kişinin gerçekten anladığını o an görmek isteyen eğitmenler.', icon: 'target' },
      ],
    },
  },
  {
    type: 'STEPS',
    data: {
      eyebrow: 'Nasıl çalışır',
      anchor: 'nasil',
      background: 'wash',
      heading: 'QR kodu okut, *derse katıl.*',
      intro: 'Katılım için gereken her adım, öğrencinin etkinliğe dahil olma ihtimalini azaltır. Bu yüzden süreci olabildiğince yalın tuttuk: uygulama yok, uzun kayıt formu yok.',
      items: [
        { title: 'Eğitmen etkinliği başlatır', text: 'Derste kullanacağı etkinliği tek tıkla açar; ekranda QR kod belirir.', icon: 'launch' },
        { title: 'Öğrenciler QR kodu okutur', text: 'Telefon kamerasıyla kodu taratır; uygulama indirmeden etkinliğe girer.', icon: 'app' },
        { title: 'Canlı katılım başlar', text: 'Yanıtlar, sorular ve katılım bilgisi eğitmenin ekranına anlık düşer.', icon: 'live' },
        { title: 'Ders akışı korunur', text: 'Platformlar arasında dolaşmadan, ders kaldığı yerden devam eder.', icon: 'roadmap' },
      ],
    },
  },
  {
    type: 'FEATURE_CARDS',
    data: {
      eyebrow: 'Özellikler',
      anchor: 'ozellikler',
      background: 'plain',
      heading: 'Daha az prosedür, *daha fazla etkileşim.*',
      intro: 'Dört özellik, tek amaç: dersin merkezine yalnızca içeriği değil, o içerikle etkileşim kuran insanları yerleştirmek.',
      columns: '2',
      items: [
        {
          title: 'Hızlı katılım',
          text: 'QR koduyla etkinliğe anında erişim. Sınıf içi etkinliklerde zaman kaybı azalır, eğitmen dersin akışını korur.',
          icon: 'app',
          tag: 'QR kod',
          tone: 'dark',
          span: 'half',
        },
        {
          title: 'Ortak yanıt',
          text: 'Öğrenciler yalnızca kendi başlarına cevap vermez; ortak bir yanıtın oluşmasına katkıda bulunur. Etkileşim, eğitmen ile tek bir öğrenci arasındaki iletişimden çıkıp kolektif bir öğrenmeye dönüşür.',
          icon: 'layers',
          tag: 'Etkileşim',
          tone: 'light',
          span: 'half',
        },
        {
          title: 'Anonim soru',
          text: 'Öğrenciler sorularını ders sırasında isimsiz iletir; eğitmen soruları anlık görür ve uygun bir zamanda yanıtlar. Amaç daha fazla soru toplamak değil, soru sormayı daha erişilebilir kılmak.',
          icon: 'chat',
          tag: 'Güvenli alan',
          tone: 'light',
          span: 'half',
        },
        {
          title: 'Yoklama, dersin doğal akışında',
          text: 'Katılım bilgisi dersin başında ya da etkinlik sırasında alınır. Yoklama ayrı bir iş olmaktan çıkar, kalabalık sınıflarda ders süresinden pay almaz.',
          icon: 'check-circle',
          tag: 'Pratiklik',
          tone: 'red',
          span: 'half',
        },
      ],
    },
  },
  {
    type: 'AGENDA',
    data: {
      eyebrow: 'Sınıfta bir an',
      anchor: 'ornek',
      background: 'wash',
      heading: 'C# dersinde *nesne yönelimli* programlama.',
      intro: 'Eğitmen şu soruyu sorar: “Bir oyun karakterinin can değerini 100 olarak tanımladığımızda hangi programlama kavramından yararlanıyoruz?”',
      items: [
        { title: 'Soru ekrana gelir', text: 'Eğitmen soruyu etkinlikte açar; öğrenciler telefonlarından görür.' },
        { title: 'Herkes yanıt verir', text: 'Söz almak gerekmez. Yanıtını bilen de, emin olmayan da düşüncesini paylaşır.' },
        { title: 'Ortak yanıt oluşur', text: 'Yanıtlar bir araya gelir; sınıfın konuyu nasıl anladığı görünür hâle gelir.' },
        { title: 'Birlikte tartışılır', text: 'Eğitmen ortak yanıt üzerinden konuyu derinleştirir; öğrenciler dinleyici değil, tartışmanın parçasıdır.' },
      ],
    },
  },
  {
    type: 'FEATURE_CARDS',
    data: {
      eyebrow: 'Kimler için',
      anchor: 'kimler',
      background: 'plain',
      heading: 'Düşünceyi *görünür* kılmak isteyen dersler.',
      columns: '4',
      items: [
        { title: 'Programlama', text: 'Kavramları sorularla pekiştirmek, yanlış anlamaları erkenden yakalamak.', icon: 'code', tone: 'light', span: 'auto' },
        { title: 'Dijital oyun tasarımı', text: 'Fikirleri birlikte üretmek ve anında tartışmak.', icon: 'app', tone: 'light', span: 'auto' },
        { title: 'Kullanıcı deneyimi', text: 'Sınıfın görüşünü toplamak, eleştiriyi güvenli bir alana taşımak.', icon: 'pen', tone: 'light', span: 'auto' },
        { title: 'Teknoloji odaklı dersler', text: 'Kalabalık sınıflarda katılımı ve anlık geri bildirimi artırmak.', icon: 'ai', tone: 'light', span: 'auto' },
      ],
    },
  },
  {
    type: 'CTA',
    data: {
      eyebrow: 'Neden DoInteractive',
      tag: 'Daha az pasif dinleme',
      heading: 'Teknolojiyi dersin içine koymak değil, *dersin nasıl deneyimlendiğini* yeniden düşünmek.',
      text: 'Bir aracın çok sayıda özelliğe sahip olması sınıfta iyi bir deneyim sunacağı anlamına gelmiyor. Önemli olan, eğitmenin ve öğrencinin yapmak istediği işi ne kadar kolaylaştırdığı. İyi bir eğitim aracı eğitmenin işini kolaylaştırırken öğrencinin daha aktif bir rol üstlenmesini sağlamalı.',
      cta: { label: 'Demo talep edin', href: '#talep' },
      secondaryCta: { label: 'Satın alma bilgisi', href: '#talep' },
      tone: 'default',
    },
  },
  {
    type: 'CONTACT_FORM',
    data: {
      eyebrow: 'Demo ve satın alma',
      anchor: 'talep',
      background: 'plain',
      heading: "DoInteractive'i *sınıfınızda* deneyin.",
      intro: 'Demo talep edin ya da kurumunuz için satın alma ve lisans bilgisi isteyin. Formu doldurun, size en kısa sürede dönüş yapalım.',
      formKey: 'dointeractive',
      topics: 'Demo talebi, Satın alma bilgisi, Kurumsal lisans, Diğer',
      showCompany: true,
    },
  },
  {
    type: 'FAQ',
    data: {
      eyebrow: 'Sık sorulanlar',
      anchor: 'sss',
      background: 'plain',
      heading: 'Aklınızdaki *sorular.*',
      items: [
        { question: 'Öğrencilerin bir uygulama indirmesi gerekiyor mu?', answer: 'Hayır. Öğrenciler ekrandaki QR kodu telefon kamerasıyla taratıp etkinliğe katılır; uygulama indirme ya da uzun bir kayıt süreci yoktur.' },
        { question: 'Öğrenciler soru sorarken kimlikleri görünür mü?', answer: 'Hayır. Sorular ders sırasında anonim olarak iletilir; eğitmen soruyu görür, kimin sorduğunu görmez.' },
        { question: 'Yoklama nasıl alınıyor?', answer: 'Katılım ve yoklama bilgisi dersin başında ya da etkinlik sırasında alınır; ayrı bir işlem olarak dersin akışını kesmez.' },
        { question: 'Hangi derslerde kullanılabilir?', answer: 'Etkileşimin önemli olduğu her derste; özellikle programlama, dijital oyun tasarımı, kullanıcı deneyimi ve teknoloji odaklı derslerde.' },
        { question: 'Kurumumuz için nasıl satın alabiliriz?', answer: 'Sayfadaki formda “Satın alma bilgisi” ya da “Kurumsal lisans” seçeneğini işaretleyerek bize yazın; ihtiyacınıza göre size dönüş yapalım.' },
      ],
    },
  },
];

export async function seedDoInteractive(db: DbClient): Promise<void> {
  await db.formDefinition.upsert({
    where: { key: 'dointeractive' },
    create: { key: 'dointeractive', title: 'DoInteractive demo ve satın alma talebi', successMessage: 'Talebiniz bize ulaştı. DoInteractive ekibi en kısa sürede sizinle iletişime geçecek.' },
    update: {},
  });

  const t = await db.pageTranslation.findFirst({ where: { locale: 'tr', slug: 'dointeractive', page: { deletedAt: null } } });
  if (!t?.publishedRevisionId) return;
  const live = await db.contentRevision.findUnique({ where: { id: t.publishedRevisionId } });
  if (!live || !JSON.stringify(live.snapshot).includes(PLACEHOLDER)) return; // already edited in the admin

  const seo = 'DoInteractive: öğrencilerin QR kodla, uygulama indirmeden katıldığı interaktif ders aracı. Ortak yanıt, anonim soru ve ders akışına dahil yoklama.';
  await db.$transaction(async (tx) => {
    await tx.pageBlock.deleteMany({ where: { translationId: t.id } });
    await tx.pageBlock.createMany({ data: DOINTERACTIVE_BLOCKS.map((b, position) => ({ translationId: t.id, type: b.type, data: b.data as never, position })) });
    await tx.pageTranslation.update({ where: { id: t.id }, data: { seoDescription: seo } });
    const snapshot = {
      ...(live.snapshot as Record<string, unknown>),
      seoDescription: seo,
      blocks: DOINTERACTIVE_BLOCKS.map((b) => ({ ...b, isVisible: true })),
    };
    const rev = await tx.contentRevision.create({ data: { entityType: 'PAGE', translationId: t.id, locale: 'tr', kind: 'PUBLISH', snapshot: snapshot as never, note: 'DoInteractive landing sayfası' } });
    await tx.pageTranslation.update({ where: { id: t.id }, data: { publishedRevisionId: rev.id, hasUnpublishedChanges: false } });
  });

  // Short line under DoInteractive in the LABS mega menu, unless an editor already wrote one.
  await db.navigationItem.updateMany({
    where: { label: 'DoInteractive', description: null, parentId: { not: null } },
    data: { description: 'QR ile katılım, anonim soru, canlı yoklama' },
  });
}
