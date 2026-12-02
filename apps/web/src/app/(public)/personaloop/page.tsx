import '@/styles/personaloop.css';
import { type Metadata } from 'next';
import { Faq } from '@/components/blocks/blocks';
import { EarlyAccessForm, PrefillLink } from '@/components/labs/personaloop-form';
import { EvaluationBars, HeroSimulation, PersonaProfile, RoleplayMockup, UsabilityMockup } from '@/components/labs/personaloop-visuals';
import { Accent } from '@/components/site/accent';
import { getSite } from '@/lib/cms';
import { buildMetadata } from '@/lib/seo';

export const revalidate = 3600;

const TITLE = 'PersonaLoop — Persona oluşturun. İnsanları simüle edin. Davranışı anlayın.';
const DESCRIPTION =
  'Cozomia’nın PersonaLoop’u yapay zekâ destekli bir rol oyunu ve sentetik kullanıcı araştırması platformu: yeniden kullanılabilir personalar, davranışsal rol oyunu ve erken kullanılabilirlik keşfi tek yerde. Erken erişim listesine katılın.';

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite();
  return buildMetadata({ site, title: 'PersonaLoop', seoTitle: TITLE, seoDescription: DESCRIPTION, path: '/personaloop', generatedImage: '/og/labs/personaloop' });
}

const PROBLEMS = [
  {
    n: '01',
    title: 'Katılımcı bulmak haftalar sürer.',
    text: 'Doğru katılımcıları bulmak, oturumları planlamak ve teşvikleri ödemek her araştırma turunu yavaşlatır — çoğu zaman da erken bir prototipin geri bildirime en çok ihtiyaç duyduğu anda.',
  },
  {
    n: '02',
    title: 'Segmentleri tutarlı biçimde test etmek zordur.',
    text: 'İlk kez kullanan biri, bir uzman ve dijital becerisine pek güvenmeyen biri aynı çalışmada nadiren bir araya gelir. Aynı senaryoyu hepsiyle tekrarlamak ise daha da zordur.',
  },
  {
    n: '03',
    title: 'Rol oyunu ölçeklenmez.',
    text: 'Zor bir konuşmayı prova etmek için bir partner, bir senaryo ve bir gözlemci gerekir. Eğitmenlerin zamanı, katılımcıların çalışacak konuları tükenmeden çok önce biter.',
  },
  {
    n: '04',
    title: 'Geri bildirim geç gelir ve karşılaştırması zordur.',
    text: 'Görüşmelerden ve eğitim oturumlarından çıkan notlar farklı biçimlerde tutulur. Neyin, kimin için ve neden değiştiğini görmek güçleşir.',
  },
];

const STEPS = [
  { title: 'Personanızı oluşturun.', text: 'Bir kişiyi tarif edin ya da bir şablondan başlayın; motivasyonlarını, alışkanlıklarını ve kısıtlarını şekillendirin.' },
  { title: 'Bir senaryo seçin.', text: 'Bir satış görüşmesi, bir iş mülakatı, bir ödeme akışı ya da bir araştırma görevi. Hedefi ve zorluk düzeyini belirleyin.' },
  { title: 'Simülasyonu çalıştırın.', text: 'Personayla konuşun ya da birkaç personanın ürününüzde aynı görevi denemesine izin verin.' },
  { title: 'Sonuçları analiz edin.', text: 'Bulguları ve puanları, dayandıkları oturum anına giden bağlantılarıyla birlikte okuyun.' },
];

