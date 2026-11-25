'use client';

import { type PageMeta } from '@cozomia/shared';
import { Alert, Badge, Button, Card, CardBody, ConfirmDialog, Field, Input, Select, Spinner, Textarea } from '@cozomia/ui';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { Pagination } from '@/components/admin/pagination';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { type MediaDto } from '@/lib/cms-types';
import { uploadMedia } from './upload';

const kb = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);

export function MediaLibrary({ canManage }: { canManage: boolean }) {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [filters, setFilters] = useState({ q: '', kind: '', page: 1 });
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const params = new URLSearchParams({ page: String(filters.page), pageSize: '36' });
  if (filters.q) params.set('q', filters.q);
  if (filters.kind) params.set('kind', filters.kind);
  const list = useQuery({ queryKey: ['admin', 'media', 'library', filters], queryFn: () => api<{ data: MediaDto[]; meta: PageMeta }>(`/cms/media?${params}`), placeholderData: keepPreviousData });

  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      for (const f of files) await uploadMedia(f);
    },
    onSuccess: () => {
      setError(null);
      void qc.invalidateQueries({ queryKey: ['admin', 'media'] });
    },
    onError: (e) => {
      setError(errorMessage(e));
      void qc.invalidateQueries({ queryKey: ['admin', 'media'] });
    },
  });

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <form
            role="search"
            className="flex min-w-60 flex-1 gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              setFilters((f) => ({ ...f, q: q.trim(), page: 1 }));
            }}
          >
            <Input aria-label="Medyada ara" type="search" placeholder="Dosya adı veya alt metin" value={q} onChange={(e) => setQ(e.target.value)} />
          </form>
          <Select aria-label="Tür" className="w-40" value={filters.kind} onChange={(e) => setFilters((f) => ({ ...f, kind: e.target.value, page: 1 }))}>
            <option value="">Tümü</option>
            <option value="IMAGE">Görseller</option>
            <option value="DOCUMENT">Belgeler</option>
          </Select>
          {canManage ? (
            <>
              <input
                ref={fileRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,image/avif,application/pdf"
                className="hidden"
                onChange={(e) => {
                  const files = [...(e.target.files ?? [])];
                  if (files.length) upload.mutate(files);
                  e.target.value = '';
                }}
              />
              <Button loading={upload.isPending} onClick={() => fileRef.current?.click()}>
                <Upload /> Dosya yükle
              </Button>
            </>
          ) : null}
        </div>
        <CardBody>
          {error ? <Alert tone="danger" className="mb-4">{error}</Alert> : null}
          <p className="mb-4 text-xs text-muted">JPEG, PNG, WebP, AVIF ve PDF. Görsellerin konum (EXIF) bilgileri yüklerken silinir ve web için küçültülmüş kopyaları oluşturulur.</p>
          {list.isPending ? <Spinner className="size-6" /> : null}
          {list.data && !list.data.data.length ? <p className="text-sm text-muted">Dosya bulunamadı.</p> : null}
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
            {list.data?.data.map((m) => (
              <li key={m.id}>
                <button type="button" onClick={() => setSelected(m.id)} aria-pressed={selected === m.id} className="group block w-full text-left">
                  {m.kind === 'IMAGE' ? (
                    <img src={(m.variants.sm ?? m).url} alt="" className="aspect-square w-full rounded-sm object-cover ring-accent group-aria-pressed:ring-2 group-hover:ring-2" />
                  ) : (
                    <span className="grid aspect-square w-full place-items-center rounded-sm bg-sunken text-muted ring-accent group-aria-pressed:ring-2 group-hover:ring-2">
                      <FileText className="size-8" aria-hidden="true" />
                    </span>
                  )}
                  <span className="mt-1 block truncate text-xs text-muted">{m.originalName}</span>
                </button>
              </li>
            ))}
          </ul>
        </CardBody>
        {list.data ? <Pagination meta={list.data.meta} onPage={(page) => setFilters((f) => ({ ...f, page }))} /> : null}
      </Card>
      <aside>{selected ? <MediaDetail key={selected} id={selected} canManage={canManage} onDeleted={() => setSelected(null)} /> : <p className="text-sm text-muted">Ayrıntılarını görmek için bir dosya seçin.</p>}</aside>
    </div>
  );
}

