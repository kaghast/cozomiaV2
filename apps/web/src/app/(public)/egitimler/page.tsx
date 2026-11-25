import { type Metadata } from 'next';
import Link from 'next/link';
import { CmsImage } from '@/components/content/cms-image';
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
      <header className="border-b border-line">
        <div className="mx-auto max-w-6xl px-6 py-16 md:py-20">
          <h1 className="font-display text-5xl font-medium md:text-6xl">Eğitimler</h1>
          <p className="mt-5 max-w-2xl text-lg text-muted">Veri analizi, görselleştirme ve tasarım programları.</p>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-6 py-12">
        {programs.length ? (
          <ul className="grid gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
            {programs.map((p) => {
              const next = p.cohorts.find((c) => c.purchasable) ?? p.cohorts[0];
              return (
                <li key={p.id}>
                  <article className="group flex h-full flex-col">
                    <Link href={`/egitimler/${p.slug}`} className="block overflow-hidden rounded-md bg-sunken">
                      {p.cover ? (
                        <CmsImage media={p.cover} sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" className="aspect-[16/10] object-cover transition-transform duration-500 ease-cz group-hover:scale-[1.02]" />
                      ) : (
                        <div aria-hidden="true" className="aspect-[16/10]" />
                      )}
                    </Link>
                    <p className="mt-5 text-xs uppercase tracking-[0.14em] text-muted">
                      {KIND_LABEL[p.kind]} · {DELIVERY_LABEL[p.delivery]}
                    </p>
                    <h2 className="mt-3 text-xl font-semibold leading-snug tracking-tight">
                      <Link href={`/egitimler/${p.slug}`} className="underline-offset-4 hover:underline">
                        {p.title}
                      </Link>
                    </h2>
                    {p.summary ? <p className="mt-3 line-clamp-3 leading-relaxed text-muted">{p.summary}</p> : null}
                    <div className="mt-auto flex items-baseline justify-between gap-4 pt-5 text-sm">
                      <span className="text-muted">{next?.startsAt ? `Başlangıç: ${formatDate(next.startsAt)}` : p.purchasable ? 'Hemen başlayın' : 'Yeni dönem yakında'}</span>
                      {p.fromMinor !== null ? <span className="font-semibold tabular-nums">{formatTl(p.fromMinor)}</span> : null}
                    </div>
                  </article>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-muted">Yayında eğitim yok. Yeni dönemler için bizi takip edin.</p>
        )}
      </div>
    </>
  );
}