const USE_CASES = [
  { group: 'Ürün ve araştırma', items: [
    { title: 'UX araştırması', text: 'Katılımcı bulmadan önce görüşme kılavuzlarını prova edin, hipotezleri keşfedin.' },
    { title: 'Kullanılabilirlik testi', text: 'Farklı personaları bir akıştan geçirin, olası takılma noktalarını erkenden görün.' },
    { title: 'Ürün tasarımı', text: 'Bir ekranın iki sürümünün farklı segmentlerde nasıl karşılanabileceğini karşılaştırın.' },
    { title: 'Davranış araştırması', text: 'Senaryolar tasarlayın, persona özelliklerinin tepkileri nasıl değiştirdiğini gözlemleyin.' },
  ] },
  { group: 'Eğitim ve öğretim', items: [
    { title: 'Satış eğitimi', text: 'Zorlu alıcılarla ihtiyaç analizi görüşmelerini ve itiraz karşılamayı çalışın.' },
    { title: 'Müşteri deneyimi', text: 'Ekipleri şikâyetlere, üst kademeye taşınan sorunlara ve zor hizmet anlarına hazırlayın.' },
    { title: 'İletişim eğitimi', text: 'Geri bildirim konuşmalarını, müzakereyi ve çatışma çözümünü prova edin.' },
    { title: 'Eğitim', text: 'Öğrencilere kişisel ve yapılandırılmış geri bildirimle tekrarlanabilir simülasyonlar sunun.' },
  ] },
];

const WHY = [
  { title: 'Yeniden kullanılabilir personalar', text: 'Bir personayı bir kez oluşturun; bugün bir eğitim senaryosunda, yarın bir kullanılabilirlik çalışmasında kullanın.' },
  { title: 'Davranışsal tutarlılık', text: 'Her persona oturumlar boyunca aynı özellikleri, bilgiyi ve sınırları korur — karakterden çıkmaz.' },
  { title: 'Birden çok yapay zekâ modeli', text: 'Simülasyon katmanı modelden bağımsızdır; her senaryo kendisine uyan modelle çalışabilir.' },
  { title: 'Özel senaryo oluşturucu', text: 'Sabit bir listeden seçmek yerine kendi hedeflerinizi, bağlamınızı ve başarı ölçütlerinizi yazın.' },
  { title: 'Kanıta dayalı değerlendirme', text: 'Her puan ve bulgu, dayandığı konuşma turuna, adıma ya da ekrana bağlanır.' },
  { title: 'Sentetik ve gerçek kullanıcılı akışlar', text: 'Önce sentetik personalarla keşfedin, açık kalan soruları sonra gerçek katılımcılara götürün.' },
];

const FAQ = [
  {
    question: 'Sentetik kullanıcı nedir?',
    answer:
      'Sentetik kullanıcı; geçmişi, hedefleri, alışkanlıkları ve sınırları tanımlanmış, yapay zekâ ile çalışan bir personadır. PersonaLoop’ta sizinle bir rol oyununda konuşabilir ya da bir üründe görevleri deneyebilir; bunu yaparken profiline uygun davranır. Böyle bir kişinin nasıl davranabileceğinin simülasyonudur — gerçek bir kişi değildir.',
  },
  {
    question: 'PersonaLoop, yapay zekâ sohbet botlarından nasıl ayrılıyor?',
    answer:
      'Bir sohbet botu soruları yanıtlar. PersonaLoop personası ise tutarlı bir profile sahip belirli bir kişiyi canlandırır ve bunu, hedefi ve başarı ölçütleri olan bir senaryo içinde oturum boyunca korur. Oturumlar yalnızca bir konuşma dökümüyle değil, yapılandırılmış bir değerlendirmeyle biter.',
  },
  {
    question: 'Kendi personalarımı oluşturabilir miyim?',
    answer:
      'Evet. Persona oluşturmak, düzenlemek, çoğaltmak ve yeniden kullanmak, planlanan Persona Motoru’nun temelidir. Personaları elle ya da yapay zekâ desteğiyle oluşturabileceksiniz.',
  },
  {
    question: 'Web sitemi test edebilir miyim?',
    answer:
      'Sentetik Kullanıcı Testi Stüdyosu; web sitesi adresleri, ekran görüntüleri, prototipler ve kullanıcı akışları gibi girdileri alacak şekilde tasarlanıyor. Hangi girdilerin önce sunulacağına erken erişim katılımcılarıyla birlikte karar vereceğiz.',
  },
  {
    question: 'Personaları rol oyunu eğitimlerinde kullanabilir miyim?',
    answer:
      'Evet. Aynı personalar Rol Oyunu Stüdyosu’nda satış görüşmesi, mülakat, müzakere ve müşteri hizmetleri gibi senaryolarda kullanılabilir — her oturumun ardından değerlendirme ve kişisel geri bildirimle.',
  },
  {
    question: 'Sentetik test, gerçek kullanıcı araştırmasının yerini alır mı?',
    answer:
      'Hayır. Sentetik oturumlar fikirleri keşfetmek, çalışmalara hazırlanmak ve hızla hipotez üretmek için yararlıdır; ancak gerçek insanlarla yapılan araştırmanın yerini almaz ve istatistiksel olarak geçerli sonuçlar üretmez. PersonaLoop simülasyon bulgularını açıkça etiketler; böylece gerçek katılımcılarla doğrulanabilirler.',
  },
  {
    question: 'PersonaLoop ne zaman kullanıma açılacak?',
    answer:
      'PersonaLoop erken geliştirme aşamasında. İlk stüdyoyu birlikte şekillendirmek için ilk erken erişim katılımcılarını davet ediyoruz. Listeye katılın, test başladığında size haber verelim — henüz kesinleşmiş bir lansman tarihi yok.',
  },
];

