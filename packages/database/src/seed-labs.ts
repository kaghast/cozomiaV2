/**
 * Cozomia Labs product landing pages, written from the product descriptions:
 * - DoInteractive (ADR-043): problem → how it works → features → a classroom example → who it is
 *   for → demo / purchase request form → FAQ.
 * - BeyazTahta (ADR-044): why visual thinking → what it makes visible → where it is used →
 *   design approach → demo / purchase request form → FAQ.
 *
 * Each replaces the “page in preparation” placeholder created by navigation seed v2, and only while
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

export const BEYAZTAHTA_BLOCKS: Block[] = [
  {
    type: 'HERO',
    data: {
      eyebrow: 'Cozomia Labs · Eğitim teknolojisi',
      title: 'Düşünceyi|*görünür* kılın.',
      lead: 'Bazen bir konuyu anlatmanın en iyi yolu onu yazmak, çizmek ya da birlikte bir şeyler üretmektir. BeyazTahta; diyagram çizmeyi, fikirler arasındaki bağlantıları göstermeyi ve bir problemi adım adım çözmeyi kolaylaştıran dijital çalışma alanı.',
      layout: 'orbit',
      visualLabels: 'Yaz, Çiz, Bağla',
      sideLabel: 'BeyazTahta — Görsel düşünme alanı',
      primaryCta: { label: 'Demo talep edin', href: '#talep' },
      secondaryCta: { label: 'Neler yapabilirsiniz?', href: '#gorunur' },
    },
  },
  {
    type: 'FEATURE_LIST',
    data: {
      eyebrow: 'Neden dijital beyaz tahta',
      anchor: 'neden',
      background: 'plain',
      heading: 'İyi bir araç *aradan çekilir.*',
      lead: 'Tahtaya bir şey yazmak ya da çizmek istediğimizde araca değil, anlatmak istediğimiz konuya odaklanırız. Odaklanmak ve derin düşünmek için enerjimizin azaldığı bir dönemde, o enerjiyi verimli kullanmanın bir yolu var: görsel düşünmek.',
      items: [
        { title: 'Anlatıma odaklanın', text: 'Araç geri planda kalır; dikkat konunun kendisinde olur.', icon: 'target' },
        { title: 'Fikirleri somutlaştırın', text: 'Yalnızca metinle açıklamak yerine çizin, şemalaştırın, bağlayın.', icon: 'pen' },
        { title: 'Birlikte üretin', text: 'Tahta, anlatılan konunun arka planı olmaktan çıkar; öğrenmenin aktif bir parçası olur.', icon: 'mind' },
      ],
    },
  },
  {
    type: 'FEATURE_CARDS',
    data: {
      eyebrow: 'Düşünceleri görünür kılmak',
      anchor: 'gorunur',
      background: 'wash',
      heading: 'Soyut kavramları *somutlaştırın.*',
      intro: 'Dijital beyaz tahtanın en önemli kullanım alanlarından biri, soyut kavramları görünür kılmak. Farklı öğrenme ve düşünme biçimlerini destekleyen bir çalışma alanı.',
      columns: '2',
      items: [
        {
          title: 'Sınıf ile nesneyi çizerek anlatın',
          text: 'Programlamada bir sınıf ile nesne arasındaki ilişkiyi yalnızca tanımlamak yerine çizerek gösterin; nesneler arasındaki bağlar bir bakışta anlaşılsın.',
          icon: 'code',
          tag: 'Yazılım',
          tone: 'dark',
          span: 'half',
        },
        {
          title: 'Kullanıcı yolculuğunu görselleştirin',
          text: 'Kullanıcı deneyimi derslerinde bir süreci adımlara ayırın, yolculuğu tahtada birlikte kurun.',
          icon: 'roadmap',
          tag: 'Kullanıcı deneyimi',
          tone: 'light',
          span: 'half',
        },
        {
          title: 'Oyun mekaniklerini şemalaştırın',
          text: 'Oyun döngülerini, mekanikleri ve tasarım fikirlerini şemalarla açıklayın.',
          icon: 'app',
          tag: 'Oyun tasarımı',
          tone: 'light',
          span: 'half',
        },
        {
          title: 'Proje fikrini yapılandırın',
          text: 'Bir fikri görsel olarak düzenleyin, parçalarını yerleştirin, problemi birlikte ele alın.',
          icon: 'layers',
          tag: 'Tasarım',
          tone: 'red',
          span: 'half',
        },
      ],
    },
  },
  {
    type: 'FEATURE_CARDS',
    data: {
      eyebrow: 'Kullanım alanları',
      anchor: 'kimler',
      background: 'plain',
      heading: 'Eğitimde, tasarımda ve *birlikte düşünürken.*',
      intro: 'BeyazTahta yalnızca ders anlatan eğitmenler için değil, fikirlerini görselleştirmek isteyen herkes için.',
      columns: '4',
      items: [
        { title: 'Eğitimde', text: 'Kavramları çizimler, şemalar ve görsel anlatımlarla açıklamak.', icon: 'academy', tone: 'light', span: 'auto' },
        { title: 'Yazılım geliştirmede', text: 'Algoritmaları, sistem bileşenlerini ve nesneler arasındaki ilişkileri görünür kılmak.', icon: 'code', tone: 'light', span: 'auto' },
        { title: 'Oyun tasarımında', text: 'Oyun döngülerini, mekanikleri ve tasarım fikirlerini görselleştirmek.', icon: 'app', tone: 'light', span: 'auto' },
        { title: 'Tasarım çalışmalarında', text: 'Fikirleri düzenlemek, süreçleri yapılandırmak ve problemleri birlikte ele almak.', icon: 'pen', tone: 'light', span: 'auto' },
      ],
    },
  },
  {
    type: 'STEPS',
    data: {
      eyebrow: 'Yaklaşımımız',
      anchor: 'yaklasim',
      background: 'wash',
      heading: 'Teknolojiyi değil, *deneyimi* tasarlamak.',
      intro: 'Dijital bir çözüm geliştirmek ile iyi bir kullanıcı deneyimi tasarlamak aynı şey değil. BeyazTahta’yı geliştirirken sorduğumuz temel soru şu: Bu araç, kullanıcının yapmak istediği işi gerçekten kolaylaştırıyor mu?',
      items: [
        { title: 'İhtiyaçtan başla', text: 'Önemli olan dijitalleşmenin kendisi değil, aracın hangi ihtiyaca cevap verdiği.', icon: 'target' },
        { title: 'Anlamlı özellikler', text: 'Her özellik gerçek bir ihtiyaca karşılık gelmeli; kullanımı gereksiz yere zorlaştırmamalı.', icon: 'layers' },
        { title: 'Erişilebilir paylaşım', text: 'Fikirleri ifade etme ve paylaşma sürecini daha erişilebilir hâle getirmek.', icon: 'chat' },
        { title: 'Düşünmeyi destekle', text: 'Doğru tasarlanan teknoloji düşünmenin önüne geçmez; onu destekler.', icon: 'mind' },
      ],
    },
  },
  {
    type: 'CTA',
    data: {
      eyebrow: 'Neden BeyazTahta',
      tag: 'Görsel düşünme',
      heading: 'Fiziksel tahtayı ekrana taşımaktan fazlası: *düşünmeyi, anlatmayı ve üretmeyi* kolaylaştıran bir deneyim.',
      text: 'BeyazTahta, anlatım sırasında düşüncelerinizi görsel olarak destekleyebileceğiniz, fikirleri daha rahat ifade edebileceğiniz bir çalışma alanı.',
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
      heading: 'BeyazTahta’yı *derslerinizde* deneyin.',
      intro: 'Demo talep edin ya da kurumunuz için satın alma ve lisans bilgisi isteyin. Formu doldurun, size en kısa sürede dönüş yapalım.',
      formKey: 'beyaztahta',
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
        { question: 'BeyazTahta kimler için?', answer: 'Ders anlatan eğitmenler başta olmak üzere fikirlerini görselleştirmek isteyen herkes için: eğitimde, yazılım geliştirmede, oyun tasarımında ve tasarım çalışmalarında.' },
        { question: 'Fiziksel bir tahtadan farkı ne?', answer: 'Amaç fiziksel tahtanın birebir dijital kopyasını yapmak değil; düşünmeyi, anlatmayı ve birlikte üretmeyi kolaylaştıran bir çalışma alanı sunmak.' },
        { question: 'Hangi derslerde işe yarar?', answer: 'Özellikle teknoloji ve tasarım odaklı derslerde: nesneler arası ilişkileri çizmek, kullanıcı yolculuğunu görselleştirmek ya da oyun mekaniklerini şemalarla açıklamak gibi.' },
        { question: 'Demo nasıl talep edebilirim?', answer: 'Sayfadaki formda “Demo talebi” seçeneğini işaretleyerek bize yazın; size uygun bir zamanda tanıtım için dönüş yapalım.' },
        { question: 'Kurumumuz için nasıl satın alabiliriz?', answer: 'Formda “Satın alma bilgisi” ya da “Kurumsal lisans” seçeneğini işaretleyerek bize yazın; ihtiyacınıza göre size dönüş yapalım.' },
      ],
    },
  },
];

type LabsPage = {
  slug: string;
  formTitle: string;
  successMessage: string;
  blocks: Block[];
  seo: string;
  note: string;
  menuLabel: string;
  menuDescription: string;
};

const LABS_PAGES: LabsPage[] = [
  {
    slug: 'dointeractive',
    formTitle: 'DoInteractive demo ve satın alma talebi',
    successMessage: 'Talebiniz bize ulaştı. DoInteractive ekibi en kısa sürede sizinle iletişime geçecek.',
    blocks: DOINTERACTIVE_BLOCKS,
    seo: 'DoInteractive: öğrencilerin QR kodla, uygulama indirmeden katıldığı interaktif ders aracı. Ortak yanıt, anonim soru ve ders akışına dahil yoklama.',
    note: 'DoInteractive landing sayfası',
    menuLabel: 'DoInteractive',
    menuDescription: 'QR ile katılım, anonim soru, canlı yoklama',
  },
  {
    slug: 'beyaztahta',
    formTitle: 'BeyazTahta demo ve satın alma talebi',
    successMessage: 'Talebiniz bize ulaştı. BeyazTahta ekibi en kısa sürede sizinle iletişime geçecek.',
    blocks: BEYAZTAHTA_BLOCKS,
    seo: 'BeyazTahta: düşünceyi görünür kılan dijital beyaz tahta. Eğitimde, yazılımda, oyun ve tasarım çalışmalarında çizerek anlatın, birlikte üretin.',
    note: 'BeyazTahta landing sayfası',
    menuLabel: 'BeyazTahta',
    menuDescription: 'Çizerek anlatın, birlikte düşünün',
  },
];

async function seedLabsPage(db: DbClient, p: LabsPage): Promise<void> {
  await db.formDefinition.upsert({
    where: { key: p.slug },
    create: { key: p.slug, title: p.formTitle, successMessage: p.successMessage },
    update: {},
  });

  // Short line under the product in the LABS mega menu, unless an editor already wrote one.
  await db.navigationItem.updateMany({
    where: { label: p.menuLabel, description: null, parentId: { not: null } },
    data: { description: p.menuDescription },
  });

  const t = await db.pageTranslation.findFirst({ where: { locale: 'tr', slug: p.slug, page: { deletedAt: null } } });
  if (!t?.publishedRevisionId) return;
  const live = await db.contentRevision.findUnique({ where: { id: t.publishedRevisionId } });
  if (!live || !JSON.stringify(live.snapshot).includes(PLACEHOLDER)) return; // already edited in the admin

  await db.$transaction(async (tx) => {
    await tx.pageBlock.deleteMany({ where: { translationId: t.id } });
    await tx.pageBlock.createMany({ data: p.blocks.map((b, position) => ({ translationId: t.id, type: b.type, data: b.data as never, position })) });
    await tx.pageTranslation.update({ where: { id: t.id }, data: { seoDescription: p.seo } });
    const snapshot = {
      ...(live.snapshot as Record<string, unknown>),
      seoDescription: p.seo,
      blocks: p.blocks.map((b) => ({ ...b, isVisible: true })),
    };
    const rev = await tx.contentRevision.create({ data: { entityType: 'PAGE', translationId: t.id, locale: 'tr', kind: 'PUBLISH', snapshot: snapshot as never, note: p.note } });
    await tx.pageTranslation.update({ where: { id: t.id }, data: { publishedRevisionId: rev.id, hasUnpublishedChanges: false } });
  });
}

/** PersonaLoop texts: the original English defaults (ADR-050) and their Turkish replacements (2026-12-02). */
const PL_FORM = {
  en: { title: 'PersonaLoop early access', successMessage: 'Thank you — you are on the PersonaLoop early-access list. We will write to you when the first studio opens for testing.' },
  tr: { title: 'PersonaLoop erken erişim', successMessage: 'Teşekkürler — PersonaLoop erken erişim listesindesiniz. İlk stüdyo teste açıldığında size yazacağız.' },
};
const PL_ENTRY = {
  en: { summary: 'AI personas for roleplay training and synthetic user testing, in one platform.', menuDescription: 'AI personas for roleplay and UX testing', badge: 'Early access' },
  tr: { summary: 'Rol oyunu eğitimleri ve sentetik kullanıcı testleri için yapay zekâ personaları, tek platformda.', menuDescription: 'Rol oyunu ve UX testi için yapay zekâ personaları', badge: 'Erken erişim' },
};

