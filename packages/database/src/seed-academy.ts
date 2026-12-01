/**
 * Academy content from the design files (ADR-040): the workshop “Yazılımcı Gibi Düşünmek”
 * (`_html/atolye-yazilimci-gibi-dusunmek.html`) and the certified programme “Yapay Zekâ Destekli
 * Solo Developer” (`_html/solo-developer.html`), plus the workshop “UX Dedektifliği” (3 hours,
 * case analyses on best practices) and the lifelong “Kapsamlı Figma Eğitimi” given with it —
 * each with a CMS landing page built from blocks.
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
    kind: 'WORKSHOP' | 'PROGRAM' | 'LIFELONG';
    delivery: 'SYNC' | 'HYBRID' | 'ASYNC';
    durationMinutes?: number;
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

const UX_DETECTIVE: AcademySeed = {
  program: {
    slug: 'ux-dedektifligi',
    title: 'Atölye: UX Dedektifliği',
    kind: 'WORKSHOP',
    delivery: 'SYNC',
    durationMinutes: 180,
    summary: "Best practice'ler üzerinden vaka analizleri yaptığımız 3 saatlik uygulamalı atölye. Bir arayüzdeki kullanılabilirlik sorunlarını ipuçlarından bulmayı ve çözüme çevirmeyi öğrenin.",
    description:
      "Best practice'ler üzerinden vaka analizleri yaptığımız 3 saatlik uygulamalı bir atölye. Gerçek ürünlerin ekranlarını birlikte inceliyor, iyi ve kötü deneyimlerin arkasındaki ipuçlarını okumayı öğreniyoruz.\n\nAtölyenin sonunda bir arayüzü sistematik biçimde değerlendirmeyi, bulgularınızı kanıtlarla desteklemeyi ve önceliklendirilmiş önerilere dönüştürmeyi bilirsiniz. Kayıtla birlikte Kapsamlı Figma Eğitimi ömür boyu erişimle hediye.",
    level: 'Başlangıç',
    seoDescription: "UX Dedektifliği: best practice'ler üzerinden vaka analizleri içeren 3 saatlik uygulamalı atölye. Hediye: ömür boyu Kapsamlı Figma Eğitimi.",
    sku: 'ATOLYE-UXD',
  },
  pageSlug: 'ux-dedektifligi-landing',
  pageTitle: 'Landing — UX Dedektifliği',
  blocks: [
    {
      type: 'HERO',
      data: {
        eyebrow: 'Atölye · 3 saat · Uygulamalı',
        title: 'UX *dedektifliği.*',
        lead: "İyi ve kötü deneyimlerin arkasındaki ipuçlarını okumayı öğrenin. Best practice'ler üzerinden gerçek ürün vakalarını inceleyip kullanılabilirlik sorunlarını birlikte çözdüğümüz uygulamalı bir atölye.",
        layout: 'orbit',
        visualLabels: 'İpucu, Kanıt, Çözüm',
        sideLabel: 'Atölye — UX Dedektifliği',
        primaryCta: { label: 'Atölyeye katıl', href: '#kayit' },
        secondaryCta: { label: 'Bilgi al', href: '#bilgi' },
        stats: [
          { value: '3', label: 'Saatlik atölye' },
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
        heading: 'Bir arayüzü *dedektif gözüyle* okumak.',
        columns: '3',
        items: [
          {
            title: 'Best practice’leri tanımak',
            text: 'Yerleşik kullanılabilirlik ilkelerini ve kanıtlanmış arayüz kalıplarını vaka üzerinde ayırt etmek.',
            icon: 'target',
            tag: '01',
            tone: 'dark',
            span: 'half',
          },
          {
            title: 'İpuçlarından sorun çıkarmak',
            text: 'Kullanıcı akışında takılma noktalarını, belirsiz etiketleri ve gereksiz adımları fark etmek.',
            icon: 'mind',
            tag: '02',
            tone: 'light',
            span: 'half',
          },
          { title: 'Bilişsel yükü ölçmek', text: 'Bir ekranın kullanıcıdan ne kadar düşünme istediğini görmek.', icon: 'layers', tag: '03', tone: 'light', span: 'auto' },
          { title: 'Erişilebilirlik ipuçları', text: 'Kontrast, odak sırası ve okunabilirlik sorunlarını hızla yakalamak.', icon: 'check-circle', tag: '04', tone: 'light', span: 'auto' },
          { title: 'Kanıtla konuşmak', text: 'Her bulguyu ekran, ilke ve etkisiyle birlikte belgelemek.', icon: 'db', tag: '05', tone: 'light', span: 'auto' },
          {
            title: 'Bulguyu öneriye çevirmek',
            text: 'Sorunları etkisine göre önceliklendirmek ve ekibin uygulayabileceği somut önerilere dönüştürmek.',
            icon: 'launch',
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
        heading: 'Üç saat, *dört vaka dosyası.*',
        intro: "Atölye boyunca anlatımla değil, vakalarla ilerleriz: önce best practice'leri birlikte okur, sonra gerçek ürünlerin ekranlarında ipuçlarını arar ve bulgularınızı bir rapora dönüştürürsünüz.",
        items: [
          { title: 'Olay yeri: iyi deneyimin anatomisi', text: "Kullanılabilirlik ilkeleri ve best practice'ler. İyi tasarlanmış bir akışın neden “kolay” hissettirdiğini çözümlemek." },
          { title: 'Vaka analizleri', text: 'Gerçek ürünlerden seçilmiş ekranlar üzerinde küçük gruplarla inceleme: sorun nerede, hangi ilkeyi çiğniyor, kullanıcıya etkisi ne?' },
          { title: 'Kendi dosyanız', text: 'Seçtiğiniz bir ürün ya da kendi projeniz üzerinde aynı yöntemi uygulamak ve bulguları kanıtlarıyla kaydetmek.' },
          { title: 'Rapor ve öneriler', text: 'Bulguları önceliklendirme, öneri yazma ve ekibe sunma; birlikte geri bildirim.' },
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
          { title: 'UX/UI tasarımcılar', text: 'Tasarımlarını gerekçeleriyle savunmak ve eleştirel bakışını keskinleştirmek isteyenler.', icon: 'pen', tone: 'light', span: 'auto' },
          { title: 'Ürün yöneticileri', text: 'Kullanılabilirlik sorunlarını erken görmek ve önceliklendirmek isteyenler.', icon: 'roadmap', tone: 'light', span: 'auto' },
          { title: 'Geliştiriciler ve girişimciler', text: 'Kendi ürününün deneyimini tasarımcı gözüyle değerlendirmek isteyenler.', icon: 'code', tone: 'light', span: 'auto' },
        ],
      },
    },
    {
      type: 'FEATURE_CARDS',
      data: {
        eyebrow: 'Hediye',
        anchor: 'hediye',
        background: 'plain',
        heading: 'Atölyeyle birlikte *ömür boyu* hediye.',
        columns: '3',
        items: [
          {
            title: 'Kapsamlı Figma Eğitimi',
            text: 'Arayüz temellerinden bileşenlere, tasarım sistemlerinden prototiplemeye Figma’yı baştan sona öğrenin. Atölye kaydınızla birlikte ömür boyu erişim hediye.',
            icon: 'gift',
            tag: 'Hediye',
            tone: 'light',
            span: 'wide',
            href: '/egitimler/kapsamli-figma-egitimi',
            linkLabel: 'Eğitimi incele',
          },
          { title: 'Ömür boyu erişim', text: 'Kendi hızınızda izleyin, istediğiniz zaman dönüp tekrar edin.', icon: 'video', tag: 'Kendi hızınızda', tone: 'dark', span: 'auto' },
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
        title: 'UX Dedektifliği',
        items: [
          { text: '3 saatlik canlı, uygulamalı atölye' },
          { text: "Best practice'ler üzerinden vaka analizleri" },
          { text: 'Kendi ürününüz ya da seçtiğiniz bir uygulama üzerinde inceleme' },
          { text: 'Hediye: Kapsamlı Figma Eğitimi — ömür boyu erişim', gift: true },
        ],
        showMeta: true,
        relatedLabel: 'Hediye eğitim',
        relatedTitle: 'Kapsamlı Figma Eğitimi',
        relatedText: 'Ömür boyu erişim · kendi hızınızda',
        relatedHref: '/egitimler/kapsamli-figma-egitimi',
        formHeading: 'Atölye hakkında soru sorun.',
        formIntro: 'Tarih, kontenjan ve kurumsal katılım için size dönüş yapalım.',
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
          { question: 'UX deneyimim olmadan katılabilir miyim?', answer: 'Evet. Atölye temel ilkelerden başlar; vakaları küçük gruplarla birlikte inceleriz. Tasarım ya da ürün geliştirmeyle ilgilenmeniz yeterli.' },
          { question: 'Atölye nasıl yapılıyor?', answer: '3 saatlik çevrimiçi canlı bir oturumdur. Bağlantı ve hazırlık notları kayıt sonrasında e-postayla iletilir.' },
          { question: 'Hediye Figma eğitimine nasıl erişeceğim?', answer: 'Atölye kaydınız tamamlandıktan sonra Kapsamlı Figma Eğitimi hesabınıza tanımlanır ve erişim bilgileri e-postayla iletilir. Erişiminiz ömür boyu geçerlidir.' },
          { question: 'Kurumsal ekip olarak katılabilir miyiz?', answer: 'Evet. Ekibinize özel bir oturum için bilgi formundan ya da kurumsal katalog sayfasından bize yazın.' },
        ],
      },
    },
  ],
};

/** Lifelong course sections (ADR-047). No price or value is invented: the cards read the live catalogue. */
const FIGMA_GIFT_SHOWCASE = {
  eyebrow: 'Hediye',
  anchor: 'hediye',
  tag: 'Ücretsiz hediye',
  heading: 'Atölyeye katılın,|*Figma eğitimi hediye.*',
  text: 'Kapsamlı Figma Eğitimi, aşağıdaki atölyelerden birine katılan herkese ücretsiz tanımlanır. Ayrıca ödeme yapmazsınız; atölye kaydınız tamamlandığında eğitim hesabınıza eklenir ve erişiminiz ömür boyu sürer.',
  perks: [{ text: 'Ömür boyu erişim' }, { text: '8 modül, kendi hızınızda video dersler' }, { text: '3 ayda bir yenilenen içerik' }, { text: 'Atölye kaydıyla otomatik tanımlanır' }],
};
const FIGMA_CONTENT_UPDATES = {
  eyebrow: 'Güncellemeler',
  anchor: 'guncellemeler',
  background: 'wash',
  heading: 'İçerik *hiç eskimez.*',
  intro: 'Figma her yıl yeni özelliklerle geliyor. Eğitimi 3 ayda bir gözden geçirip yeni özellikleri, değişen iş akışlarını ve güncel örnekleri ekliyoruz. Erişiminiz ömür boyu olduğu için her güncelleme sizin hesabınıza da gelir.',
  everyMonths: '3',
  items: [
    { icon: 'ai', title: 'Yeni Figma özellikleri', text: 'Yayınlanan özellikler (değişkenler, Dev Mode, yapay zekâ araçları…) yeni derslerle eklenir.' },
    { icon: 'layers', title: 'Güncellenen konular', text: 'Değişen arayüzler ve iş akışları için ilgili dersler yenilenir.' },
    { icon: 'pen', title: 'Yeni uygulama dosyaları', text: 'Güncel ürün örnekleriyle yeni alıştırma dosyaları eklenir.' },
  ],
};

