import 'server-only';
import { type ApiSuccess, type MeDto } from '@cozomia/shared';
import { cookies, headers } from 'next/headers';
import { cache } from 'react';
import { API_INTERNAL_URL } from '../env';
import { toApiError } from './errors';
import { internalHeaders } from './internal-headers';

/**
 * Server Component → API request, forwarding the visitor's cookies.
 * Never cached: responses are user-specific (SECURITY.md — no public caching of private data).
 */
export async function serverApi<T>(path: string): Promise<T | null> {
  const jar = await cookies();
  const res = await fetch(`${API_INTERNAL_URL}/api/v1${path}`, {
    headers: { ...internalHeaders(await headers()), cookie: jar.toString(), accept: 'application/json' },
    cache: 'no-store',
  });
  if (res.status === 401) return null;
  if (!res.ok) throw await toApiError(res);
  return (await res.json()) as T;
}

/** Current user for this request (deduplicated across layouts/pages), or null. */
export const getMe = cache(async (): Promise<MeDto | null> => {
  const res = await serverApi<ApiSuccess<MeDto>>('/me');
  return res?.data ?? null;
});

export function can(me: MeDto, permission: string): boolean {
  return me.permissions.includes('*') || me.permissions.includes(permission);
}
