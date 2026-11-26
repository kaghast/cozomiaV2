'use client';

import { Alert, Button } from '@cozomia/ui';
import { CheckCircle2, Download, ExternalLink, FileText } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { VideoEmbed } from '@/components/content/video-embed';
import { api, refreshSession } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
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

export interface LessonMaterialView {
  id: string;
  kind: 'FILE' | 'VIDEO' | 'LINK';
  title: string;
  fileName: string | null;
  size: number | null;
  isDownloadable: boolean;
  url: string | null;
  video: { provider: 'youtube' | 'vimeo'; id: string } | null;
}

export function Materials({ materials }: { materials: LessonMaterialView[] }) {
  const [error, setError] = useState<string | null>(null);
  const videos = materials.filter((m) => m.kind === 'VIDEO' && m.video);
  const rest = materials.filter((m) => m.kind !== 'VIDEO');
  return (
    <div className="grid gap-8">
      {videos.map((v) => (
        <figure key={v.id} className="grid gap-2">
          <VideoEmbed url={v.video!.provider === 'youtube' ? `https://www.youtube.com/watch?v=${v.video!.id}` : `https://vimeo.com/${v.video!.id}`} title={v.title} />
          <figcaption className="text-sm text-muted">{v.title}</figcaption>
        </figure>
      ))}
      {rest.length ? (
        <section aria-labelledby="mat-h" className="grid gap-3">
          <h2 id="mat-h" className="text-lg font-semibold">
            Materyaller
          </h2>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <ul className="divide-y divide-line rounded-lg border border-line">
            {rest.map((m) => (
              <li key={m.id} className="flex items-center gap-3 px-4 py-3">
                {m.kind === 'FILE' ? <FileText className="size-5 text-muted" aria-hidden /> : <ExternalLink className="size-5 text-muted" aria-hidden />}
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{m.title}</span>
                  {m.fileName ? <span className="text-xs text-muted">{m.fileName}{m.size ? ` · ${Math.max(1, Math.round(m.size / 1024))} KB` : ''}</span> : null}
                </span>
                {m.kind === 'FILE' ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setError(null);
                      downloadFromApi(`/learn/materials/${m.id}/file`, m.fileName ?? 'dosya').catch((e: Error) => setError(e.message));
                    }}
                  >
                    <Download /> {m.isDownloadable ? 'İndir' : 'Görüntüle'}
                  </Button>
                ) : m.url ? (
                  <a href={m.url} target="_blank" rel="noopener noreferrer" className="text-sm font-medium underline">
                    Aç
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

export function CompleteButton({ lessonId, completed, nextHref }: { lessonId: string; completed: boolean; nextHref: string | null }) {
  const router = useRouter();
  const [done, setDone] = useState(completed);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toggle = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/learn/lessons/${lessonId}/progress`, { method: 'PUT', body: { completed: !done } });
      setDone(!done);
      if (!done && nextHref) router.push(nextHref);
      else router.refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-2">
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <Button onClick={toggle} loading={busy} variant={done ? 'outline' : 'primary'}>
        {done ? (
          <>
            <CheckCircle2 /> Tamamlandı — geri al
          </>
        ) : nextHref ? (
          'Tamamladım, sonraki derse geç'
        ) : (
          'Dersi tamamladım'
        )}
      </Button>
    </div>
  );
}

export function IcsButton({ path, label }: { path: string; label: string }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-grid gap-1">
      <Button size="sm" variant="outline" onClick={() => downloadFromApi(path, 'takvim.ics').catch((e: Error) => setError(e.message))}>
        {label}
      </Button>
      {error ? <span className="text-xs text-danger">{error}</span> : null}
    </span>
  );
}

export function CertificatePdfButton({ id }: { id: string }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-grid gap-1">
      <Button size="sm" variant="outline" onClick={() => downloadFromApi(`/learn/certificates/${id}/pdf`, 'sertifika.pdf').catch((e: Error) => setError(e.message))}>
        <Download /> PDF
      </Button>
      {error ? <span className="text-xs text-danger">{error}</span> : null}
    </span>
  );
}
