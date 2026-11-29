/**
 * Academy content from the design files (ADR-040): the workshop “Yazılımcı Gibi Düşünmek”
 * (`_html/atolye-yazilimci-gibi-dusunmek.html`) and the certified programme “Yapay Zekâ Destekli
 * Solo Developer” (`_html/solo-developer.html`), each with a CMS landing page built from blocks.
 *
 * Runs from the seed CLI only (not in the test seed). Idempotent: a programme or page that
 * already exists (by slug) is left untouched. Prices, dates and seats are NOT invented — the
 * placeholders in the design ([FİYAT], [TARİH]…) become live values ({{baslangic}}, {{kontenjan}})
 * filled from the catalogue once a cohort and a price are added in the admin.
 */
import { type DbClient } from './index.js';

type Block = { type: string; data: Record<string, unknown> };

interface AcademySeed {
  program: {
    slug: string;
    title: string;
    kind: 'WORKSHOP' | 'PROGRAM';
    delivery: 'SYNC' | 'HYBRID';
    summary: string;
    description: string;
    level: string | null;
    seoDescription: string;
    sku: string;
  };
  pageSlug: string;
  pageTitle: string;
  blocks: Block[];
}

const WORKSHOP: AcademySeed = {
  program: {
    slug: 'yazilimci-gibi-dusunmek',
    title: 'Atölye: Yazılımcı Gibi Düşünmek',
    kind: 'WORKSHOP',
    delivery: 'SYNC',
    summary: 'Kod yazmadan önce zihni kurmak. Tasarımcılar için problemi parçalama, akışı mantığa çevirme ve yapay zekâya doğru görev verme atölyesi.',
    description:
      'Kod yazmadan önce zihni kurmak. Tasarımcılar için problemi parçalama, akışı mantığa çevirme ve yapay zekâya doğru görev verme atölyesi.\n\nAtölye boyunca kendi uygulama fikriniz üzerinde çalışırsınız. Sonunda elinizde koda geçmeye hazır bir geliştirme planı olur.',
    level: 'Başlangıç',
    seoDescription: 'Tasarımcılar için problemi parçalama, akışı mantığa çevirme ve yapay zekâya doğru görev verme atölyesi.',
    sku: 'ATOLYE-YGD',
  },
  pageSlug: 'yazilimci-gibi-dusunmek-landing',
  pageTitle: 'Landing — Yazılımcı Gibi Düşünmek',
  blocks: [
    {
      type: 'HERO',
      data: {
        eyebrow: 'Atölye · Ayrıca satın alınabilir',
        title: 'Yazılımcı gibi *düşünmek.*',
        lead: 'Kod yazmadan önce zihni kurmak. Tasarımcılar için problemi parçalama, akışı mantığa çevirme ve yapay zekâya doğru görev verme atölyesi.',
        layout: 'orbit',
        visualLabels: 'Girdi, Koşul, Çıktı',
        sideLabel: 'Atölye — Modül 01',
        primaryCta: { label: 'Atölyeyi satın al', href: '#kayit' },
        secondaryCta: { label: 'Bilgi al', href: '#bilgi' },
        stats: [
          { value: '{{sure}}', label: 'Süre' },
          { value: 'Çevrimiçi canlı', label: 'Format' },
          { value: '{{baslangic}}', label: 'Tarih' },
          { value: '{{kontenjan}}', label: 'Kontenjan' },
        ],
      },
    },
    {
      type: 'FEATURE_CARDS',
      data: {
        eyebrow: 'Ne öğreneceksiniz',
        anchor: 'icerik',
        background: 'plain',
        heading: 'Altı düşünme *alışkanlığı.*',
        columns: '3',
        items: [
          { title: 'Problemi parçalara ayırmak', text: 'Büyük bir uygulama fikrini küçük, çözülebilir görevlere bölmek.', icon: 'mind', tag: '01', tone: 'dark', span: 'half' },
          { title: 'Akıştan algoritmaya', text: 'Kullanıcı akışlarını adımlara, koşullara ve döngülere çevirmek.', icon: 'roadmap', tag: '02', tone: 'light', span: 'half' },
          { title: 'Veri ve durum', text: 'Her ekranın arkasındaki veri modelini görmek.', icon: 'db', tag: '03', tone: 'light', span: 'auto' },
          { title: 'Sözde kodla planlama', text: 'Koda geçmeden önce mantığı düz dille yazmak.', icon: 'code', tag: '04', tone: 'light', span: 'auto' },
          { title: 'Hata ayıklama zihniyeti', text: 'Hipotez kur, test et, gözlemle, düzelt.', icon: 'target', tag: '05', tone: 'light', span: 'auto' },
          {
            title: 'Yapay zekâya görev vermek',
            text: 'İyi bir spesifikasyon yazmak, bağlamı doğru vermek ve üretilen kodu körü körüne kabul etmeden değerlendirmek.',
            icon: 'ai',
            tag: '06',
            tone: 'red',
            span: 'full',
          },
        ],
      },
    },
    {
      type: 'AGENDA',
      data: {
        eyebrow: 'Atölye akışı',
        anchor: 'akis',
        background: 'wash',
        heading: 'Dört bölüm, *bir plan.*',
        intro: 'Atölye boyunca kendi uygulama fikriniz üzerinde çalışırsınız. Sonunda elinizde koda geçmeye hazır bir geliştirme planı olur.',
        items: [
          { title: 'Isınma: iki zihin', text: 'Tasarımcı ve yazılımcı bakışının farkları ve ortak noktaları. Bir arayüzü "kod gözüyle" okumak.' },
          { title: 'Parçala', text: 'Kendi uygulama fikrinizi ekranlara, bileşenlere ve görevlere bölme egzersizi.' },
          { title: 'Modelle', text: 'Ekran akışından veri modeline ve sözde koda geçiş. Koşullar, döngüler, durumlar.' },
          { title: 'Yönlendir', text: 'Planınızı yapay zekâ asistanına spesifikasyon olarak verin, çıktıyı birlikte değerlendirin.' },
        ],
      },
    },
    {
      type: 'FEATURE_CARDS',
      data: {
        eyebrow: 'Kimler için',
        anchor: 'kimler',
        background: 'plain',
        columns: '3',
        items: [
          { title: 'Kod yazmaya hazırlanan tasarımcılar', text: 'İlk adımı sağlam atmak isteyen UX/UI ve grafik tasarımcılar.', icon: 'pen', tone: 'light', span: 'auto' },
          { title: 'Yapay zekâ ile üretip takılanlar', text: 'Araçlarla prototip çıkarıp sonrasını yönetemeyenler.', icon: 'ai', tone: 'light', span: 'auto' },
          { title: 'Geliştiricilerle ortak dil arayanlar', text: 'Ürün ekiplerinde daha verimli iş birliği isteyen tasarımcılar.', icon: 'chat', tone: 'light', span: 'auto' },
        ],
      },
    },
    {
      type: 'ENROLL',
      data: {
        eyebrow: 'Kayıt',
        anchor: 'kayit',
        background: 'plain',
        label: 'Atölye',
        title: 'Yazılımcı gibi düşünmek',
        items: [{ text: 'Canlı, uygulamalı atölye' }, { text: 'Çalışma şablonları' }, { text: 'Kendi fikriniz için geliştirme planı' }],
        showMeta: true,
        relatedLabel: 'Tam program',
        relatedTitle: 'Atölyenin devamı: Solo Developer eğitimi',
        relatedText: '30 saat video · 12 canlı ders · kendi uygulamanız',
        relatedHref: '/egitimler/solo-developer',
        formHeading: 'Atölye hakkında soru sorun.',
        formIntro: 'Tarih, kontenjan ve kurumsal katılım için size dönüş yapalım.',
        formKey: 'contact',
      },
    },
  ],
};

