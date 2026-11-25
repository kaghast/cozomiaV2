import { type Metadata } from 'next';
import { EventRows } from '@/components/blocks/blocks';
import { getCollection, getSite } from '@/lib/cms';
import { buildMetadata } from '@/lib/seo';

export const revalidate = 300;

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite();
  return buildMetadata({ site, title: 'Etkinlikler', seoDescription: `${site.settings.siteName} etkinlikleri: atölyeler, söyleşiler ve buluşmalar.`, path: '/etkinlikler' });
}

export default async function Page() {
  const items = await getCollection('EVENT');
  return (
    <>
      <header className="border-b border-line">
        <div className="mx-auto max-w-6xl px-6 py-16 md:py-20">
          <h1 className="font-display text-5xl font-medium md:text-6xl">Etkinlikler</h1>
          <p className="mt-5 max-w-2xl text-lg text-muted">Yaklaşan atölyeler, söyleşiler ve buluşmalar.</p>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-6 py-12">{items.length ? <EventRows items={items} /> : <p className="text-muted">Şu anda planlanmış etkinlik yok.</p>}</div>
    </>
  );
}
