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
      <header className="border-b border-line">
        <div className="mx-auto max-w-6xl px-6 py-16 md:py-20">
          <h1 className="font-display text-5xl font-medium md:text-6xl">Projeler</h1>
          <p className="mt-5 max-w-2xl text-lg text-muted">Kurumlar ve ekiplerle yaptığımız veri, görselleştirme ve tasarım çalışmaları.</p>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-6 py-12">{items.length ? <EntryCards items={items} /> : <p className="text-muted">Yakında burada projelerimizi paylaşacağız.</p>}</div>
    </>
  );
}