const SOLO: AcademySeed = {
  program: {
    slug: 'solo-developer',
    title: 'Yapay Zekâ Destekli Solo Developer',
    kind: 'PROGRAM',
    delivery: 'HYBRID',
    summary: 'Tasarladığınız fikri kendi elinizle çalışan bir uygulamaya dönüştürmenin adımlarını uygulamalı olarak öğrenin. 30 saat video, 12 canlı ders ve kendi uygulamanız.',
    description:
      'Yapay zekâ destekli Solo Developer eğitimi. Tasarladığınız fikri kendi elinizle çalışan bir uygulamaya dönüştürmenin adımlarını uygulamalı olarak öğrenin.\n\nTasarımcılar yıllardır en iyi fikirleri ekranda bırakıp bir geliştiricinin zamanını beklediler. Yapay zekâ araçları bu denklemi değiştirdi; ama araçları doğru yönetmek için yazılımcı gibi düşünmeyi bilmek gerekiyor.',
    level: null,
    seoDescription: 'Tasarımcıdan yazılımcıya: yapay zekâ destekli Solo Developer eğitimi. 30 saat video, 12 canlı ders, kendi uygulamanız.',
    sku: 'SOLO-DEV',
  },
  pageSlug: 'solo-developer-landing',
  pageTitle: 'Landing — Solo Developer',
  blocks: [
    {
      type: 'HERO',
      data: {
        eyebrow: 'Hibrit eğitim · Video + Canlı',
        title: 'Tasarımcıdan *yazılımcıya.*',
        lead: 'Yapay zekâ destekli Solo Developer eğitimi. Tasarladığınız fikri kendi elinizle çalışan bir uygulamaya dönüştürmenin adımlarını uygulamalı olarak öğrenin.',
        layout: 'orbit',
        visualLabels: 'Tasarım, Kod, Ürün',
        sideLabel: 'Cozomia Academy — {{donem}}',
        primaryCta: { label: 'Hemen satın al', href: '#kayit' },
        secondaryCta: { label: 'Bilgi al', href: '#bilgi' },
        stats: [
          { value: '30', label: 'Saat video ders' },
          { value: '12', label: 'Canlı ders' },
          { value: '+12', label: 'Saat bonus UX eğitimi' },
          { value: '1', label: 'Kendi uygulamanız' },
        ],
      },
    },
    { type: 'MARQUEE', data: { items: 'Dijitalleşin, Analiz edin, Anlayın, Tasarlayın, Görselleştirin' } },
    {
      type: 'FEATURE_LIST',
      data: {
        eyebrow: 'Dönüşüm',
        background: 'plain',
        heading: 'Fikir sizde.|Kod artık *engel değil.*',
        lead: 'Tasarımcılar yıllardır en iyi fikirleri ekranda bırakıp bir geliştiricinin zamanını beklediler. Yapay zekâ araçları bu denklemi değiştirdi; ama araçları doğru yönetmek için yazılımcı gibi düşünmeyi bilmek gerekiyor.',
        items: [
          { title: 'Tasarım bilginiz en büyük avantajınız', text: 'Kullanıcıyı, akışı ve arayüzü zaten biliyorsunuz. Eksik olan parça onu çalıştırmak.', icon: 'pen' },
          { title: 'Yapay zekâ bir ekip arkadaşı, yön sizde', text: 'Kod üreten asistanlarla nasıl çalışılacağını, çıktıyı nasıl denetleyeceğinizi öğrenirsiniz.', icon: 'ai' },
          { title: 'Sonunda elinizde çalışan bir ürün', text: 'Eğitim, sizin geliştirdiğiniz ve yayına aldığınız bir uygulamayla biter.', icon: 'app' },
        ],
      },
    },
    {
      type: 'FEATURE_CARDS',
      data: {
        eyebrow: 'Eğitim formatı',
        anchor: 'format',
        background: 'plain',
        heading: 'Kendi temponuzda öğrenin, *birlikte* üretin.',
        columns: '3',
        items: [
          { title: 'Video dersler', text: 'Modül modül ilerleyen, tekrar izlenebilir uygulamalı dersler. Her dersin sonunda küçük bir görev.', icon: 'video', tag: 'Asenkron', value: '30', valueUnit: 'saat', tone: 'dark', span: 'half' },
          { title: 'Çevrimiçi canlı dersler', text: 'Birlikte kodlama, proje kliniği ve soru-cevap. Takıldığınız yerde yalnız kalmazsınız.', icon: 'live', tag: 'Senkron', value: '12', valueUnit: 'ders', tone: 'light', span: 'half' },
          { title: 'Ön değerlendirme', text: 'Başlamadan önce durum tespiti: seviyeniz, hedefiniz ve uygulama fikriniz.', icon: 'target', tone: 'light', span: 'auto' },
          { title: 'Final: kendi uygulamanız', text: 'Eğitim boyunca geliştirdiğiniz uygulamayı yayına alıp sunarsınız.', icon: 'app', tone: 'light', span: 'auto' },
          { title: '+12 saat Video UX eğitimi', text: 'Bonus olarak hediye. Uygulamanızı kullanıcı odaklı kurun.', icon: 'layers', tone: 'red', span: 'auto' },
          { title: 'Videoda öğrenin, canlı derste uygulayın, projenizde pekiştirin.', tag: 'Hibrit model', tone: 'light', span: 'full' },
        ],
      },
    },
    {
      type: 'MODULES',
      data: {
        eyebrow: 'Program',
        anchor: 'program',
        background: 'plain',
        heading: 'On modülde *sıfırdan* yayına.',
        intro: 'Her modül bir öncekinin üzerine kurulur. Başlıklara dokunarak konuları görebilirsiniz.',
        items: [
          {
            title: 'Yazılımcı gibi düşünmek',
            tag: 'Atölye olarak da',
            meta: '3 sa · 1 canlı',
            text: 'Problemi parçalara ayırmak, algoritmik düşünme, veri ve durum (state), sözde kod, hata ayıklama zihniyeti; tasarım akışlarını mantık akışlarına çevirme.',
            href: '/egitimler/yazilimci-gibi-dusunmek',
            linkLabel: 'Atölye sayfası',
          },
          { title: "Web'in yapı taşları: HTML ve CSS", meta: '4 sa · 1 canlı', text: "Anlamsal HTML, modern CSS yerleşimi (flex, grid), duyarlı tasarım, tasarım token'larını koda taşıma, erişilebilirlik temelleri." },
          { title: 'JavaScript ile etkileşim', meta: '4 sa · 1 canlı', text: 'Değişkenler, fonksiyonlar, olaylar, DOM, form doğrulama, mikro etkileşimler ve animasyon.' },
          { title: 'Yapay zekâ ile kod yazmak', meta: '4 sa · 2 canlı', text: 'Kod asistanlarına bağlam vermek, görev tanımı yazmak, üretilen kodu okumak ve denetlemek, tasarımdan koda iş akışları, sınırlar ve riskler.' },
          { title: 'Araç zinciri: terminal, Git, GitHub', meta: '2 sa · 1 canlı', text: 'Kod editörü kurulumu, temel terminal komutları, sürüm kontrolü, dal (branch) mantığı, depo yönetimi.' },
          { title: 'Bileşen tabanlı arayüz', meta: '4 sa · 1 canlı', text: 'Modern bir ön yüz çatısıyla bileşen, prop ve state kavramları; tasarım sisteminizi bileşen kütüphanesine dönüştürme.' },
          { title: 'Veri, API ve arka uç', meta: '4 sa · 1 canlı', text: 'API kullanımı, veritabanı modelleme, kullanıcı girişi, hazır arka uç servisleriyle hızlı kurulum, veri güvenliği temelleri.' },
          { title: 'Yayına alma', meta: '2 sa · 1 canlı', text: 'Barındırma, alan adı bağlama, ortam değişkenleri, performans ve temel analitik.' },
          { title: 'Ürünleştirme ve solo iş modeli', meta: '3 sa · 1 canlı', text: 'MVP kapsamı, ödeme entegrasyonu, geri bildirim toplama, solo geliştirici olarak zaman ve öncelik yönetimi.' },
          { title: 'Final projesi ve sunum', meta: '2 canlı', text: 'Proje kliniği ve final sunumu: kendi uygulamanızı yayında, çalışır halde paylaşırsınız.' },
        ],
      },
    },
    {
      type: 'STEPS',
      data: {
        eyebrow: 'Uygulama akışı',
        anchor: 'akis',
        background: 'wash',
        heading: 'Durum tespitinden *yayındaki uygulamaya* altı adım.',
        items: [
          { title: 'Ön değerlendirme', text: 'Becerileriniz, hedefiniz ve uygulama fikriniz üzerine durum tespiti.', icon: 'target' },
          { title: 'Kişisel yol haritası', text: 'Odaklanacağınız modüller ve proje kapsamı netleşir.', icon: 'roadmap' },
          { title: 'Videoyla öğren', text: '30 saatlik dersleri kendi temponuzda izleyin, görevleri yapın.', icon: 'video' },
          { title: 'Canlı derste uygula', text: '12 oturumda birlikte kodlayın, geri bildirim alın.', icon: 'live' },
          { title: 'Uygulamanı geliştir', text: 'Fikrinizi modül modül çalışan bir ürüne dönüştürün.', icon: 'code' },
          { title: 'Yayınla ve sun', text: 'Uygulamanızı yayına alın, final sunumunda paylaşın.', icon: 'launch' },
        ],
      },
    },
    {
      type: 'FEATURE_CARDS',
      data: {
        eyebrow: 'Ücretsiz haklar',
        anchor: 'hediyeler',
        background: 'plain',
        heading: 'Kayıtla birlikte *hediye* edilenler.',
        columns: '3',
        items: [
          {
            title: 'Interaction Design Foundation üyeliği',
            text: 'Dünyanın en kapsamlı UX ve etkileşim tasarımı kurs kütüphanelerinden birine erişim (ixdf.org).',
            icon: 'card',
            tag: 'Hediye',
            tone: 'light',
            span: 'wide',
          },
          { title: 'Video UX eğitimi', text: 'Kullanıcı araştırması, bilgi mimarisi ve kullanılabilirlik temelleri. Koda geçmeden önce doğru ürünü tasarlayın.', icon: 'gift', tag: 'Bonus', value: '12', valueUnit: 'saat', tone: 'dark', span: 'auto' },
          { title: 'Ön değerlendirme ve kişisel yol haritası da pakete dahil.', text: 'Eğitime nereden başlayacağınızı tahmin etmezsiniz; birlikte belirleriz.', icon: 'check-circle', tone: 'light', span: 'full', href: '#kayit', linkLabel: 'Kayıt bilgileri' },
        ],
      },
    },
    {
      type: 'CTA',
      data: {
        eyebrow: 'Atölye',
        tag: 'Ayrıca satın alınabilir',
        heading: 'Yazılımcı gibi *düşünmek.*',
        text: 'Programın ilk modülü tek başına bir atölye olarak da açılıyor. Kod yazmaya başlamadan önce problemi bir yazılımcı gibi parçalamayı, akışları mantığa çevirmeyi ve yapay zekâya doğru görev vermeyi öğrenin.',
        cta: { label: 'Atölyeyi incele', href: '/egitimler/yazilimci-gibi-dusunmek' },
        secondaryCta: { label: 'Atölyeyi satın al', href: '/egitimler/yazilimci-gibi-dusunmek#kayit' },
        tone: 'default',
      },
    },
    {
      type: 'ENROLL',
      data: {
        eyebrow: 'Kayıt',
        anchor: 'kayit',
        background: 'plain',
        label: 'Tam program',
        title: 'Yapay Zekâ Destekli Solo Developer',
        items: [
          { text: '30 saat video ders' },
          { text: '12 çevrimiçi canlı ders' },
          { text: 'Ön değerlendirme ve yol haritası' },
          { text: 'Final projesi: kendi uygulamanız' },
          { text: 'Hediye: 12 saat Video UX eğitimi', gift: true },
          { text: 'Hediye: ixdf.org üyeliği', gift: true },
        ],
        showMeta: true,
        formHeading: 'Sorularınızı yanıtlayalım.',
        formIntro: 'Formu doldurun, program ve dönem tarihleriyle ilgili size dönüş yapalım.',
        formKey: 'contact',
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
          { question: 'Hiç kod yazmadım, katılabilir miyim?', answer: 'Evet. Eğitim tasarımcılar için kurgulandı. Ön değerlendirme ile seviyenizi belirliyor, yol haritanızı buna göre çiziyoruz.' },
          { question: 'Eğitim sonunda elimde ne olacak?', answer: 'Kendi fikrinizden yola çıkarak geliştirdiğiniz, yayında çalışan bir uygulama ve onu sürdürebilecek bir iş akışı.' },
          { question: 'Canlı dersler ne zaman yapılıyor?', answer: '12 canlı dersin takvimi dönem başlamadan paylaşılır; kayıt sonrasında takviminize ekleyebilirsiniz.' },
          { question: 'Hediye UX eğitimi ve ixdf.org üyeliği nasıl veriliyor?', answer: 'Kaydınız tamamlandıktan sonra erişim bilgileri e-posta ile iletilir.' },
          { question: 'Yalnızca atölyeye katılabilir miyim?', answer: 'Evet. "Yazılımcı gibi düşünmek" atölyesi ayrıca satın alınabilir; atölye sayfasından kayıt olabilirsiniz.' },
          { question: 'Ödeme nasıl yapılıyor?', answer: '"Sepete ekle" ile siparişinizi oluşturduktan sonra iyzico\'nun güvenli ödeme sayfasına yönlendirilirsiniz.' },
        ],
      },
    },
  ],
};

