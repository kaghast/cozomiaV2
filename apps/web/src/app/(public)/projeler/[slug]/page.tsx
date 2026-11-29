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
  const [site, item] = await Promise.all([getSite(), getCollectionEntry('PROJECT', slug).catch(() => null)]);
  if (!item) return {};
  return buildMetadata({ site, title: item.title, seoDescription: item.summary ?? undefined, path: item.path ?? '/projeler', ogImage: item.cover, generatedImage: `/og/proje/${slug}` });
}

export default async function ProjectPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = await getCollectionEntry('PROJECT', slug).catch(() => null);
  if (!p) notFound();
  const gallery = (p.data.gallery as { mediaId: string; caption?: string }[] | undefined) ?? [];
  return (
    <article>
      <header className="border-b border-line">
        <div className="mx-auto max-w-6xl px-6 py-14 md:py-20">
          <nav aria-label="Konum" className="text-sm text-muted">
            <Link href="/projeler" className="hover:text-ink">
              Projeler
            </Link>
          </nav>
          <h1 className="mt-4 max-w-4xl font-display text-2xl sm:text-3xl leading-tight md:text-6xl">{p.title}</h1>
          {p.summary ? <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted">{p.summary}</p> : null}
          {p.data.client || p.data.year ? (
            <dl className="mt-8 flex flex-wrap gap-x-10 gap-y-4 text-sm">
              {p.data.client ? (
                <div>
                  <dt className="text-xs uppercase tracking-[0.14em] text-muted">Müşteri</dt>
                  <dd className="mt-1 font-medium">{String(p.data.client)}</dd>
                </div>
              ) : null}
              {p.data.year ? (
                <div>
                  <dt className="text-xs uppercase tracking-[0.14em] text-muted">Yıl</dt>
                  <dd className="mt-1 font-medium">{String(p.data.year)}</dd>
                </div>
              ) : null}
            </dl>
          ) : null}
        </div>
      </header>
      <div className="mx-auto grid max-w-6xl gap-12 px-6 py-12">
        {p.cover ? <CmsImage media={p.cover} priority sizes="(min-width: 1152px) 1152px, 100vw" className="aspect-[16/9] rounded-md object-cover" /> : null}
        {p.data.body ? <RichText doc={p.data.body} className="max-w-3xl" /> : null}
        {gallery.length ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {gallery.map((g, i) => (
              <figure key={i}>
                <CmsImage media={p.media[g.mediaId]} sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" className="aspect-[4/3] rounded-md object-cover" />
                {g.caption ? <figcaption className="mt-2 text-sm text-muted">{g.caption}</figcaption> : null}
              </figure>
            ))}
          </div>
        ) : null}
      </div>
    </article>
  );
}
