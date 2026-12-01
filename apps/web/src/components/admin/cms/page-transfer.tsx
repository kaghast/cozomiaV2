'use client';

import { COOKIES, CSRF_HEADER, ERROR_CODES } from '@cozomia/shared';
import { PAGE_TRANSFER_MAX_MB } from '@cozomia/validation';
import { Alert, Button } from '@cozomia/ui';
import { useQueryClient } from '@tanstack/react-query';
import { Download, Upload } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { AlertDialog } from 'radix-ui';
import { useRef, useState } from 'react';
import { api, refreshSession } from '@/lib/api/client';
import { ApiError, errorMessage, toApiError } from '@/lib/api/errors';
import { API_PUBLIC_URL } from '@/lib/env';

/*
 * Page export / import (ADR-052): move a page designed in one environment (e.g. local) to
 * another (production) as one JSON file that carries its images too. Imports arrive as drafts.
 */

/** One-shot message shown by the page editor after an import (kept out of the URL). */
export const PAGE_NOTICE_KEY = 'cz:page-editor-notice';

function csrf() {
  const raw = document.cookie
    .split('; ')
    .find((c) => c.startsWith(`${COOKIES.csrf}=`))
    ?.slice(COOKIES.csrf.length + 1);
  return decodeURIComponent(raw ?? '');
}

/** Downloads the page's saved working copy (with its images) as a .json file. */
export function ExportPageButton({
  pageId,
  slug,
  dirty,
}: {
  pageId: string;
  slug: string;
  dirty: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="grid gap-2">
      <Button
        variant="outline"
        size="sm"
        className="justify-self-start"
        loading={busy}
        disabled={dirty}
        title={
          dirty
            ? 'Önce taslağı kaydedin: dışa aktarım kaydedilmiş çalışma kopyasını alır.'
            : undefined
        }
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            const bundle = await api<unknown>(`/cms/pages/${pageId}/export`);
            const url = URL.createObjectURL(
              new Blob([JSON.stringify(bundle)], { type: 'application/json' }),
            );
            const a = document.createElement('a');
            a.href = url;
            a.download = `cozomia-sayfa-${slug}-${new Date().toISOString().slice(0, 10)}.json`;
            document.body.append(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 10_000);
          } catch (err) {
            setError(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Download /> Dışa aktar
      </Button>
      <p className="text-xs text-muted">
        {dirty
          ? 'Dışa aktarmak için önce taslağı kaydedin.'
          : 'Sayfayı görselleriyle birlikte tek dosya olarak indirir; başka bir ortamda “İçe aktar” ile yükleyin.'}
      </p>
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </div>
  );
}

interface ImportResult {
  page: { id: string; title: string; slug: string };
  created: boolean;
  media: { uploaded: number; reused: number };
}

async function sendImport(file: File, overwrite: boolean): Promise<ImportResult> {
  const send = () => {
    const body = new FormData();
    body.append('file', file);
    if (overwrite) body.append('overwrite', 'true');
    return fetch(`${API_PUBLIC_URL}/api/v1/cms/pages/import`, {
      method: 'POST',
      credentials: 'include',
      headers: { accept: 'application/json', [CSRF_HEADER]: csrf() },
      body,
    });
  };
  let res = await send();
  if (res.status === 401 && (await refreshSession())) res = await send();
  if (!res.ok) throw await toApiError(res);
  return ((await res.json()) as { data: ImportResult }).data;
}

/** Picks an exported .json file and imports it as a draft page (asks before replacing a page with the same address). */
export function ImportPageButton() {
  const router = useRouter();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<{ file: File; message: string } | null>(null);

  const run = async (file: File, overwrite: boolean) => {
    setBusy(true);
    setError(null);
    try {
      if (file.size > PAGE_TRANSFER_MAX_MB * 1024 * 1024)
        throw new Error(`Dosya en fazla ${PAGE_TRANSFER_MAX_MB} MB olabilir.`);
      const res = await sendImport(file, overwrite);
      setConflict(null);
      void qc.invalidateQueries({ queryKey: ['admin', 'pages'] });
      const images = res.media.uploaded + res.media.reused;
      const note = `${res.created ? 'Sayfa taslak olarak içe aktarıldı' : 'Sayfanın taslağı içe aktarılan tasarımla değiştirildi'}${images ? ` (${images} görsel)` : ''}. Kontrol edip yayınlayın.`;
      sessionStorage.setItem(PAGE_NOTICE_KEY, note);
      router.push(`/yonetim/sayfalar/${res.page.id}`);
    } catch (err) {
      if (err instanceof ApiError && err.code === ERROR_CODES.PAGE_EXISTS)
        setConflict({ file, message: errorMessage(err) });
      else setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid justify-items-end gap-2">
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void run(file, false);
        }}
      />
      <Button variant="outline" loading={busy && !conflict} onClick={() => input.current?.click()}>
        <Upload /> İçe aktar
      </Button>
      {error ? (
        <Alert tone="danger" className="max-w-md">
          {error}
        </Alert>
      ) : null}
      <AlertDialog.Root
        open={conflict !== null}
        onOpenChange={(open) => (open ? null : setConflict(null))}
      >
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="fixed inset-0 z-40 bg-ink/40 backdrop-blur-[2px]" />
          <AlertDialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(92vw,460px)] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-line bg-surface p-6 shadow-md">
            <AlertDialog.Title className="text-lg font-semibold">
              Bu adreste bir sayfa var
            </AlertDialog.Title>
            <AlertDialog.Description className="mt-2 text-sm text-muted">
              {conflict?.message} Mevcut taslak geri yüklenebilir bir sürüm olarak saklanır;
              yayındaki sayfa siz yayınlayana kadar değişmez.
            </AlertDialog.Description>
            <div className="mt-6 flex justify-end gap-2">
              <AlertDialog.Cancel asChild>
                <Button variant="outline" disabled={busy}>
                  Vazgeç
                </Button>
              </AlertDialog.Cancel>
              <Button
                variant="primary"
                loading={busy}
                onClick={() => conflict && void run(conflict.file, true)}
              >
                Taslağı değiştir
              </Button>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </div>
  );
}
