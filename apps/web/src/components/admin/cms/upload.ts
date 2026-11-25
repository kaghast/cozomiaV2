'use client';

import { COOKIES, CSRF_HEADER, type ProblemDetails } from '@cozomia/shared';
import { ApiError } from '@/lib/api/errors';
import { type MediaDto } from '@/lib/cms-types';
import { API_PUBLIC_URL } from '@/lib/env';

function csrf() {
  const raw = document.cookie
    .split('; ')
    .find((c) => c.startsWith(`${COOKIES.csrf}=`))
    ?.slice(COOKIES.csrf.length + 1);
  return decodeURIComponent(raw ?? '');
}

/**
 * Multipart upload to the media library (cookie auth + CSRF header). Uses XHR so the caller can
 * show upload progress (fetch has no upload progress events).
 */
export function uploadMedia(file: File, opts: { alt?: string; folderId?: string | null; onProgress?: (fraction: number) => void } = {}): Promise<MediaDto> {
  const body = new FormData();
  body.append('file', file);
  if (opts.alt) body.append('alt', opts.alt);
  if (opts.folderId) body.append('folderId', opts.folderId);
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_PUBLIC_URL}/api/v1/cms/media`);
    xhr.withCredentials = true;
    xhr.setRequestHeader(CSRF_HEADER, csrf());
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) opts.onProgress?.(e.loaded / e.total);
    };
    xhr.onerror = () => reject(new ApiError(0, { type: 'about:blank', status: 0, code: 'NETWORK', title: 'Bağlantı hatası; dosya yüklenemedi.' }));
    xhr.onload = () => {
      let json: unknown = null;
      try {
        json = JSON.parse(xhr.responseText);
      } catch {
        /* non-JSON error page */
      }
      if (xhr.status >= 200 && xhr.status < 300) return resolve((json as { data: MediaDto }).data);
      const problem = (json ?? { type: 'about:blank', title: `Yükleme başarısız (HTTP ${xhr.status}).`, status: xhr.status, code: 'UPLOAD_FAILED' }) as ProblemDetails;
      reject(new ApiError(xhr.status, problem));
    };
    xhr.send(body);
  });
}
