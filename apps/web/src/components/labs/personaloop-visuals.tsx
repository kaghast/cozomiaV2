/*
 * PersonaLoop product visuals (ADR-050): static, accessible HTML/SVG mockups of the planned
 * product in the Cozomia palette (charcoal, vermilion, paper). Every mockup is labelled as an
 * illustration — no real data, no screenshots of a finished product.
 */

const PERSONAS = [
  { initials: 'EA', name: 'Elif, 52', trait: 'Öğretmen · temkinli', x: 16, y: 20, tone: 'ink' },
  { initials: 'MK', name: 'Mert, 34', trait: 'Satış lideri · şüpheci', x: 84, y: 18, tone: 'red' },
  { initials: 'SN', name: 'Selin, 23', trait: 'Öğrenci · hızlı, sabırsız', x: 90, y: 66, tone: 'ink' },
  { initials: 'DY', name: 'Deniz, 41', trait: 'Satın alma · detaycı', x: 12, y: 72, tone: 'paper' },
  { initials: 'OB', name: 'Oğuz, 67', trait: 'Emekli · dijitalde kendine güvensiz', x: 56, y: 88, tone: 'red' },
] as const;

/** Hero: several personas connected to one simulation engine, feeding both studios. */
export function HeroSimulation() {
  return (
    <figure className="pl-sim" aria-label="Çizim: PersonaLoop simülasyon motoruna bağlı, Rol Oyunu ve Sentetik Kullanıcı Testi stüdyolarını besleyen beş persona">
      <svg className="pl-sim__lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <circle cx="50" cy="50" r="22" className="pl-sim__orbit" />
        <circle cx="50" cy="50" r="38" className="pl-sim__orbit pl-sim__orbit--outer" />
        {PERSONAS.map((p) => (
          <line key={p.initials} x1="50" y1="50" x2={p.x} y2={p.y} className="pl-sim__link" />
        ))}
      </svg>
      <div className="pl-sim__core" aria-hidden="true">
        <span className="cz-label">Simülasyon</span>
        <strong>Motoru</strong>
      </div>
      {PERSONAS.map((p, i) => (
        <div key={p.initials} className="pl-sim__node" style={{ left: `${p.x}%`, top: `${p.y}%`, ['--i' as string]: i }} aria-hidden="true">
          <span className={`pl-avatar pl-avatar--${p.tone}`}>{p.initials}</span>
          <span className="pl-sim__tag">
            <strong>{p.name}</strong>
            <span>{p.trait}</span>
          </span>
        </div>
      ))}
      <figcaption className="pl-sim__out">
        <span>
          <span className="pl-dot pl-dot--ink" aria-hidden="true" /> Rol oyunu · değerlendirme hazır
        </span>
        <span>
          <span className="pl-dot pl-dot--red" aria-hidden="true" /> UX testi · 6 bulgu
        </span>
      </figcaption>
    </figure>
  );
}

function WindowBar({ title }: { title: string }) {
  return (
    <div className="pl-win__bar">
      <span className="pl-win__dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span className="pl-win__title">{title}</span>
      <span className="pl-win__badge">Temsilî</span>
    </div>
  );
}

