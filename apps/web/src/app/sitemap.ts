import { type MetadataRoute } from 'next';
import { connection } from 'next/server';
import { getSitemapEntries } from '@/lib/cms';
import { SITE_URL } from '@/lib/env';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const entries = (await getSitemapEntries().catch(() => null)) ?? [];
  // Pages built in code rather than in the CMS.
  const coded = ['/labs-projeleri', '/personaloop'].map((path) => ({ url: new URL(path, SITE_URL).toString(), changeFrequency: 'weekly' as const }));
  return [...entries.map((e) => ({ url: new URL(e.path, SITE_URL).toString(), lastModified: new Date(e.updatedAt) })), ...coded];
}
