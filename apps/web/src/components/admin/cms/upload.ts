'use client';

import { COOKIES, CSRF_HEADER } from '@cozomia/shared';
import { toApiError } from '@/lib/api/errors';
import { type MediaDto } from '@/lib/cms-types';
import { API_PUBLIC_URL } from '@/lib/env';

/** Multipart upload to the media library (cookie auth + CSRF header). */
export async function uploadMedia(file: File, alt?: string): Promise<MediaDto> {
  const body = new FormData();
  body.append('file', file);
  if (alt) body.append('alt', alt);
  const csrf = document.cookie
    .split('; ')
    .find((c) => c.startsWith(`${COOKIES.csrf}=`))
    ?.slice(COOKIES.csrf.length + 1);
  const res = await fetch(`${API_PUBLIC_URL}/api/v1/cms/media`, {
    method: 'POST',
    credentials: 'include',
    headers: { [CSRF_HEADER]: decodeURIComponent(csrf ?? '') },
    body,
  });
  if (!res.ok) throw await toApiError(res);
  return ((await res.json()) as { data: MediaDto }).data;
}