/**
 * PersonaLoop (ADR-050): a coded landing page at /personaloop (not CMS blocks), its early-access
 * form and its entry in the Labs projects (education technologies, shown in the LABS menu).
 * Idempotent; never overwrites editor changes — texts still equal to the original English
 * defaults are switched to Turkish, anything edited is left alone.
 */
async function seedPersonaLoop(db: DbClient): Promise<void> {
  await db.formDefinition.upsert({ where: { key: 'personaloop' }, create: { key: 'personaloop', ...PL_FORM.tr }, update: {} });
  await db.formDefinition.updateMany({ where: { key: 'personaloop', title: PL_FORM.en.title }, data: { title: PL_FORM.tr.title } });
  await db.formDefinition.updateMany({ where: { key: 'personaloop', successMessage: PL_FORM.en.successMessage }, data: { successMessage: PL_FORM.tr.successMessage } });

  const existing = await db.collectionItem.findFirst({ where: { kind: 'LABS_PROJECT', title: 'PersonaLoop', deletedAt: null }, select: { id: true, summary: true, data: true } });
  if (existing) {
    const data = { ...((existing.data ?? {}) as Record<string, string | boolean | number | null>) };
    let changed = false;
    for (const k of ['menuDescription', 'badge'] as const)
      if (data[k] === PL_ENTRY.en[k]) {
        data[k] = PL_ENTRY.tr[k];
        changed = true;
      }
    const summary = existing.summary === PL_ENTRY.en.summary ? PL_ENTRY.tr.summary : undefined;
    if (changed || summary) await db.collectionItem.update({ where: { id: existing.id }, data: { ...(summary ? { summary } : {}), ...(changed ? { data } : {}) } });
    return;
  }
  const last = await db.collectionItem.aggregate({ where: { kind: 'LABS_PROJECT', deletedAt: null }, _max: { sortOrder: true } });
  await db.collectionItem.create({
    data: {
      kind: 'LABS_PROJECT',
      status: 'PUBLISHED',
      publishedAt: new Date(),
      title: 'PersonaLoop',
      summary: PL_ENTRY.tr.summary,
      sortOrder: (last._max.sortOrder ?? 0) + 10,
      data: { category: 'EDTECH', href: '/personaloop', showInMenu: true, menuDescription: PL_ENTRY.tr.menuDescription, badge: PL_ENTRY.tr.badge },
    },
  });
}

/** DoInteractive and BeyazTahta landing pages with their demo / purchase request forms; PersonaLoop's form and Labs entry. */
export async function seedLabsPages(db: DbClient): Promise<void> {
  for (const p of LABS_PAGES) await seedLabsPage(db, p);
  await seedPersonaLoop(db);
}
