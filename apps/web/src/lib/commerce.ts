import 'server-only';
import { cache } from 'react';
import { API_INTERNAL_URL } from './env';
import { type PublicProgram } from './commerce-types';
import { type Promotion } from './promotions';

/** Catalog reads for Server Components (ISR, same `cms` tag the API revalidates on catalog changes). */
const REVALIDATE = 60;

async function get<T>(path: string): Promise<T | null> {
  const token = process.env.INTERNAL_API_TOKEN;
  const res = await fetch(`${API_INTERNAL_URL}/api/v1/public${path}`, {
    headers: { accept: 'application/json', ...(token ? { 'x-internal-token': token } : {}) },
    next: { revalidate: REVALIDATE, tags: ['cms'] },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Catalog request failed: ${path} → HTTP ${res.status}`);
  return ((await res.json()) as { data: T }).data;
}

export const getPrograms = cache(async () => (await get<PublicProgram[]>('/programs')) ?? []);
/** Live special-day discounts (ADR-055); an empty list when the API is unreachable. */
export const getPromotions = cache(async () => (await get<Promotion[]>('/promotions').catch(() => null)) ?? []);
export const getProgram = cache((slug: string) => get<PublicProgram>(`/programs/${encodeURIComponent(slug)}`));
