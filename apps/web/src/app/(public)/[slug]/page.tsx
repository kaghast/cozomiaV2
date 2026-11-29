import { type Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { CmsPage } from '@/components/content/cms-page';
import { getPage, getSite } from '@/lib/cms';
import { buildMetadata } from '@/lib/seo';

export const revalidate = 300; // must be a literal (segment config); keep in sync with REVALIDATE_SECONDS
/** Pages are generated on first request and cached (ISR); none are prebuilt. */
export const dynamicParams = true;
export function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  if (!/^[a-z0-9-]+$/.test(slug)) return {};
  const [page, site] = await Promise.all([getPage(slug), getSite()]);
  if (!page) return {};
  return buildMetadata({ site, ...page, path: page.path, ogImage: page.ogImageId ? page.media[page.ogImageId] : null, generatedImage: page.isHome ? undefined : `/og/sayfa/${slug}` });
}

export default async function CmsSlugPage({ params }: Props) {
  const { slug } = await params;
  if (!/^[a-z0-9-]+$/.test(slug)) notFound();
  const [page, site] = await Promise.all([getPage(slug), getSite()]);
  // The home page is only served at "/".
  if (!page || page.isHome) notFound();
  // Programme landing pages live under /egitimler (ADR-040).
  if (page.programSlug) permanentRedirect(`/egitimler/${page.programSlug}`);
  return <CmsPage page={page} site={site} />;
}
