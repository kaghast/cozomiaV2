import { type SiteData } from '@/lib/cms-types';
import { SITE_URL } from '@/lib/env';

/**
 * Organization + WebSite structured data for Google (ADR-058): name, logo, contact channels and
 * social profiles from Site ayarları, so search results can show the brand panel and site name.
 */
export function SiteStructuredData({ settings }: { settings: SiteData['settings'] }) {
  const sameAs = Object.values(settings.social).filter(Boolean);
  const graph = [
    {
      '@type': 'Organization',
      '@id': `${SITE_URL}/#organization`,
      name: settings.siteName,
      url: SITE_URL,
      logo: new URL('/brand/cozomia-logo-email.png', SITE_URL).toString(),
      ...(settings.contactEmail ? { email: settings.contactEmail } : {}),
      ...(settings.contactPhone ? { telephone: settings.contactPhone } : {}),
      ...(settings.address ? { address: settings.address } : {}),
      ...(sameAs.length ? { sameAs } : {}),
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      name: settings.siteName,
      url: SITE_URL,
      inLanguage: 'tr-TR',
      ...(settings.tagline ? { description: settings.tagline } : {}),
      publisher: { '@id': `${SITE_URL}/#organization` },
    },
  ];
  const json = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c');
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
