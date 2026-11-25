'use client';

import { COOKIES, CSRF_HEADER } from '@cozomia/shared';
import { API_PUBLIC_URL } from '../env';
import { ApiError, toApiError } from './errors';

function readCookie(name: string): string | undefined {
  return document.cookie
    .split('; ')
    .find((c) => c.startsWith(`${name}=`))
    ?.slice(name.length + 1);
}

let refreshing: Promise<boolean> | null = null;

/** One refresh at a time; concurrent 401s wait for the same rotation. */
export function refreshSession(): Promise<boolean> {
  refreshing ??= fetch(`${API_PUBLIC_URL}/api/v1/auth/refresh`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json', [CSRF_HEADER]: decodeURIComponent(readCookie(COOKIES.csrf) ?? '') },
    body: '{}',
  })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Skip the automatic refresh-and-retry (auth endpoints). */
  noRefresh?: boolean;
  headers?: Record<string, string>;
}

/**
 * Browser → API request. Sends cookies, the CSRF header and JSON; on 401 refreshes the
 * session once and retries. Throws ApiError with problem details on failure.
 */
export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const doFetch = () =>
    fetch(`${API_PUBLIC_URL}/api/v1${path}`, {
      method: options.method ?? 'GET',
      credentials: 'include',
      headers: {
        accept: 'application/json',
        ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
        [CSRF_HEADER]: decodeURIComponent(readCookie(COOKIES.csrf) ?? ''),
        ...options.headers,
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

  let res = await doFetch();
  if (res.status === 401 && !options.noRefresh && (await refreshSession())) res = await doFetch();
  if (!res.ok) throw await toApiError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export { ApiError };
