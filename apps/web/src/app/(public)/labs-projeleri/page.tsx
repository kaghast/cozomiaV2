import { LABS_CATEGORIES } from '@cozomia/validation';
import { type Metadata } from 'next';
import Link from 'next/link';
import { CmsImage } from '@/components/content/cms-image';
import { Icon } from '@/components/site/icon';
import { PageIntro } from '@/components/site/page-intro';
import { type CollectionEntry, getCollection, getSite } from '@/lib/cms';
import { buildMetadata } from '@/lib/seo';

export const revalidate = 300;

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite();
  return buildMetadata({
    site,
    title: 'Tüm Labs projeleri',
    seoDescription: `${site.settings.siteName} Labs: dijital ürünlerimiz ve eğitim teknolojilerimiz.`,
    path: '/labs-projeleri',
  });
}

const ICON: Record<string, string> = { PRODUCT: 'app', EDTECH: 'academy' };

/** Every published Labs project (ADR-049), in the two Labs groups and their admin order. */
export default async function LabsProjectsPage() {
  const items = await getCollection('LABS_PROJECT');
  const groups = LABS_CATEGORIES.map((c) => ({ ...c, items: items.filter((i) => i.data.category === c.key) })).filter((g) => g.items.length);
  return (
    <>
      <PageIntro eyebrow="Labs" title="Tüm Labs *projeleri*" lead="Kendi geliştirdiğimiz dijital ürünler ve eğitimi daha etkileşimli kılan teknolojiler." />
      {groups.length ? (
        groups.map((g, gi) => (
          <section key={g.key} id={g.key === 'PRODUCT' ? 'urunler' : 'egitim-teknolojileri'} className={`cz-section${gi === 0 ? ' cz-section--tight-top' : ' cz-section--wash'}`} aria-labelledby={`labs-${g.key}`}>
            <div className="cz-container">
              <div className="cz-sec-head">
                <span className="cz-label">{String(gi + 1).padStart(2, '0')}</span>
                <span className="cz-label">{g.items.length} proje</span>
                <span className="cz-rule" />
              </div>
              <h2 id={`labs-${g.key}`} className="cz-h2" data-reveal>
                {g.label}
              </h2>
              <ul className="cz-grid mt-[clamp(2rem,1.5rem+2vw,3.5rem)] gap-y-[var(--cz-gap)]" role="list">
                {g.items.map((p, i) => (
                  <LabsCard key={p.id} item={p} icon={ICON[g.key]!} index={i} />
                ))}
              </ul>
            </div>
          </section>
        ))
      ) : (
        <div className="cz-container pb-[var(--cz-section-y)]">
          <p className="text-muted">Labs projeleri yakında burada.</p>
        </div>
      )}
    </>
  );
}

function LabsCard({ item: p, icon, index }: { item: CollectionEntry; icon: string; index: number }) {
  const href = typeof p.data.href === 'string' ? p.data.href : null;
  const badge = typeof p.data.badge === 'string' ? p.data.badge : null;
  return (
    <li className="cz-card cz-card--split cz-card--hover md:col-span-6 lg:col-span-4" data-reveal style={{ ['--d' as string]: `${(index % 3) * 0.08}s` }}>
      {p.cover ? (
        <div className="cz-media -mx-[clamp(1.5rem,1rem+1.6vw,2.5rem)] -mt-[clamp(1.5rem,1rem+1.6vw,2.5rem)] rounded-b-none">
          <CmsImage media={p.cover} sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw" className="aspect-[16/10] w-full object-cover" />
        </div>
      ) : (
        <div className="cz-card-top">
          <Icon name={icon} size="lg" />
          {badge ? <span className="cz-tag cz-tag--red">{badge}</span> : null}
        </div>
      )}
      <div>
        {p.cover && badge ? <span className="cz-tag cz-tag--red">{badge}</span> : null}
        <h3 className="cz-h3 mt-3">
          {href ? (
            <Link href={href} className="cz-card-link" target={/^https?:/.test(href) ? '_blank' : undefined} rel={/^https?:/.test(href) ? 'noopener noreferrer' : undefined}>
              {p.title}
            </Link>
          ) : (
            p.title
          )}
        </h3>
        {p.summary ? <p className="cz-muted mt-3">{p.summary}</p> : null}
      </div>
      {href ? (
        <p className="cz-link-arrow mt-auto" aria-hidden="true">
          İncele <Icon name="arrow" size="xs" />
        </p>
      ) : null}
    </li>
  );
}