const FIGMA: AcademySeed = {
  program: {
    slug: 'kapsamli-figma-egitimi',
    title: 'Kapsamlı Figma Eğitimi',
    kind: 'LIFELONG',
    delivery: 'ASYNC',
    summary: 'Arayüz temellerinden bileşenlere, tasarım sistemlerinden prototiplemeye Figma’yı baştan sona öğrenin. Kayıt bir kez, erişim ömür boyu.',
    description:
      'Figma’yı ilk ekrandan tasarım sistemine kadar adım adım öğreten, kendi hızınızda izlediğiniz bir eğitim. Her modülde uygulama dosyasıyla birlikte çalışırsınız.\n\nKayıt bir kez yapılır; derslere ömür boyu erişirsiniz. UX Dedektifliği atölyesine katılanlara hediye olarak tanımlanır.',
    level: 'Başlangıç → İleri',
    seoDescription: 'Kapsamlı Figma Eğitimi: arayüz temelleri, otomatik yerleşim, bileşenler, değişkenler, tasarım sistemi ve prototipleme. Ömür boyu erişim.',
    sku: 'FIGMA-OB',
  },
  pageSlug: 'kapsamli-figma-egitimi-landing',
  pageTitle: 'Landing — Kapsamlı Figma Eğitimi',
  blocks: [
    {
      type: 'HERO',
      data: {
        eyebrow: 'Ömür boyu eğitim · Kendi hızınızda',
        title: 'Kapsamlı *Figma* eğitimi.',
        lead: 'Arayüz temellerinden bileşenlere, tasarım sistemlerinden prototiplemeye Figma’yı baştan sona öğrenin. Kayıt bir kez, erişim ömür boyu.',
        layout: 'orbit',
        visualLabels: 'Tasarım, Sistem, Prototip',
        sideLabel: 'Cozomia Academy — Ömür boyu eğitim',
        primaryCta: { label: 'Eğitime kaydol', href: '#kayit' },
        secondaryCta: { label: 'Programı incele', href: '#program' },
        stats: [
          { value: 'Ömür boyu', label: 'Erişim' },
          { value: '8', label: 'Modül' },
          { value: 'Kendi hızınızda', label: 'Format' },
          { value: '1', label: 'Kendi tasarım sisteminiz' },
        ],
      },
    },
    {
      type: 'FEATURE_LIST',
      data: {
        eyebrow: 'Neden bu eğitim',
        background: 'plain',
        heading: 'Bir kez öğrenin,|*her projede* kullanın.',
        lead: 'Figma bugün ürün ekiplerinin ortak dili. Araçları tek tek ezberlemek yerine, gerçek bir ürün arayüzünü baştan sona kurarak çalışma mantığını öğrenirsiniz.',
        items: [
          { title: 'Ömür boyu erişim', text: 'Kayıt bir kez yapılır; derslere istediğiniz zaman dönüp tekrar edebilirsiniz.', icon: 'clock' },
          { title: 'Kendi hızınızda', text: 'Modül modül ilerleyen video dersler; takvim baskısı yok.', icon: 'video' },
          { title: 'Uygulayarak öğrenme', text: 'Her modülde bir uygulama dosyası; eğitim sonunda kendi tasarım sisteminiz.', icon: 'layers' },
        ],
      },
    },
    {
      type: 'MODULES',
      data: {
        eyebrow: 'Program',
        anchor: 'program',
        background: 'plain',
        heading: 'Sekiz modülde *ilk ekrandan* tasarım sistemine.',
        intro: 'Her modül bir öncekinin üzerine kurulur. Başlıklara dokunarak konuları görebilirsiniz.',
        items: [
          { title: 'Figma’ya giriş', text: 'Arayüz, dosya ve proje düzeni, çalışma alanı kısayolları, ilk ekranı kurmak.' },
          { title: 'Çerçeveler, katmanlar ve otomatik yerleşim', text: 'Frame mantığı, gruplar ve hizalama; Auto Layout ile duyarlı (responsive) yerleşimler.' },
          { title: 'Tipografi, renk ve stiller', text: 'Yazı ölçekleri, renk paletleri, efektler; stillerle tutarlılık sağlamak.' },
          { title: 'Bileşenler ve varyantlar', text: 'Yeniden kullanılabilir bileşenler, özellikler (properties), varyantlar ve örnek (instance) yönetimi.' },
          { title: 'Değişkenler ve modlar', text: 'Renk, boşluk ve metin değişkenleri; açık/koyu tema gibi modlar.' },
          { title: 'Tasarım sistemi kurmak', text: 'Token’lardan bileşen kütüphanesine; kütüphane yayınlama ve sürdürme.' },
          { title: 'Prototipleme ve etkileşimler', text: 'Akışlar, geçişler, akıllı animasyon ve etkileşimli bileşenlerle gerçeğe yakın prototipler.' },
          { title: 'İş birliği ve geliştiriciye devir', text: 'Yorumlar, sürüm geçmişi, Dev Mode ile ölçüler ve varlık aktarımı; ekiple çalışma düzeni.' },
        ],
      },
    },
    {
      type: 'STEPS',
      data: {
        eyebrow: 'Nasıl ilerlersiniz',
        anchor: 'akis',
        background: 'wash',
        heading: 'Kaydolun, izleyin, uygulayın — *istediğiniz zaman* dönün.',
        items: [
          { title: 'Kaydolun', text: 'Eğitim hesabınıza tanımlanır; erişiminiz ömür boyu geçerlidir.', icon: 'card' },
          { title: 'İzleyin', text: 'Video dersleri kendi temponuzda takip edin.', icon: 'video' },
          { title: 'Uygulayın', text: 'Her modülün uygulama dosyasıyla aynı adımları kendiniz yapın.', icon: 'pen' },
          { title: 'Sistemleştirin', text: 'Öğrendiklerinizi kendi tasarım sisteminizde bir araya getirin.', icon: 'layers' },
        ],
      },
    },
    { type: 'GIFT_SHOWCASE', data: FIGMA_GIFT_SHOWCASE },
    { type: 'CONTENT_UPDATES', data: FIGMA_CONTENT_UPDATES },
    {
      type: 'ENROLL',
      data: {
        eyebrow: 'Kayıt',
        anchor: 'kayit',
        background: 'plain',
        label: 'Ömür boyu eğitim',
        title: 'Kapsamlı Figma Eğitimi',
        items: [{ text: 'Ömür boyu erişim' }, { text: 'Kendi hızınızda video dersler' }, { text: 'Her modülde uygulama dosyası' }, { text: 'Kendi tasarım sisteminizi kurma' }],
        showMeta: false,
        relatedLabel: 'Hediye olarak da',
        relatedTitle: 'UX Dedektifliği atölyesiyle birlikte',
        relatedText: '3 saat · uygulamalı vaka analizleri',
        relatedHref: '/egitimler/ux-dedektifligi',
        formHeading: 'Sorularınızı yanıtlayalım.',
        formIntro: 'Eğitim içeriği, erişim ve kurumsal lisanslar için size dönüş yapalım.',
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
          { question: 'Ömür boyu erişim ne demek?', answer: 'Kayıt olduğunuz hesapla eğitimin derslerine süre sınırı olmadan erişirsiniz; istediğiniz zaman dönüp tekrar izleyebilirsiniz.' },
          { question: 'Daha önce Figma kullanmadım, uygun mu?', answer: 'Evet. Eğitim arayüze girişle başlar ve adım adım tasarım sistemine kadar ilerler.' },
          { question: 'UX Dedektifliği atölyesine katıldım, bu eğitime nasıl erişirim?', answer: 'Atölye kaydınız tamamlandıktan sonra eğitim hesabınıza tanımlanır ve erişim bilgileri e-postayla iletilir.' },
          { question: 'Ekibim için toplu kayıt yapabilir miyiz?', answer: 'Evet. Kurumsal lisanslar için bilgi formundan bize yazın.' },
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

interface Snapshot {
  blocks: (Block & { isVisible?: boolean })[];
  [k: string]: unknown;
}

/**
 * ADR-047 upgrade of an already seeded Figma landing page: the "Bu eğitim hediye" CTA band becomes
 * the gift showcase and a content-updates section goes before enrolment. Only touches a page whose
 * live version still has the seeded band and no unpublished edits; publishes a new revision
 * (revisions are append-only).
 */
export async function upgradeFigmaLanding(db: DbClient): Promise<boolean> {
  const t = await db.pageTranslation.findFirst({ where: { locale: 'tr', slug: FIGMA.pageSlug, page: { deletedAt: null } } });
  if (!t?.publishedRevisionId || t.hasUnpublishedChanges) return false;
  const rev = await db.contentRevision.findUnique({ where: { id: t.publishedRevisionId } });
  const snap = rev?.snapshot as unknown as Snapshot | undefined;
  if (!snap || snap.blocks.some((b) => b.type === 'GIFT_SHOWCASE')) return false;
  const at = snap.blocks.findIndex((b) => b.type === 'CTA' && b.data.tag === 'Bu eğitim hediye');
  if (at < 0) return false;
  const blocks = [...snap.blocks];
  blocks.splice(at, 1, { type: 'GIFT_SHOWCASE', data: FIGMA_GIFT_SHOWCASE, isVisible: true });
  const enroll = blocks.findIndex((b) => b.type === 'ENROLL');
  if (!blocks.some((b) => b.type === 'CONTENT_UPDATES')) blocks.splice(enroll < 0 ? blocks.length : enroll, 0, { type: 'CONTENT_UPDATES', data: FIGMA_CONTENT_UPDATES, isVisible: true });
  await db.$transaction(async (tx) => {
    await tx.pageBlock.deleteMany({ where: { translationId: t.id } });
    await tx.pageBlock.createMany({ data: blocks.map((b, position) => ({ translationId: t.id, type: b.type, data: b.data as never, position, isVisible: b.isVisible !== false })) });
    const next = await tx.contentRevision.create({
      data: { entityType: 'PAGE', translationId: t.id, locale: 'tr', kind: 'PUBLISH', snapshot: { ...snap, blocks } as never, note: 'Hediye vitrini ve içerik güncellemeleri bölümü (ADR-047)' },
    });
    await tx.pageTranslation.update({ where: { id: t.id }, data: { publishedRevisionId: next.id, publishedAt: new Date(), hasUnpublishedChanges: false } });
  });
  return true;
}

export async function seedAcademy(db: DbClient): Promise<void> {
  for (const s of [WORKSHOP, SOLO, UX_DETECTIVE, FIGMA]) {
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
  // UX Dedektifliği gives Kapsamlı Figma Eğitimi with lifetime access (ADR-041).
  const [ux, figma] = await Promise.all([
    db.program.findFirst({ where: { slug: UX_DETECTIVE.program.slug }, select: { id: true } }),
    db.program.findFirst({ where: { slug: FIGMA.program.slug }, select: { id: true } }),
  ]);
  if (ux && figma)
    await db.programGift.upsert({
      where: { programId_giftProgramId: { programId: ux.id, giftProgramId: figma.id } },
      create: { programId: ux.id, giftProgramId: figma.id },
      update: {},
    });
  await upgradeFigmaLanding(db);
}
