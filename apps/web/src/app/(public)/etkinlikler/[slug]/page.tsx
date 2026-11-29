import { type Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CmsImage } from '@/components/content/cms-image';
import { RichText } from '@/components/content/rich-text';
import { getCollectionEntry, getSite } from '@/lib/cms';
import { buildMetadata } from '@/lib/seo';

export const revalidate = 300;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const [site, item] = await Promise.all([getSite(), getCollectionEntry('EVENT', slug).catch(() => null)]);
  if (!item) return {};
  return buildMetadata({ site, title: item.title, seoDescription: item.summary ?? undefined, path: item.path ?? '/etkinlikler', ogImage: item.cover, generatedImage: `/og/etkinlik/${slug}` });
}

const fmt = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Europe/Istanbul' });

export default async function EventPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const e = await getCollectionEntry('EVENT', slug).catch(() => null);
  if (!e) notFound();
  const starts = e.startsAt ? new Date(e.startsAt) : null;
  const ends = e.data.endsAt ? new Date(String(e.data.endsAt)) : null;
  const past = starts ? (ends ?? starts) < new Date() : false;
  const online = e.data.isOnline === true;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: e.title,
    ...(e.summary ? { description: e.summary } : {}),
    ...(starts ? { startDate: starts.toISOString() } : {}),
    ...(ends ? { endDate: ends.toISOString() } : {}),
    eventAttendanceMode: online ? 'https://schema.org/OnlineEventAttendanceMode' : 'https://schema.org/OfflineEventAttendanceMode',
    location: online ? { '@type': 'VirtualLocation', url: (e.data.registrationUrl as string | undefined) ?? '' } : { '@type': 'Place', name: (e.data.location as string | undefined) ?? '' },
    ...(e.cover ? { image: e.cover.url } : {}),
  };
  return (
    <article>
      <header className="border-b border-line">
        <div className="mx-auto max-w-4xl px-6 py-14 md:py-20">
          <nav aria-label="Konum" className="text-sm text-muted">
            <Link href="/etkinlikler" className="hover:text-ink">
              Etkinlikler
            </Link>
          </nav>
          <h1 className="mt-4 font-display text-2xl sm:text-3xl leading-tight md:text-5xl">{e.title}</h1>
          <p className="mt-5 text-lg text-muted">
            {starts ? <time dateTime={starts.toISOString()}>{fmt.format(starts)}</time> : null}
            {online ? ' · Çevrim içi' : e.data.location ? ` · ${String(e.data.location)}` : ''}
          </p>
          {past ? <p className="mt-4 inline-block rounded-full bg-sunken px-3 py-1 text-sm">Bu etkinlik gerçekleşti.</p> : null}
          {!past && e.data.registrationUrl ? (
            <p className="mt-8">
              <a href={String(e.data.registrationUrl)} className="inline-flex rounded-md bg-ink px-5 py-3 font-medium text-paper" data-track="cta" data-track-label="Etkinlik kaydı">
                Kayıt ol
              </a>
            </p>
          ) : null}
        </div>
      </header>
      <div className="mx-auto grid max-w-4xl gap-10 px-6 py-12">
        {e.cover ? <CmsImage media={e.cover} priority sizes="(min-width: 896px) 896px, 100vw" className="aspect-[16/9] rounded-md object-cover" /> : null}
        {e.summary ? <p className="text-lg leading-relaxed">{e.summary}</p> : null}
        {e.data.body ? <RichText doc={e.data.body} /> : null}
      </div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
    </article>
  );
}
