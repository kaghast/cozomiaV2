import 'server-only';
import { cache } from 'react';
import { API_INTERNAL_URL } from './env';

/**
 * Public CMS reads for Server Components. No cookies/headers are read, so pages using these
 * stay statically cacheable (ISR). Everything is tagged `cms`; the API calls /api/revalidate
 * after publishing, and REVALIDATE_SECONDS is the safety net.
 */
export const REVALIDATE_SECONDS = 300;

export type { BlockDto, MediaDto, NavColumn, NavLink, NextProgram, PostSummary, PublicPage, PublicPost, SiteData } from './cms-types';
import { type MediaDto, type SiteData } from './cms-types';
import type { PostSummary, PublicPage, PublicPost } from './cms-types';

async function cmsGet<T>(path: string): Promise<T | null> {
  const token = process.env.INTERNAL_API_TOKEN;
  const res = await fetch(`${API_INTERNAL_URL}/api/v1/public${path}`, {
    headers: { accept: 'application/json', ...(token ? { 'x-internal-token': token } : {}) },
    next: { revalidate: REVALIDATE_SECONDS, tags: ['cms'] },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`CMS request failed: ${path} → HTTP ${res.status}`);
  return ((await res.json()) as { data: T }).data;
}

const FALLBACK_SITE: SiteData = {
  settings: {
    siteName: 'Cozomia',
    tagline: '',
    topBarText: 'Anlamak. Tasarlamak. Üretmek.',
    defaultSeoDescription: '',
    defaultOgImageId: null,
    contactEmail: 'bilgi@cozomia.com',
    contactPhone: '0532 682 07 17',
    address: '',
    social: { instagram: '', linkedin: '', youtube: '', x: '' },
    defaultOgImage: null,
  },
  navigation: { HEADER: [], HEADER_CTA: [], EDUCATION: [], FOOTER: [] },
};

/** Site chrome never takes the page down: if the API is unreachable, minimal defaults are used. */
export const getSite = cache(async (): Promise<SiteData> => {
  try {
    return (await cmsGet<SiteData>('/site')) ?? FALLBACK_SITE;
  } catch (err) {
    console.error('[cms] site data unavailable, using defaults:', (err as Error).message);
    return FALLBACK_SITE;
  }
});
export const getPage = cache((slug: string) => cmsGet<PublicPage>(`/pages?slug=${encodeURIComponent(slug)}`));
export const getPost = cache((slug: string) => cmsGet<PublicPost>(`/posts/${encodeURIComponent(slug)}`));
export const getForm = cache((key: string) => cmsGet<{ key: string; title: string }>(`/forms/${encodeURIComponent(key)}`));

export async function getPosts(params: { page?: number; pageSize?: number; category?: string; tag?: string }) {
  const q = new URLSearchParams();
  if (params.page) q.set('page', String(params.page));
  if (params.pageSize) q.set('pageSize', String(params.pageSize));
  if (params.category) q.set('category', params.category);
  if (params.tag) q.set('tag', params.tag);
  const token = process.env.INTERNAL_API_TOKEN;
  const res = await fetch(`${API_INTERNAL_URL}/api/v1/public/posts?${q}`, {
    headers: { accept: 'application/json', ...(token ? { 'x-internal-token': token } : {}) },
    next: { revalidate: REVALIDATE_SECONDS, tags: ['cms'] },
  });
  if (!res.ok) throw new Error(`CMS request failed: posts → HTTP ${res.status}`);
  return (await res.json()) as { data: PostSummary[]; meta: { page: number; total: number; totalPages: number } };
}

export const getTaxonomies = cache(
  async () => (await cmsGet<{ kind: 'CATEGORY' | 'TAG'; name: string; slug: string; description: string | null; postCount: number }[]>('/taxonomies')) ?? [],
);
export interface CollectionEntry {
  id: string;
  kind: 'FAQ' | 'TESTIMONIAL' | 'EVENT' | 'PROJECT' | 'SERVICE';
  title: string;
  slug: string | null;
  path: string | null;
  summary: string | null;
  group: string | null;
  startsAt: string | null;
  cover: MediaDto | null;
  data: Record<string, unknown>;
  media: Record<string, MediaDto>;
  updatedAt: string;
}

/** Published collection entries (ISR, tag `cms`). Never throws: a failing list renders nothing. */
export const getCollection = cache(async (kind: string, group?: string, limit?: number): Promise<CollectionEntry[]> => {
  const q = new URLSearchParams();
  if (group) q.set('group', group);
  if (limit) q.set('limit', String(limit));
  try {
    return (await cmsGet<CollectionEntry[]>(`/collections/${kind.toLowerCase()}${q.size ? `?${q}` : ''}`)) ?? [];
  } catch (err) {
    console.error('[cms] collection unavailable:', (err as Error).message);
    return [];
  }
});
export const getCollectionEntry = cache((kind: string, slug: string) => cmsGet<CollectionEntry>(`/collections/${kind.toLowerCase()}/${encodeURIComponent(slug)}`));

export const getSitemapEntries = () => cmsGet<{ path: string; updatedAt: string }[]>('/sitemap');
export const getRedirects = () => cmsGet<{ fromPath: string; toPath: string; statusCode: number }[]>('/redirects');
