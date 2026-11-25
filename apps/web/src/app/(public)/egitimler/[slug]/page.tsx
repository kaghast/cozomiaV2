import { type Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CmsImage } from '@/components/content/cms-image';
import { AddToCart } from '@/components/commerce/add-to-cart';
import { getSite } from '@/lib/cms';
import { getProgram, getPrograms } from '@/lib/commerce';
import { DELIVERY_LABEL, KIND_LABEL } from '@/lib/commerce-types';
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

export default async function ProgramPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = await getProgram(slug);
  if (!p) notFound();
  const facts = [
    [ 'Tür', KIND_LABEL[p.kind] ],
    [ 'Format', DELIVERY_LABEL[p.delivery] ],
    ...(p.durationMinutes ? [[ 'Süre', p.durationMinutes >= 60 ? `${Math.round(p.durationMinutes / 60)} saat` : `${p.durationMinutes} dk` ]] : []),
    ...(p.level ? [[ 'Seviye', p.level ]] : []),
  ];
  return (
    <article>
      <header className="border-b border-line">
        <div className="mx-auto grid max-w-6xl gap-10 px-6 py-14 md:grid-cols-[1.4fr_1fr] md:py-20">
          <div>
            <nav aria-label="Konum" className="text-sm text-muted">
              <Link href="/egitimler" className="hover:text-ink">
                Eğitimler
              </Link>
            </nav>
            <h1 className="mt-4 font-display text-4xl font-medium leading-tight md:text-6xl">{p.title}</h1>
            {p.summary ? <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted">{p.summary}</p> : null}
            <dl className="mt-8 flex flex-wrap gap-x-10 gap-y-4 text-sm">
              {facts.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs uppercase tracking-[0.14em] text-muted">{k}</dt>
                  <dd className="mt-1 font-medium">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
          <aside aria-label="Kayıt" className="self-start rounded-lg border border-line bg-surface p-6">
            <AddToCart program={p} />
          </aside>
        </div>
      </header>
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-12 md:grid-cols-[1.4fr_1fr]">
        <div>
          {p.cover ? <CmsImage media={p.cover} sizes="(min-width: 768px) 60vw, 100vw" className="mb-10 aspect-[16/9] w-full rounded-md object-cover" /> : null}
          {p.description ? (
            <div className="grid gap-4 text-lg leading-relaxed">
              {p.description.split(/\n{2,}/).map((para, i) => (
                <p key={i} className="whitespace-pre-line">
                  {para}
                </p>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </article>
  );
}