/**
 * PersonaLoop landing page (ADR-050; Turkish since 2026-12-02): a Labs product page built in code,
 * in the site's design system, with the site header and footer. The early-access form posts to
 * /public/forms/personaloop/early-access (stored as form submissions + CRM leads).
 */
export default function PersonaLoopPage() {
  return (
    <article className="pl-page">
      {/* 1 — Hero */}
      <header className="cz-hero pl-hero">
        <div className="cz-container">
          <div className="cz-grid cz-grid--loose items-center">
            <div className="lg:col-span-6">
              <div className="cz-hero-eyebrow" data-reveal>
                <span className="cz-dot-red" />
                <span className="cz-label">PersonaLoop · Cozomia Labs · Erken erişim</span>
              </div>
              <h1 className="cz-h1" data-reveal style={{ ['--d' as string]: '.08s' }}>
                <Accent text="Fikirlerinizi *var olmayan insanlarla* test edebilseydiniz?" />
              </h1>
              <p className="cz-lead mt-6" data-reveal style={{ ['--d' as string]: '.16s' }}>
                Yapay zekâ destekli personalar oluşturun, insan etkileşimlerini simüle edin ve yayına çıkmadan önce insanların nasıl tepki verebileceğini keşfedin.
              </p>
              <ul className="pl-studios-inline" data-reveal style={{ ['--d' as string]: '.22s' }} aria-label="İki stüdyo">
                <li>
                  <span className="pl-dot pl-dot--ink" aria-hidden="true" /> Rol Oyunu Stüdyosu
                </li>
                <li>
                  <span className="pl-dot pl-dot--red" aria-hidden="true" /> Sentetik Kullanıcı Testi Stüdyosu
                </li>
              </ul>
              <div className="mt-9 flex flex-wrap gap-3" data-reveal style={{ ['--d' as string]: '.28s' }}>
                <a href="#early-access" className="cz-btn cz-btn--red" data-track="cta" data-track-label="PersonaLoop · hero · Erken erişim">
                  Erken erişim alın
                </a>
                <a href="#platform" className="cz-btn cz-btn--ghost" data-track="cta" data-track-label="PersonaLoop · hero · Platformu keşfet">
                  Platformu keşfedin
                </a>
              </div>
            </div>
            <div className="lg:col-span-6" data-reveal style={{ ['--d' as string]: '.2s' }}>
              <HeroSimulation />
            </div>
          </div>
        </div>
      </header>

      {/* 2 — The problem */}
      <section className="cz-section" aria-labelledby="pl-problem">
        <div className="cz-container">
          <SecHead n="01" label="Sorun" />
          <div className="cz-grid cz-grid--loose">
            <h2 id="pl-problem" className="cz-h2 lg:col-span-6" data-reveal>
              <Accent text="İnsanları anlamak, ürün geliştirmenin *en zor kısmı* olmamalı." />
            </h2>
            <p className="cz-lead lg:col-span-5 lg:col-start-8" data-reveal style={{ ['--d' as string]: '.1s' }}>
              Ürün ekipleri ve eğitmenler aynı darboğazla karşı karşıya: farklı insanların nasıl tepki verdiğini görmeleri gerekiyor — hem de gerçek oturumların izin verdiğinden daha erken.
            </p>
          </div>
          <ol className="pl-problems" role="list">
            {PROBLEMS.map((p, i) => (
              <li key={p.n} data-reveal style={{ ['--d' as string]: `${i * 0.06}s` }}>
                <span className="cz-label cz-accent">{p.n}</span>
                <h3 className="cz-h4 mt-4">{p.title}</h3>
                <p className="cz-muted mt-3">{p.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* 3 — Two studios */}
      <section id="platform" className="cz-section cz-section--wash" aria-labelledby="pl-studios">
        <div className="cz-container">
          <SecHead n="02" label="Platform" />
          <h2 id="pl-studios" className="cz-h2 max-w-[18em]" data-reveal>
            <Accent text="Tek platform. İnsanları simüle etmenin *iki yolu.*" />
          </h2>
          <p className="cz-lead mt-6 max-w-[38em]" data-reveal>
            İki stüdyo da aynı Persona Motoru, Simülasyon Motoru ve Değerlendirme Motoru üzerinde çalışır — bir kez oluşturduğunuz persona ikisinde de kullanılır.
          </p>

          <div className="pl-studio">
            <div className="pl-studio__copy" data-reveal>
              <p className="pl-kicker">
                <span className="pl-dot pl-dot--ink" aria-hidden="true" /> Rol Oyunu Stüdyosu
              </p>
              <h3 className="cz-h3 mt-4">Gerçek hayattaki etkileşimleri yapay zekâ destekli karakterlerle çalışın.</h3>
              <p className="cz-muted mt-4">
                Bir persona ve bir senaryo seçin — bir sözleşme yenileme müzakeresi, bir iş mülakatı, kızgın bir müşteri — ve konuşmayı yürütün. Zorluk düzeyini ayarlayın; ardından konuşma dökümüne dayanan yapılandırılmış bir değerlendirme ve kişisel geri bildirim alın.
              </p>
              <ul className="pl-list mt-6">
                <li>Senaryo oluşturucu ve hazır şablonlar</li>
                <li>Zorluk ayarları ve özel personalar</li>
                <li>Bugün yazılı konuşmalar; sesli konuşma planlanıyor</li>
                <li>Konuşma dökümleri, değerlendirme ve performans raporları</li>
              </ul>
              <PrefillLink useCase="Rol oyunu ve mesleki eğitim" className="cz-link-arrow mt-7" trackLabel="PersonaLoop · interest · Rol Oyunu Stüdyosu">
                Rol Oyunu Stüdyosu için erken erişim alın
              </PrefillLink>
            </div>
            <div data-reveal style={{ ['--d' as string]: '.1s' }}>
              <RoleplayMockup />
            </div>
          </div>

          <div className="pl-studio pl-studio--flip">
            <div className="pl-studio__copy" data-reveal>
              <p className="pl-kicker">
                <span className="pl-dot pl-dot--red" aria-hidden="true" /> Sentetik Kullanıcı Testi Stüdyosu
              </p>
              <h3 className="cz-h3 mt-4">Farklı kullanıcıların ürününüzü nasıl deneyimlediğini keşfedin.</h3>
              <p className="cz-muted mt-4">
                Stüdyoya bir prototip, ekran görüntüleri, bir adres ya da bir akış verin; personaları ve görevi seçin. Her birinin nerede duraksadığını, neyi yanlış anladığını ya da nerede vazgeçtiğini izleyin — her gözlem geldiği adıma bağlıdır.
              </p>
              <ul className="pl-list mt-6">
                <li>Görev tamamlama ve gezinme analizi</li>
                <li>Persona bazında anlama ve takılma noktaları</li>
                <li>Erişilebilirlik gözlemleri ve karşılaştırmalar</li>
                <li>Gerçek kullanıcılarla doğrulanacak öneriler</li>
              </ul>
              <PrefillLink useCase="UX araştırması ve kullanılabilirlik testi" className="cz-link-arrow mt-7" trackLabel="PersonaLoop · interest · Sentetik Kullanıcı Testi">
                Sentetik Kullanıcı Testi için erken erişim alın
              </PrefillLink>
            </div>
            <div data-reveal style={{ ['--d' as string]: '.1s' }}>
              <UsabilityMockup />
            </div>
          </div>
        </div>
      </section>

      {/* 4 — Persona engine */}
      <section className="cz-section cz-section--dark pl-engine" aria-labelledby="pl-persona">
        <div className="cz-container">
          <SecHead n="03" label="Persona Motoru" dark />
          <div className="cz-grid cz-grid--loose items-start">
            <div className="lg:col-span-5">
              <h2 id="pl-persona" className="cz-h2" data-reveal>
                <Accent text="Sıradan sohbet botları değil, *insanlar* oluşturun." />
              </h2>
              <p className="cz-lead mt-6" data-reveal>
                Bir persona, demografik bir satırdan fazlasıdır. Tutarlı bir davranış profilidir: kişinin ne istediği, ne bildiği, nasıl karar verdiği ve önüne neyin çıktığı — her oturumda aynı kalır.
              </p>
              <dl className="pl-attrs" data-reveal>
                {[
                  ['Kim olduğu', 'Demografi, eğitim, meslek, bağlam ve çevre'],
                  ['Nasıl düşündüğü', 'Kişilik özellikleri, motivasyonlar, karar verme biçimi'],
                  ['Neler yapabildiği', 'Dijital okuryazarlık, teknolojiye uyum, bilgi ve deneyim'],
                  ['Neye ihtiyaç duyduğu', 'Erişilebilirlik ihtiyaçları, kısıtlar, iletişim tercihleri'],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="pl-note mt-8" data-reveal>
                Personaları iki stüdyoda da kaydedin, düzenleyin, çoğaltın ve yeniden kullanın — elle ya da yapay zekâ desteğiyle oluşturun.
              </p>
            </div>
            <div className="lg:col-span-7" data-reveal style={{ ['--d' as string]: '.1s' }}>
              <PersonaProfile />
            </div>
          </div>
        </div>
      </section>

      {/* 5 — How it works */}
      <section className="cz-section" aria-labelledby="pl-how">
        <div className="cz-container">
          <SecHead n="04" label="Nasıl çalışır" />
          <h2 id="pl-how" className="cz-h2 max-w-[16em]" data-reveal>
            <Accent text="Personadan içgörüye *dört adımda.*" />
          </h2>
          <ol className="pl-steps" role="list">
            {STEPS.map((s, i) => (
              <li key={s.title} data-reveal style={{ ['--d' as string]: `${i * 0.08}s` }}>
                <span className="pl-steps__num" aria-hidden="true">
                  {i + 1}
                </span>
                <h3 className="cz-h4">{s.title}</h3>
                <p className="cz-muted mt-3">{s.text}</p>
              </li>
            ))}
          </ol>
          <div className="pl-engines" data-reveal>
            <p className="cz-label cz-muted">Perde arkası</p>
            <ul role="list">
              <li>
                <strong>Persona Motoru</strong> — profiller ve personanın kim olduğunun hafızası
              </li>
              <li>
                <strong>Simülasyon Motoru</strong> — senaryolar, etkileşim, model yönetimi
              </li>
              <li>
                <strong>Değerlendirme Motoru</strong> — kanıta bağlı puanlar ve bulgular
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* 6 — Use cases */}
      <section className="cz-section cz-section--wash" aria-labelledby="pl-uses">
        <div className="cz-container">
          <SecHead n="05" label="Kullanım alanları" />
          <h2 id="pl-uses" className="cz-h2 max-w-[18em]" data-reveal>
            <Accent text="*İnsanları inceleyen* insanlar için." />
          </h2>
          <div className="pl-uses">
            {USE_CASES.map((g) => (
              <div key={g.group} className="pl-uses__group">
                <p className="cz-label cz-muted">{g.group}</p>
                <ul role="list">
                  {g.items.map((u, i) => (
                    <li key={u.title} data-reveal style={{ ['--d' as string]: `${i * 0.05}s` }}>
                      <h3 className="cz-h4">{u.title}</h3>
                      <p className="cz-muted mt-2 text-[0.9375rem]">{u.text}</p>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 7 — Why PersonaLoop */}
      <section className="cz-section" aria-labelledby="pl-why">
        <div className="cz-container">
          <SecHead n="06" label="Neden PersonaLoop" />
          <div className="cz-grid cz-grid--loose">
            <div className="lg:col-span-5">
              <h2 id="pl-why" className="cz-h2" data-reveal>
                <Accent text="Tek persona kütüphanesi. *İki disiplin.*" />
              </h2>
              <p className="cz-lead mt-6" data-reveal>
                Eğitim araçları ile araştırma araçları genellikle ayrı yerlerde durur. PersonaLoop; yeniden kullanılabilir personaları, davranışsal rol oyununu ve kullanılabilirlik keşfini tek bir temelde buluşturur.
              </p>
              <div className="pl-honest mt-10" data-reveal>
                <p className="cz-label cz-accent">Simülasyon, açıkça etiketli</p>
                <p className="mt-3">
                  Sentetik oturumlar hızla keşfetmenize ve hipotez kurmanıza yardımcı olur. Gerçek insanlarla yapılan araştırmanın yerini almaz ve istatistiksel olarak geçerli sonuç üretmez — bu yüzden her simülasyon bulgusu öyle işaretlenir ve gerçek katılımcılarla kontrol edilmeye hazır olur.
                </p>
                <EvaluationBars compact />
              </div>
            </div>
            <ul className="pl-why lg:col-span-7" role="list">
              {WHY.map((w, i) => (
                <li key={w.title} data-reveal style={{ ['--d' as string]: `${(i % 2) * 0.06}s` }}>
                  <span className="cz-label cz-accent">{String(i + 1).padStart(2, '0')}</span>
                  <h3 className="cz-h4 mt-3">{w.title}</h3>
                  <p className="cz-muted mt-2">{w.text}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* 8 — Early access */}
      <section id="early-access" className="cz-section cz-section--dark pl-signup" aria-labelledby="pl-signup">
        <div className="cz-container">
          <SecHead n="07" label="Erken erişim" dark />
          <div className="cz-grid cz-grid--loose items-start">
            <div className="lg:col-span-5">
              <h2 id="pl-signup" className="cz-h2" data-reveal>
                <Accent text="PersonaLoop’un *ilk kuşağına* katılın." />
              </h2>
              <p className="cz-lead mt-6" data-reveal>
                Erken erişim listesine katılın, sentetik kullanıcı simülasyonunun geleceğini birlikte şekillendirelim.
              </p>
              <ul className="pl-list pl-list--light mt-8" data-reveal>
                <li>İlk stüdyoya erken davet</li>
                <li>Hangi senaryoların ve girdilerin önce geleceğinde söz hakkı</li>
                <li>Ara sıra ürün güncellemeleri — yalnızca isterseniz</li>
              </ul>
            </div>
            <div className="lg:col-span-7" data-reveal style={{ ['--d' as string]: '.1s' }}>
              <div className="pl-form-card">
                <EarlyAccessForm />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 9 — FAQ */}
      <Faq data={{ heading: 'Sorular, *dürüst yanıtlar.*', eyebrow: 'SSS', anchor: 'faq', background: 'plain', items: FAQ }} chrome={{ num: '08', tight: false }} />
    </article>
  );
}

function SecHead({ n, label, dark = false }: { n: string; label: string; dark?: boolean }) {
  return (
    <div className={`cz-sec-head${dark ? ' pl-sec-head--dark' : ''}`}>
      <span className="cz-label" data-reveal>
        {n}
      </span>
      <span className="cz-label" data-reveal>
        {label}
      </span>
      <span className="cz-rule" data-reveal />
    </div>
  );
}
