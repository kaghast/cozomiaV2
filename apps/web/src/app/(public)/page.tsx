import { type Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { CmsPage } from '@/components/content/cms-page';
import { getPage, getSite } from '@/lib/cms';
import { buildMetadata } from '@/lib/seo';

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  const [page, site] = await Promise.all([getPage(''), getSite()]);
  if (!page) return {};
  const meta = buildMetadata({ site, ...page, title: site.settings.siteName, path: '/', ogImage: page.ogImageId ? page.media[page.ogImageId] : null });
  return { ...meta, title: { absolute: page.seoTitle || site.settings.siteName } };
}

/**
 * Rendered per request (not at build time, when the API is unreachable inside Docker);
 * the CMS data itself comes from the tagged fetch cache, so this stays cheap.
 */
export default async function HomePage() {
  await connection();
  const [page, site] = await Promise.all([getPage(''), getSite()]);
  if (!page) notFound();
  return <CmsPage page={page} site={site} />;
}
