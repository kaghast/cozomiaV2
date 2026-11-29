'use client';

import { refreshSession } from './client';
import { API_PUBLIC_URL } from '@/lib/env';

/** Authenticated download (refreshes an expired session once) — files never get a public URL. */
export async function downloadFromApi(path: string, fallbackName: string) {
  const get = () => fetch(`${API_PUBLIC_URL}/api/v1${path}`, { credentials: 'include' });
  let res = await get();
  if (res.status === 401 && (await refreshSession())) res = await get();
  if (!res.ok) {
    const p = (await res.json().catch(() => ({}))) as { title?: string };
    throw new Error(p.title ?? 'Dosya indirilemedi.');
  }
  const name = decodeURIComponent(res.headers.get('content-disposition')?.match(/filename\*=UTF-8''([^;]+)/)?.[1] ?? '') || res.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1] || fallbackName;
  const inline = res.headers.get('content-disposition')?.startsWith('inline');
  const url = URL.createObjectURL(await res.blob());
  if (inline) window.open(url, '_blank', 'noopener');
  else {
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
