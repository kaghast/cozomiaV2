import { type Metadata } from 'next';
import Link from 'next/link';
import { CmsImage } from '@/components/content/cms-image';
import { Icon } from '@/components/site/icon';
import { PageIntro } from '@/components/site/page-intro';
import { getSite } from '@/lib/cms';
import { getPrograms } from '@/lib/commerce';
import { DELIVERY_LABEL, formatDate, formatTl, KIND_LABEL } from '@/lib/commerce-types';
import { buildMetadata } from '@/lib/seo';

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite();
  return buildMetadata({ site, title: 'Eğitimler', seoDescription: `${site.settings.siteName} eğitim programları ve atölyeleri.`, path: '/egitimler' });
}

export default async function ProgramsPage() {
  const programs = await getPrograms().catch(() => []);
  return (
    <>
      <PageIntro eyebrow="Academy · Açık eğitimler" title="Eğitimler" lead="Dönemsel, uygulamalı ve hibrit formatta programlar ve atölyeler." />
      <section className="cz-section cz-section--tight-top">
        <div className="cz-container">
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
                      <div>
                        <p className="cz-label cz-muted">Başlangıç</p>
                        <p className="mt-1.5 font-semibold">{next?.startsAt ? formatDate(next.startsAt) : p.purchasable ? 'Hemen' : 'Yakında'}</p>
                      </div>
                      <div>
                        <p className="cz-label cz-muted">Ücret</p>
                        <p className="mt-1.5 font-semibold tabular-nums">{p.fromMinor !== null ? formatTl(p.fromMinor) : '—'}</p>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="cz-muted">Yayında eğitim yok. Yeni dönemler için bizi takip edin.</p>
          )}
        </div>
      </section>
    </>
  );
}
