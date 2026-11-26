import { PageIntro } from '@/components/site/page-intro';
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
      <PageIntro eyebrow="Takvim" title="Etkinlikler" lead="Yaklaşan atölyeler, söyleşiler ve buluşmalar." />
      <div className="cz-container pb-[var(--cz-section-y)]">{items.length ? <EventRows items={items} /> : <p className="text-muted">Şu anda planlanmış etkinlik yok.</p>}</div>
    </>
  );
}