function MediaDetail({ id, canManage, onDeleted }: { id: string; canManage: boolean; onDeleted: () => void }) {
  const qc = useQueryClient();
  const detail = useQuery({ queryKey: ['admin', 'media', id], queryFn: () => api<{ data: MediaDto & { usage: string[] } }>(`/cms/media/${id}`).then((r) => r.data) });
  const [alt, setAlt] = useState<string | null>(null);
  const [caption, setCaption] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const save = useMutation({
    mutationFn: () => api(`/cms/media/${id}`, { method: 'PATCH', body: { alt: alt ?? detail.data?.alt, caption: caption ?? detail.data?.caption } }),
    onSuccess: () => {
      setNotice({ tone: 'success', text: 'Kaydedildi.' });
      void qc.invalidateQueries({ queryKey: ['admin', 'media'] });
    },
    onError: (e) => setNotice({ tone: 'danger', text: errorMessage(e) }),
  });
  if (detail.isPending) return <Spinner className="size-6" />;
  if (detail.error) return <Alert tone="danger">{errorMessage(detail.error)}</Alert>;
  const m = detail.data;
  return (
    <Card>
      <CardBody className="grid gap-4">
        {m.kind === 'IMAGE' ? <img src={(m.variants.md ?? m).url} alt={m.alt ?? ''} className="w-full rounded-sm" /> : null}
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted">Dosya</dt>
          <dd className="truncate">{m.originalName}</dd>
          <dt className="text-muted">Boyut</dt>
          <dd>
            {kb(m.size)}
            {m.width ? ` · ${m.width}×${m.height}` : ''}
          </dd>
          <dt className="text-muted">Adres</dt>
          <dd className="truncate">
            <a href={m.url} target="_blank" rel="noreferrer" className="underline">
              Aç
            </a>
          </dd>
        </dl>
        {notice ? <Alert tone={notice.tone}>{notice.text}</Alert> : null}
        <fieldset disabled={!canManage} className="grid gap-3">
          <Field id="media-alt" label="Alternatif metin" hint="Görme engelli ziyaretçiler ve arama motorları için görseli kısaca tarif edin.">
            <Input value={alt ?? m.alt ?? ''} onChange={(e) => setAlt(e.target.value)} />
          </Field>
          <Field id="media-caption" label="Açıklama">
            <Textarea rows={2} value={caption ?? m.caption ?? ''} onChange={(e) => setCaption(e.target.value)} />
          </Field>
          {canManage ? (
            <Button loading={save.isPending} onClick={() => save.mutate()} className="justify-self-start">
              Kaydet
            </Button>
          ) : null}
        </fieldset>
        <div>
          <p className="text-sm font-medium">Kullanıldığı yerler</p>
          {m.usage.length ? (
            <ul className="mt-1 flex flex-wrap gap-1">
              {m.usage.map((u) => (
                <li key={u}>
                  <Badge>{u}</Badge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">Hiçbir içerikte kullanılmıyor.</p>
          )}
        </div>
        {canManage ? (
          <ConfirmDialog
            trigger={
              <Button variant="ghost" className="justify-self-start text-danger" disabled={m.usage.length > 0}>
                Sil
              </Button>
            }
            title="Dosya silinsin mi?"
            description="Dosya kütüphaneden kaldırılır."
            confirmLabel="Sil"
            onConfirm={async () => {
              try {
                await api(`/cms/media/${id}`, { method: 'DELETE' });
                void qc.invalidateQueries({ queryKey: ['admin', 'media'] });
                onDeleted();
              } catch (e) {
                setNotice({ tone: 'danger', text: errorMessage(e) });
              }
            }}
          />
        ) : null}
      </CardBody>
    </Card>
  );
}
