import { PageIntro } from '@/components/site/page-intro';
import { type Metadata } from 'next';
import { EntryCards } from '@/components/blocks/blocks';
import { getCollection, getSite } from '@/lib/cms';
import { buildMetadata } from '@/lib/seo';

export const revalidate = 300;

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite();
  return buildMetadata({ site, title: 'Projeler', seoDescription: `${site.settings.siteName} projeleri: veri analizi, görselleştirme ve tasarım çalışmaları.`, path: '/projeler' });
}

export default async function Page() {
  const items = await getCollection('PROJECT');
  return (
    <>
      <PageIntro eyebrow="Labs · Business" title="Projeler" lead="Kurumlar ve ekiplerle yaptığımız veri, görselleştirme ve tasarım çalışmaları." />
      <div className="cz-container pb-[var(--cz-section-y)]">{items.length ? <EntryCards items={items} /> : <p className="text-muted">Yakında burada projelerimizi paylaşacağız.</p>}</div>
    </>
  );
}
