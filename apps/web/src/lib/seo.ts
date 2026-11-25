import { type Metadata } from 'next';
import { type MediaDto, type SiteData } from './cms';
import { SITE_URL } from './env';

/** Page metadata with canonical URL, Open Graph and robots, falling back to site defaults. */
export function buildMetadata({
  site,
  title,
  seoTitle,
  seoDescription,
  path,
  ogImage,
  noindex,
  type = 'website',
  publishedTime,
  generatedImage,
}: {
  site: SiteData;
  title: string;
  seoTitle?: string | null;
  seoDescription?: string | null;
  path: string;
  ogImage?: MediaDto | null;
  noindex?: boolean;
  type?: 'website' | 'article';
  publishedTime?: string | null;
  /** Path of a generated share card (/og/…), used when the content has no image of its own. */
  generatedImage?: string;
}): Metadata {
  const description = seoDescription || site.settings.defaultSeoDescription || undefined;
  const image = ogImage ?? (generatedImage ? null : site.settings.defaultOgImage);
  const imageUrl = image ? (image.variants.lg ?? image.variants.md ?? image).url : generatedImage ? new URL(generatedImage, SITE_URL).toString() : undefined;
  const url = new URL(path, SITE_URL).toString();
  return {
    title: seoTitle || title,
    description,
    alternates: { canonical: url },
    robots: noindex ? { index: false, follow: true } : undefined,
    openGraph: {
      type,
      url,
      title: seoTitle || title,
      description,
      siteName: site.settings.siteName,
      locale: 'tr_TR',
      ...(imageUrl ? { images: [{ url: imageUrl, alt: image?.alt ?? (seoTitle || title), ...(image ? {} : { width: 1200, height: 630 }) }] } : {}),
      ...(type === 'article' && publishedTime ? { publishedTime } : {}),
    },
    twitter: { card: imageUrl ? 'summary_large_image' : 'summary' },
  };
}

export function organizationJsonLd(site: SiteData) {
  const sameAs = Object.values(site.settings.social).filter(Boolean);
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: site.settings.siteName,
    url: SITE_URL,
    ...(site.settings.contactEmail ? { email: site.settings.contactEmail } : {}),
    ...(site.settings.contactPhone ? { telephone: site.settings.contactPhone } : {}),
    ...(sameAs.length ? { sameAs } : {}),
  };
}
