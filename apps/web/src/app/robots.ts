import { type MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/env';

export default function robots(): MetadataRoute.Robots {
  // Non-production deployments must never be indexed.
  const production = process.env.APP_ENV === 'production';
  return production
    ? { rules: [{ userAgent: '*', allow: '/', disallow: ['/yonetim', '/hesabim'] }], host: SITE_URL, sitemap: new URL('/sitemap.xml', SITE_URL).toString() }
    : { rules: [{ userAgent: '*', disallow: '/' }] };
}
