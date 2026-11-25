'use client';

import { type PageMeta } from '@cozomia/shared';
import { Alert, Button, cn, Input, Spinner } from '@cozomia/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Dialog } from 'radix-ui';
import { ImagePlus, Upload, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { type MediaDto } from '@/lib/cms-types';
import { uploadMedia } from './upload';

/** Selected image preview + dialog to pick from the library or upload a new one. */
export function MediaPicker({
  id,
  value,
  media,
  onChange,
  invalid,
}: {
  id: string;
  value: string | null | undefined;
  /** Already-known media DTOs (from the page payload) for showing the current selection. */
  media: Record<string, MediaDto>;
  onChange: (id: string | null, dto?: MediaDto) => void;
  invalid?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const current = value ? media[value] : undefined;
  return (
    <div className={cn('flex items-center gap-3 rounded-md border p-2', invalid ? 'border-danger' : 'border-line-strong')}>
      {current ? (
        <img src={(current.variants.sm ?? current).url} alt="" className="size-16 rounded-sm object-cover" />
      ) : (
        <div className="grid size-16 place-items-center rounded-sm bg-sunken text-subtle">
          <ImagePlus className="size-5" aria-hidden="true" />
        </div>
      )}
      <div className="min-w-0 flex-1 text-sm">
        {current ? (
          <>
            <p className="truncate font-medium">{current.originalName}</p>
            <p className={cn('truncate text-xs', current.alt ? 'text-muted' : 'text-warning')}>{current.alt ? `Alt metin: ${current.alt}` : 'Alt metin eksik (erişilebilirlik için ekleyin)'}</p>
          </>
        ) : value ? (
          <p className="text-muted">Seçili görsel</p>
        ) : (
          <p className="text-muted">Görsel seçilmedi</p>
        )}
      </div>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Trigger asChild>
          <Button id={id} type="button" variant="outline" size="sm">
            {value ? 'Değiştir' : 'Seç'}
          </Button>
        </Dialog.Trigger>
        <MediaDialog
          onSelect={(m) => {
            onChange(m.id, m);
            setOpen(false);
          }}
        />
      </Dialog.Root>
      {value ? (
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)} aria-label="Görseli kaldır">
          <X />
        </Button>
      ) : null}
    </div>
  );
}

function MediaDialog({ onSelect }: { onSelect: (m: MediaDto) => void }) {
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const list = useQuery({
    queryKey: ['admin', 'media', 'picker', search],
    queryFn: () => api<{ data: MediaDto[]; meta: PageMeta }>(`/cms/media?kind=IMAGE&pageSize=48${search ? `&q=${encodeURIComponent(search)}` : ''}`),
  });
  const upload = useMutation({
    mutationFn: (file: File) => uploadMedia(file),
    onSuccess: (m) => {
      void qc.invalidateQueries({ queryKey: ['admin', 'media'] });
      onSelect(m);
    },
  });

  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-40 bg-ink/40" />
      <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[85dvh] w-[min(94vw,880px)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-lg border border-line bg-surface shadow-md">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
          <Dialog.Title className="text-lg font-semibold">Görsel seç</Dialog.Title>
          <Dialog.Close asChild>
            <Button variant="ghost" size="icon" aria-label="Kapat">
              <X />
            </Button>
          </Dialog.Close>
        </div>
        <Dialog.Description className="sr-only">Medya kütüphanesinden bir görsel seçin veya yeni görsel yükleyin.</Dialog.Description>
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3">
          <form
            className="flex flex-1 gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              setSearch(q.trim());
            }}
          >
            <Input aria-label="Medyada ara" placeholder="Dosya adı veya alt metin" value={q} onChange={(e) => setQ(e.target.value)} />
            <Button type="submit" variant="outline">
              Ara
            </Button>
          </form>
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) upload.mutate(f);
              e.target.value = '';
            }}
          />
          <Button type="button" loading={upload.isPending} onClick={() => fileRef.current?.click()}>
            <Upload /> Yükle
          </Button>
        </div>
        <div className="overflow-y-auto p-5">
          {upload.error ? <Alert tone="danger" className="mb-4">{errorMessage(upload.error)}</Alert> : null}
          {list.isPending ? <Spinner className="size-6" /> : null}
          {list.error ? <Alert tone="danger">{errorMessage(list.error)}</Alert> : null}
          {list.data && !list.data.data.length ? <p className="text-sm text-muted">Henüz görsel yok. Yukarıdan yükleyebilirsiniz.</p> : null}
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-6">
            {list.data?.data.map((m) => (
              <li key={m.id}>
                <button type="button" onClick={() => onSelect(m)} className="group block w-full text-left">
                  <img src={(m.variants.sm ?? m).url} alt="" className="aspect-square w-full rounded-sm object-cover ring-accent group-hover:ring-2 group-focus-visible:ring-2" />
                  <span className="mt-1 block truncate text-xs text-muted">{m.alt || m.originalName}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  );
}