/** Roleplay Studio: persona + scenario, conversation, evaluation summary. */
export function RoleplayMockup() {
  return (
    <figure className="pl-win" aria-label="Temsilî Rol Oyunu Stüdyosu ekranı: şüpheci bir satın alma personasıyla sözleşme yenileme müzakeresi ve değerlendirmesi">
      <WindowBar title="Rol Oyunu Stüdyosu — Yenileme müzakeresi" />
      <div className="pl-win__body pl-rp">
        <aside className="pl-rp__side">
          <p className="pl-mini-label">Persona</p>
          <div className="pl-chip-persona">
            <span className="pl-avatar pl-avatar--paper pl-avatar--sm">DY</span>
            <span>
              <strong>Deniz Yılmaz</strong>
              <span>Satın alma yöneticisi · detaycı</span>
            </span>
          </div>
          <p className="pl-mini-label mt-4">Senaryo</p>
          <p className="pl-rp__scenario">Yıllık sözleşme yenileme. Bütçe %15 kısıldı. Hedef: temel pakette indirim yapmadan müşteriyi korumak.</p>
          <p className="pl-mini-label mt-4">Zorluk</p>
          <div className="pl-seg" role="presentation">
            <span>Kolay</span>
            <span>Orta</span>
            <span className="is-on">Zor</span>
          </div>
        </aside>
        <div className="pl-rp__chat">
          <p className="pl-msg pl-msg--them">
            <span className="pl-msg__who">Deniz · 3. tur</span>
            Bizim kullanımımız azalırken sizin fiyatınız arttı. Neden yenileyelim ki?
          </p>
          <p className="pl-msg pl-msg--me">
            <span className="pl-msg__who">Siz · 4. tur</span>
            Haklısınız. Fiyatı konuşmadan önce — ekibiniz bu yıl ürünün hangi kısmını gerçekten kullandı?
          </p>
          <p className="pl-msg pl-msg--them">
            <span className="pl-msg__who">Deniz · 5. tur</span>
            Çoğunlukla raporlamayı. Açıkçası lisansların yarısı boşta kaldı.
          </p>
          <div className="pl-rp__eval">
            <div className="flex items-center justify-between gap-3">
              <p className="pl-mini-label">Değerlendirme özeti</p>
              <span className="pl-evidence">Kanıt: 4. tur</span>
            </div>
            <EvaluationBars
              rows={[
                ['Aktif dinleme', 82],
                ['Empati', 74],
                ['İkna', 58],
                ['Problem çözme', 66],
              ]}
            />
          </div>
        </div>
      </div>
    </figure>
  );
}

const FINDINGS = [
  { sev: 'high', label: 'Yüksek', who: 'Oğuz, 67', text: '“Kodunuz var mı?” bağlantısını fark etmedi; görevi yarıda bıraktı.', where: '3. adım · Sepet' },
  { sev: 'medium', label: 'Orta', who: 'Selin, 23', text: 'Kodu uyguladı ama kargo ücretinin yeniden hesaplandığını gözden kaçırdı.', where: '4. adım · Özet' },
  { sev: 'low', label: 'Düşük', who: 'Elif, 52', text: '“İndirim kodu” ile “Hediye kartı” ifadeleri arasında duraksadı.', where: '3. adım · Sepet' },
] as const;

/** Synthetic User Testing Studio: input, personas, task, findings. */
export function UsabilityMockup() {
  return (
    <figure className="pl-win" aria-label="Temsilî Sentetik Kullanıcı Testi ekranı: üç persona bir ödeme prototipinde indirim kodu uygulamayı deniyor; kullanılabilirlik bulgularıyla">
      <WindowBar title="Sentetik Kullanıcı Testi — Ödeme v2" />
      <div className="pl-win__body pl-ux">
        <div className="pl-ux__row">
          <div>
            <p className="pl-mini-label">Girdi</p>
            <p className="pl-file">
              <span aria-hidden="true">▣</span> odeme-v2.fig · 6 ekran
            </p>
          </div>
          <div>
            <p className="pl-mini-label">Personalar</p>
            <div className="pl-avatars">
              <span className="pl-avatar pl-avatar--red pl-avatar--sm">OB</span>
              <span className="pl-avatar pl-avatar--ink pl-avatar--sm">SN</span>
              <span className="pl-avatar pl-avatar--paper pl-avatar--sm">EA</span>
            </div>
          </div>
        </div>
        <div className="pl-ux__task">
          <p className="pl-mini-label">Görev</p>
          <p>Bir indirim kodu bulup uygulayın, ardından satın almayı tamamlayın.</p>
          <div className="pl-ux__progress" aria-hidden="true">
            <span style={{ width: '100%' }} />
            <span style={{ width: '62%' }} className="is-red" />
            <span style={{ width: '88%' }} />
          </div>
          <p className="pl-ux__meta">3 personadan 2’si tamamladı · medyan 6 adım</p>
        </div>
        <ul className="pl-findings" aria-label="Bulgular">
          {FINDINGS.map((f) => (
            <li key={f.text}>
              <span className={`pl-sev pl-sev--${f.sev}`}>{f.label}</span>
              <span>
                {f.text}
                <span className="pl-findings__meta">
                  {f.who} · {f.where}
                </span>
              </span>
            </li>
          ))}
        </ul>
        <p className="pl-sim-label">Simüle edilmiş oturum — gerçek katılımcılarla doğrulayın</p>
      </div>
    </figure>
  );
}

