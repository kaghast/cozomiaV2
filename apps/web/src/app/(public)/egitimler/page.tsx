import { type Metadata } from 'next';
import Link from 'next/link';
import { BuyNowButton } from '@/components/commerce/add-to-cart';
import { CmsImage } from '@/components/content/cms-image';
import { Icon } from '@/components/site/icon';
import { PageIntro } from '@/components/site/page-intro';
import { PromotionsSection } from '@/components/site/promotions-section';
import { getSite } from '@/lib/cms';
import { getPrograms, getPromotions } from '@/lib/commerce';
import { DELIVERY_LABEL, formatDate, formatTl, KIND_LABEL, PROGRAM_CATEGORIES } from '@/lib/commerce-types';
import { buildMetadata } from '@/lib/seo';

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite();
  return buildMetadata({ site, title: 'Eğitimler', seoDescription: `${site.settings.siteName} eğitim programları ve atölyeleri.`, path: '/egitimler' });
}

export default async function ProgramsPage({ searchParams }: { searchParams: Promise<{ tur?: string }> }) {
  const [all, { tur }, promos] = await Promise.all([getPrograms().catch(() => []), searchParams, getPromotions()]);
  const category = PROGRAM_CATEGORIES.find((c) => c.key === tur) ?? null;
  const programs = category ? all.filter((p) => (category.kinds as readonly string[]).includes(p.kind)) : all;
  return (
    <>
      <PageIntro eyebrow="Academy · Açık eğitimler" title={category ? category.label : 'Eğitimler'} lead="Dönemsel, uygulamalı ve hibrit formatta programlar ve atölyeler." />
      <PromotionsSection promos={promos} />
      <section className="cz-section cz-section--tight-top">
        <div className="cz-container">
          <nav aria-label="Eğitim türleri" className="mb-10 flex flex-wrap gap-2">
            {[{ key: null, label: 'Tümü' }, ...PROGRAM_CATEGORIES].map((c) => {
              const active = (category?.key ?? null) === c.key;
              return (
                <Link
                  key={c.key ?? 'all'}
                  href={c.key ? `/egitimler?tur=${c.key}` : '/egitimler'}
                  aria-current={active ? 'page' : undefined}
                  className={`rounded-full border px-4 py-2 text-sm font-medium transition-colors ${active ? 'border-ink bg-ink text-paper' : 'border-line text-ink hover:border-ink'}`}
                >
                  {c.label}
                </Link>
              );
            })}
          </nav>
          {programs.length ? (
            <ul className="cz-grid" role="list">
              {programs.map((p, i) => {
                const next = p.cohorts.find((c) => c.purchasable) ?? p.cohorts[0];
                return (
                  <li key={p.id} className="cz-card cz-card--split cz-card--hover md:col-span-6 lg:col-span-4" data-reveal style={{ ['--d' as string]: `${(i % 3) * 0.08}s` }}>
                    {p.cover ? (
                      <div className="-mx-[clamp(1.5rem,1rem+1.6vw,2.5rem)] -mt-[clamp(1.5rem,1rem+1.6vw,2.5rem)] overflow-hidden">
                        <CmsImage media={p.cover} sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw" className="aspect-[16/10] w-full object-cover" />
                      </div>
                    ) : (
                      <div className="cz-card-top">
                        <Icon name={p.kind === 'WORKSHOP' ? 'mind' : 'academy'} size="lg" />
                        <span className="cz-tag cz-tag--red">{KIND_LABEL[p.kind]}</span>
                      </div>
                    )}
                    <div>
                      <p className="cz-label cz-accent">
                        {KIND_LABEL[p.kind]} · {DELIVERY_LABEL[p.delivery]}
                      </p>
                      <h2 className="cz-h3 mt-3">
                        <Link href={`/egitimler/${p.slug}`} className="cz-card-link">
                          {p.title}
                        </Link>
                      </h2>
                      {p.summary ? <p className="cz-muted mt-3 line-clamp-3">{p.summary}</p> : null}
                    </div>
                    <div className="cz-meta">
                      {p.kind === 'LIFELONG' ? (
                        // Lifelong courses have no start: the price and a direct purchase instead (ADR-047).
                        <div className="relative z-[2] flex items-center">
                          <BuyNowButton program={p} />
                        </div>
                      ) : (
                        <div>
                          <p className="cz-label cz-muted">Başlangıç</p>
                          <p className="mt-1.5 font-semibold">{next?.startsAt ? formatDate(next.startsAt) : p.purchasable ? 'Hemen' : 'Yakında'}</p>
                        </div>
                      )}
                      <div>
                        <p className="cz-label cz-muted">Ücret</p>
                        <p className="mt-1.5 font-semibold tabular-nums">
                          {p.fromMinor !== null ? formatTl(p.fromMinor) : '—'}
                          {(next?.price ?? p.price)?.regularMinor ? <s className="ml-2 text-sm font-normal text-muted">{formatTl((next?.price ?? p.price)!.regularMinor!)}</s> : null}
                        </p>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="cz-muted">
              {category ? 'Bu türde yayında eğitim yok. ' : 'Yayında eğitim yok. '}Yeni dönemler için bizi takip edin.
            </p>
          )}
        </div>
      </section>
    </>
  );
}
