import { type Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Blocks, Faq, Heading, Quotes, SecHead } from '@/components/blocks/blocks';
import { AddToCart } from '@/components/commerce/add-to-cart';
import { CmsImage } from '@/components/content/cms-image';
import { ContactForm } from '@/components/content/contact-form';
import { Icon } from '@/components/site/icon';
import { PromotionsSection } from '@/components/site/promotions-section';
import { SubNav } from '@/components/site/site-header';
import { getCollection, getForm, getSite } from '@/lib/cms';
import { getProgram, getPrograms, getPromotions } from '@/lib/commerce';
import { type Promotion } from '@/lib/promotions';
import { DELIVERY_LABEL, formatDate, formatTl, KIND_LABEL, type PublicProgram } from '@/lib/commerce-types';
import { buildMetadata } from '@/lib/seo';

export const revalidate = 60;

export async function generateStaticParams() {
  return (await getPrograms().catch(() => [])).map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const [site, p] = await Promise.all([getSite(), getProgram(slug)]);
  if (!p) return {};
  return buildMetadata({ site, title: p.seoTitle ?? p.title, seoDescription: p.seoDescription ?? p.summary ?? undefined, path: `/egitimler/${p.slug}`, ogImage: p.cover, generatedImage: `/og/egitim/${p.slug}` });
}

const LESSON_TYPE: Record<string, string> = { VIDEO: 'Video', READING: 'Okuma', LIVE: 'Canlı ders', ASSIGNMENT: 'Ödev', QUIZ: 'Test', EXTERNAL: 'Bağlantı' };
const hours = (min: number) => (min >= 60 ? `${Math.round((min / 60) * 10) / 10} sa` : `${min} dk`);

/**
 * Programme landing page in the site design. Sections are built from data — catalogue fields,
 * the published curriculum outline, cohorts, and CMS collections grouped by the programme's
 * short name (FAQ / testimonials with group = slug). The secondary navigation lists exactly the
 * sections present, under the always-visible primary navigation.
 */
/**
 * Live values for landing-page text (ADR-040): editors write {{baslangic}}, {{kontenjan}},
 * {{fiyat}}, {{sure}} or {{donem}} and the page shows the current catalogue data.
 */
function liveTokens(p: PublicProgram) {
  const next = p.cohorts.find((c) => c.purchasable) ?? p.cohorts[0];
  const price = next?.price?.amountMinor ?? p.fromMinor;
  const values: Record<string, string> = {
    baslangic: p.kind === 'LIFELONG' ? 'Hemen' : next?.startsAt ? formatDate(next.startsAt)! : 'Yakında',
    kontenjan: next ? (next.seatsLeft === null ? 'Sınırlı' : next.seatsLeft ? `${next.seatsLeft} kişi` : 'Doldu') : 'Sınırlı',
    fiyat: price !== null && price !== undefined ? formatTl(price) : 'Yakında',
    sure: p.durationMinutes ? (p.durationMinutes >= 60 ? `${Math.round(p.durationMinutes / 60)} saat` : `${p.durationMinutes} dk`) : 'Belirlenecek',
    donem: next?.name ?? 'Yeni dönem',
  };
  const fill = (v: unknown): unknown =>
    typeof v === 'string' ? v.replace(/\{\{(\w+)\}\}/g, (m, k: string) => values[k] ?? m) : Array.isArray(v) ? v.map(fill) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)])) : v;
  return fill;
}

/** Programme with a CMS landing page: its sections, live values filled in, under the education subnav. */
function LandingPage({ p, promos }: { p: PublicProgram; promos: Promotion[] }) {
  const fill = liveTokens(p);
  const blocks = p.landing!.blocks.filter((b) => b.isVisible !== false).map((b) => ({ ...b, data: fill(b.data) }));
  const links = blocks
    .map((b) => b.data as { anchor?: string; eyebrow?: string })
    .filter((d) => d.anchor && d.eyebrow)
    .map((d) => ({ label: d.eyebrow!, href: `#${d.anchor}` }));
  const enroll = blocks.find((b) => b.type === 'ENROLL')?.data as { anchor?: string } | undefined;
  return (
    <article>
      <SubNav title="Eğitimler" titleHref="/egitimler" label="Eğitim menüsü" links={links} cta={{ label: p.purchasable ? 'Kayıt ol' : 'Bilgi al', href: `#${enroll?.anchor ?? 'kayit'}` }} />
      <Blocks blocks={blocks as never} media={p.landing!.media} program={p} afterFirst={promos.length ? <PromotionsSection promos={promos} current={p.id} /> : null} />
    </article>
  );
}