const TRAITS = [
  ['Açıklık', 38],
  ['Sorumluluk bilinci', 86],
  ['Teknolojiye sabır', 30],
  ['Güvence ihtiyacı', 78],
] as const;

/** Persona Engine: one example profile, the strongest visual of the page. */
export function PersonaProfile() {
  return (
    <figure className="pl-persona" aria-label="Örnek persona profili: Oğuz Bayram, 67, dijitalde kendine güvensiz emekli muhasebeci">
      <div className="pl-persona__head">
        <span className="pl-avatar pl-avatar--red pl-avatar--lg" aria-hidden="true">
          OB
        </span>
        <div>
          <p className="pl-mini-label">Persona · v3 · 4 senaryoda kullanıldı</p>
          <p className="pl-persona__name">Oğuz Bayram, 67</p>
          <p className="pl-persona__role">Emekli muhasebeci · İzmir’de yalnız yaşıyor · torunları için internetten alışveriş yapıyor</p>
        </div>
      </div>

      <div className="pl-persona__grid">
        <div className="pl-persona__cell">
          <p className="pl-mini-label">Kişilik</p>
          <ul className="pl-traits">
            {TRAITS.map(([k, v]) => (
              <li key={k}>
                <span>{k}</span>
                <span className="pl-trait-bar" role="img" aria-label={`100 üzerinden ${v}`}>
                  <i style={{ width: `${v}%` }} />
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="pl-persona__cell">
          <p className="pl-mini-label">Motivasyon</p>
          <p>İşleri ilk seferde doğru yapmak ister. “Kartımdan iki kez çekebilir” diye düşündüğü her şeyden kaçınır.</p>
          <p className="pl-mini-label mt-5">Dijital okuryazarlık</p>
          <div className="pl-scale">
            <span className="pl-scale__steps" role="img" aria-label="5 üzerinden 2">
              {[1, 2, 3, 4, 5].map((n) => (
                <i key={n} className={n <= 2 ? 'is-on' : undefined} />
              ))}
            </span>
            <span>Temel · tablet kullanıcısı, büyük yazı</span>
          </div>
        </div>
        <div className="pl-persona__cell">
          <p className="pl-mini-label">Davranış kalıpları</p>
          <ul className="pl-bullets">
            <li>Dokunmadan önce her etiketi okur</li>
            <li>Emin olamayınca kızını arar</li>
            <li>Küçük bağlantıları ve yalnızca simgeli düğmeleri görmezden gelir</li>
          </ul>
        </div>
        <div className="pl-persona__cell">
          <p className="pl-mini-label">Karar verme</p>
          <p>Yavaş ve dikkatli. Tanıdık markalara, canlı sohbet yerine telefon desteğine güvenir. Maliyet son anda değişirse vazgeçer.</p>
          <p className="pl-mini-label mt-5">Erişilebilirlik</p>
          <p>Okuma gözlüğü kullanır; 18 px ve üstü yazıyı, yüksek kontrastı tercih eder.</p>
        </div>
      </div>

      <div className="pl-persona__foot">
        <span>Tutarlılık kontrolü · 4 senaryonun hepsinde aynı özellikler</span>
        <span className="pl-persona__actions" aria-hidden="true">
          <span>Düzenle</span>
          <span>Çoğalt</span>
          <span>Senaryoda kullan</span>
        </span>
      </div>
    </figure>
  );
}

/** Score bars of the Evaluation Engine (values are illustrative). */
export function EvaluationBars({ rows, compact = false }: { rows?: readonly (readonly [string, number])[]; compact?: boolean }) {
  const data = rows ?? [
    ['Görev başarısı', 67],
    ['Anlaşılırlık', 54],
    ['Etkileşim sürtünmesi', 41],
  ];
  return (
    <ul className={`pl-bars${compact ? ' pl-bars--compact' : ''}`} aria-label={compact ? 'Temsilî UX ölçümleri' : 'Temsilî değerlendirme puanları'}>
      {data.map(([k, v]) => (
        <li key={k}>
          <span>{k}</span>
          <span className="pl-bars__track" aria-hidden="true">
            <i style={{ width: `${v}%` }} />
          </span>
          <span className="pl-bars__val">{v}</span>
        </li>
      ))}
    </ul>
  );
}