async function ensurePage(db: DbClient, s: AcademySeed): Promise<string> {
  const existing = await db.pageTranslation.findFirst({ where: { locale: 'tr', slug: s.pageSlug, page: { deletedAt: null } }, select: { pageId: true } });
  if (existing) return existing.pageId;
  const page = await db.page.create({
    data: {
      template: 'LANDING',
      translations: {
        create: {
          locale: 'tr',
          title: s.pageTitle,
          slug: s.pageSlug,
          seoDescription: s.program.seoDescription,
          blocks: { create: s.blocks.map((b, position) => ({ type: b.type, data: b.data as never, position })) },
        },
      },
    },
    include: { translations: true },
  });
  const t = page.translations[0]!;
  const snapshot = {
    title: s.pageTitle,
    slug: s.pageSlug,
    template: 'LANDING',
    seoTitle: null,
    seoDescription: s.program.seoDescription,
    ogImageId: null,
    noindex: true,
    blocks: s.blocks.map((b) => ({ ...b, isVisible: true })),
  };
  const rev = await db.contentRevision.create({ data: { entityType: 'PAGE', translationId: t.id, locale: 'tr', kind: 'PUBLISH', snapshot: snapshot as never, note: 'Tasarım dosyasından ilk kurulum' } });
  await db.pageTranslation.update({
    where: { id: t.id },
    data: { publishedRevisionId: rev.id, publishedSlug: s.pageSlug, publishedAt: new Date(), status: 'PUBLISHED', hasUnpublishedChanges: false, noindex: true },
  });
  return page.id;
}

export async function seedAcademy(db: DbClient): Promise<void> {
  for (const s of [WORKSHOP, SOLO]) {
    const exists = await db.program.findFirst({ where: { slug: s.program.slug }, select: { id: true } });
    if (exists) continue;
    const pageId = await ensurePage(db, s);
    const { sku, ...p } = s.program;
    await db.program.create({
      data: {
        ...p,
        status: 'PUBLISHED',
        publishedAt: new Date(),
        landingPageId: pageId,
        product: { create: { sku, name: p.title, isActive: true, taxRateBp: 2000 } },
      },
    });
  }
}