export default async function ProgramPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [p, promos] = await Promise.all([getProgram(slug), getPromotions()]);
  if (!p) notFound();
  if (p.landing?.blocks.length) return <LandingPage p={p} promos={promos} />;
  const [faq, quotes, infoForm] = await Promise.all([
    getCollection('FAQ', p.slug).catch(() => []),
    getCollection('TESTIMONIAL', p.slug).catch(() => []),
    getForm('contact').catch(() => null),
  ]);
  const curriculum = p.curriculum ?? [];
  const live = curriculum.flatMap((m) => m.lessons).filter((l) => l.type === 'LIVE').length;
  const next = p.cohorts.find((c) => c.purchasable) ?? p.cohorts[0];

  const sections = [
    p.description ? { id: 'genel-bakis', label: 'Genel bakış' } : null,
    curriculum.length ? { id: 'program', label: 'Program' } : null,
    p.cohorts.length ? { id: 'donemler', label: 'Dönemler' } : null,
    quotes.length ? { id: 'gorusler', label: 'Görüşler' } : null,
    { id: 'kayit', label: 'Kayıt' },
    faq.length ? { id: 'sss', label: 'SSS' } : null,
  ].filter((s): s is { id: string; label: string } => Boolean(s));
  const num = (id: string) => String(sections.findIndex((s) => s.id === id) + 1).padStart(2, '0');

  const facts = [
    p.durationMinutes ? { value: p.durationMinutes >= 60 ? String(Math.round(p.durationMinutes / 60)) : String(p.durationMinutes), unit: p.durationMinutes >= 60 ? 'saat' : 'dk', label: 'Süre' } : null,
    curriculum.length ? { value: String(curriculum.length), unit: '', label: 'Modül' } : null,
    live ? { value: String(live), unit: '', label: 'Canlı ders' } : null,
    next?.startsAt && p.kind !== 'LIFELONG' ? { value: formatDate(next.startsAt)!, unit: '', label: 'Başlangıç', small: true } : null,
  ].filter(Boolean) as { value: string; unit: string; label: string; small?: boolean }[];

  return (
    <article>
      <SubNav title="Eğitimler" titleHref="/egitimler" label="Eğitim menüsü" links={sections.map((s) => ({ label: s.label, href: `#${s.id}` }))} cta={p.purchasable ? { label: 'Kayıt ol', href: '#kayit' } : null} />

      <header className="cz-hero">
        <div className="cz-container">
          <div className="cz-grid cz-grid--loose items-center">
            <div className="lg:col-span-7">
              <div className="cz-hero-eyebrow" data-reveal>
                <span className="cz-dot-red" />
                <span className="cz-label">
                  {KIND_LABEL[p.kind]} · {DELIVERY_LABEL[p.delivery]}
                  {p.level ? ` · ${p.level}` : ''}
                </span>
              </div>
              <h1 className={p.title.length > 40 ? 'cz-h1' : 'cz-display'} data-reveal style={{ ['--d' as string]: '.12s' }}>
                {p.title}
              </h1>
              {p.summary ? (
                <p className="cz-lead" data-reveal style={{ ['--d' as string]: '.26s' }}>
                  {p.summary}
                </p>
              ) : null}
              <div className="cz-hero-actions" data-reveal style={{ ['--d' as string]: '.4s' }}>
                <a href="#kayit" className="cz-btn cz-btn--red" data-track="cta">
                  {p.purchasable ? 'Kayıt ol' : 'Bilgi al'}
                  {p.purchasable && p.fromMinor !== null ? ` · ${formatTl(p.fromMinor)}` : ''} <Icon name="arrow" />
                </a>
                {curriculum.length ? (
                  <a href="#program" className="cz-btn cz-btn--ghost">
                    Programı incele
                  </a>
                ) : null}
              </div>
            </div>
            <div className="lg:col-span-5" data-reveal style={{ ['--d' as string]: '.26s' }}>
              {p.cover ? (
                <div className="cz-media">
                  <CmsImage media={p.cover} priority sizes="(min-width: 1024px) 40vw, 100vw" className="aspect-[4/5] w-full object-cover" />
                </div>
              ) : (
                <div className="cz-ph aspect-[4/5]">
                  <span className="cz-label">{p.title}</span>
                </div>
              )}
            </div>
          </div>
          {facts.length ? (
            <dl className="cz-stats mt-[clamp(3.5rem,2rem+4vw,6rem)]">
              {facts.map((f) => (
                <div key={f.label} data-reveal>
                  <dt className="cz-label order-2">{f.label}</dt>
                  <dd className="cz-num order-1" style={f.small ? { fontSize: 'clamp(1.75rem,1.4rem + 1vw,2.25rem)', lineHeight: 1.1 } : undefined}>
                    {f.value}
                    {f.unit ? <small>{f.unit}</small> : null}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
      </header>

      {/* Live discounts (ADR-055): this programme's own first, then others. */}
      <PromotionsSection promos={promos} current={p.id} />

      {p.description ? (
        <section id="genel-bakis" className="cz-section">
          <div className="cz-container">
            <SecHead num={num('genel-bakis')} label="Genel bakış" />
            <div className="cz-grid cz-grid--loose">
              <Heading text="Program *hakkında.*" className="lg:col-span-5" />
              <div className="flex flex-col gap-6 lg:col-span-7">
                {p.description.split(/\n{2,}/).map((para, i) => (
                  <p key={i} className={i ? 'cz-muted whitespace-pre-line text-[1.0625rem] leading-relaxed' : 'cz-lead whitespace-pre-line'} data-reveal>
                    {para}
                  </p>
                ))}
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {curriculum.length ? (
        <section id="program" className={`cz-section${p.description ? ' cz-section--tight-top' : ''}`}>
          <div className="cz-container">
            <SecHead num={num('program')} label="Program" />
            <div className="cz-grid cz-grid--loose cz-mb-l items-end">
              <Heading text={`${curriculum.length} modülde *adım adım.*`} className="lg:col-span-7" />
              <p className="cz-lead lg:col-span-5" data-reveal>
                Her modül bir öncekinin üzerine kurulur. Başlıklara dokunarak dersleri görebilirsiniz.
              </p>
            </div>
            <div className="cz-modules">
              {curriculum.map((m, i) => {
                const minutes = m.lessons.reduce((s, l) => s + (l.durationMinutes ?? 0), 0);
                const liveCount = m.lessons.filter((l) => l.type === 'LIVE').length;
                return (
                  <details key={i} className="cz-module" data-reveal>
                    <summary>
                      <span className="cz-label cz-accent">M{String(i + 1).padStart(2, '0')}</span>
                      <span className="cz-module__title">{m.title}</span>
                      <span className="cz-module__hrs cz-label cz-muted">{[minutes ? hours(minutes) : `${m.lessons.length} ders`, liveCount ? `${liveCount} canlı` : null].filter(Boolean).join(' · ')}</span>
                      <span className="cz-plus">
                        <Icon name="plus" size="sm" />
                      </span>
                    </summary>
                    <div className="cz-module__body">
                      <div>
                        {m.summary ? <p className="cz-muted mb-5">{m.summary}</p> : null}
                        <ul className="grid gap-2.5" role="list">
                          {m.lessons.map((l, j) => (
                            <li key={j} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              <span className="cz-dot-red size-1.5!" />
                              <span>{l.title}</span>
                              <span className="cz-label cz-muted">
                                {LESSON_TYPE[l.type] ?? l.type}
                                {l.durationMinutes ? ` · ${hours(l.durationMinutes)}` : ''}
                              </span>
                              {l.isPreview ? <span className="cz-tag cz-tag--red">Ücretsiz önizleme</span> : null}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </details>
                );
              })}
            </div>
          </div>
        </section>
      ) : null}

      {p.cohorts.length ? (
        <section id="donemler" className="cz-section cz-section--wash">
          <div className="cz-container">
            <SecHead num={num('donemler')} label="Dönemler" />
            <Heading text="Size uygun *dönemi* seçin." className="cz-mb-l max-w-[15em]" />
            <ul className="cz-grid" role="list">
              {p.cohorts.map((c, i) => (
                <li key={c.id} className="cz-card cz-card--split md:col-span-6 lg:col-span-4" data-reveal style={{ ['--d' as string]: `${(i % 3) * 0.08}s` }}>
                  <div className="cz-card-top">
                    <Icon name="calendar" size="lg" />
                    <span className={`cz-tag ${c.purchasable ? 'cz-tag--red' : ''}`}>{c.purchasable ? 'Kayıtlar açık' : c.seatsLeft === 0 ? 'Kontenjan doldu' : 'Kayıtlar kapalı'}</span>
                  </div>
                  <div>
                    <h3 className="cz-h3">{c.name}</h3>
                    <p className="cz-muted mt-3">
                      {c.startsAt ? formatDate(c.startsAt) : 'Tarih yakında'}
                      {c.endsAt ? ` – ${formatDate(c.endsAt)}` : ''}
                    </p>
                  </div>
                  <div className="cz-meta">
                    <div>
                      <p className="cz-label cz-muted">Ücret</p>
                      <p className="mt-1.5 font-semibold">{c.price ? formatTl(c.price.amountMinor) : '—'}</p>
                    </div>
                    <div>
                      <p className="cz-label cz-muted">Kontenjan</p>
                      <p className="mt-1.5 font-semibold">{c.seatsLeft === null ? 'Sınırsız' : c.seatsLeft ? `${c.seatsLeft} kişi` : 'Doldu'}</p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {quotes.length ? (
        <section id="gorusler" className="cz-section">
          <div className="cz-container">
            <SecHead num={num('gorusler')} label="Görüşler" />
            <Quotes items={quotes.map((t) => ({ quote: String(t.data.quote), name: t.title, role: (t.data.role as string | undefined) ?? null, cover: t.cover }))} />
          </div>
        </section>
      ) : null}

      <section id="kayit" className={`cz-section${quotes.length || !p.cohorts.length ? ' cz-section--tight-top' : ''}`}>
        <div className="cz-container">
          <SecHead num={num('kayit')} label="Kayıt" />
          <div className="cz-grid items-stretch">
            <div className="cz-card flex flex-col gap-8 lg:col-span-5" data-reveal>
              <div>
                <p className="cz-label cz-muted">{KIND_LABEL[p.kind]}</p>
                <h3 className="cz-h3 mt-3">{p.title}</h3>
              </div>
              <AddToCart program={p} />
              <p className="flex items-center justify-center gap-2 text-[0.8125rem] text-muted">
                <Icon name="lock" size="sm" /> Güvenli ödeme
              </p>
            </div>
            <div className="cz-card lg:col-span-7" data-reveal style={{ ['--d' as string]: '.08s' }}>
              <div className="flex items-center gap-3.5">
                <Icon name="chat" />
                <span className="cz-label cz-muted">Bilgi al</span>
              </div>
              <h3 className="cz-h3 mt-4">Sorularınızı yanıtlayalım.</h3>
              <p className="cz-muted mt-3 mb-8">Formu doldurun, program ve dönem tarihleriyle ilgili size dönüş yapalım.</p>
              {infoForm ? (
                <ContactForm formKey={infoForm.key} showCompany={false} />
              ) : (
                <Link href="/iletisim" className="cz-link-arrow">
                  İletişim sayfası <Icon name="arrow" size="xs" />
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>

      {faq.length ? (
        <div id="sss">
          <Faq data={{ heading: 'Sık sorulanlar', eyebrow: 'SSS', items: faq.map((f) => ({ question: f.title, answer: String(f.data.answer ?? '') })) }} chrome={{ num: num('sss'), tight: true }} />
        </div>
      ) : null}
    </article>
  );
}
