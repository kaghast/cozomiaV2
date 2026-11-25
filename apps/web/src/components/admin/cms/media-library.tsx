'use client';

import { type PageMeta } from '@cozomia/shared';
import { Alert, Badge, Button, Card, CardBody, cn, ConfirmDialog, Field, Input, Select, Spinner, Textarea } from '@cozomia/ui';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, FileText, FolderPlus, Pencil, Trash2, Upload, XCircle } from 'lucide-react';
import { useRef, useState } from 'react';
import { Pagination } from '@/components/admin/pagination';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { type MediaDto } from '@/lib/cms-types';
import { uploadMedia } from './upload';

const kb = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);
const UPLOAD_CONCURRENCY = 2;

interface Folder {
  id: string;
  name: string;
  count: number;
}

interface QueuedUpload {
  key: string;
  name: string;
  size: number;
  progress: number;
  status: 'waiting' | 'uploading' | 'done' | 'error';
  error?: string;
}

export function useMediaFolders() {
  return useQuery({ queryKey: ['admin', 'media', 'folders'], queryFn: () => api<{ data: Folder[] }>('/cms/media/folders').then((r) => r.data) });
}

export function MediaLibrary({ canManage }: { canManage: boolean }) {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [filters, setFilters] = useState({ q: '', kind: '', folder: '', page: 1 });
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [queue, setQueue] = useState<QueuedUpload[]>([]);
  const folders = useMediaFolders();
  const params = new URLSearchParams({ page: String(filters.page), pageSize: '36' });
  if (filters.q) params.set('q', filters.q);
  if (filters.kind) params.set('kind', filters.kind);
  if (filters.folder) params.set('folder', filters.folder);
  const list = useQuery({ queryKey: ['admin', 'media', 'library', filters], queryFn: () => api<{ data: MediaDto[]; meta: PageMeta }>(`/cms/media?${params}`), placeholderData: keepPreviousData });

  /** Uploads several files with limited concurrency and per-file progress. */
  const startUploads = async (files: File[]) => {
    const folderId = filters.folder && filters.folder !== 'none' ? filters.folder : null;
    const items = files.map((f) => ({ key: crypto.randomUUID(), name: f.name, size: f.size, progress: 0, status: 'waiting' as const }));
    setQueue((qu) => [...qu.filter((x) => x.status !== 'done'), ...items]);
    const patch = (key: string, p: Partial<QueuedUpload>) => setQueue((qu) => qu.map((x) => (x.key === key ? { ...x, ...p } : x)));
    let next = 0;
    const worker = async () => {
      while (next < files.length) {
        const i = next++;
        const item = items[i]!;
        patch(item.key, { status: 'uploading' });
        try {
          await uploadMedia(files[i]!, { folderId, onProgress: (p) => patch(item.key, { progress: p }) });
          patch(item.key, { status: 'done', progress: 1 });
        } catch (err) {
          patch(item.key, { status: 'error', error: errorMessage(err) });
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(UPLOAD_CONCURRENCY, files.length) }, worker));
    void qc.invalidateQueries({ queryKey: ['admin', 'media'] });
  };
  const uploading = queue.some((x) => x.status === 'uploading' || x.status === 'waiting');

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[180px_minmax(0,1fr)] 2xl:grid-cols-[180px_minmax(0,1fr)_340px]">
      <FolderNav folders={folders.data ?? []} current={filters.folder} canManage={canManage} onSelect={(folder) => setFilters((f) => ({ ...f, folder, page: 1 }))} />
      <Card
        onDragOver={(e) => {
          if (canManage && e.dataTransfer.types.includes('Files')) e.preventDefault();
        }}
        onDrop={(e) => {
          if (!canManage) return;
          e.preventDefault();
          const files = [...e.dataTransfer.files];
          if (files.length) void startUploads(files);
        }}
      >
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <form
            role="search"
            className="flex min-w-48 flex-1 gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              setFilters((f) => ({ ...f, q: q.trim(), page: 1 }));
            }}
          >
            <Input aria-label="Medyada ara" type="search" placeholder="Dosya adı veya alt metin" value={q} onChange={(e) => setQ(e.target.value)} />
          </form>
          <Select aria-label="Tür" className="w-36" value={filters.kind} onChange={(e) => setFilters((f) => ({ ...f, kind: e.target.value, page: 1 }))}>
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
                  if (files.length) void startUploads(files);
                  e.target.value = '';
                }}
              />
              <Button loading={uploading} onClick={() => fileRef.current?.click()}>
                <Upload /> Dosya yükle
              </Button>
            </>
          ) : null}
        </div>
        <CardBody>
          {queue.length ? <UploadQueue queue={queue} onClear={() => setQueue((qu) => qu.filter((x) => x.status === 'uploading' || x.status === 'waiting'))} /> : null}
          <p className="mb-4 text-xs text-muted">
            JPEG, PNG, WebP, AVIF ve PDF; dosyaları buraya sürükleyip bırakabilirsiniz{filters.folder && filters.folder !== 'none' ? ' (seçili klasöre yüklenir)' : ''}. Görsellerin konum (EXIF) bilgileri yüklerken silinir ve web için küçültülmüş kopyaları oluşturulur.
          </p>
          {list.isPending ? <Spinner className="size-6" /> : null}
          {list.data && !list.data.data.length ? <p className="text-sm text-muted">Dosya bulunamadı.</p> : null}
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
            {list.data?.data.map((m) => (
              <li key={m.id}>
                <button type="button" onClick={() => setSelected(m.id)} aria-pressed={selected === m.id} className="group block w-full text-left">
                  {m.kind === 'IMAGE' ? (
                    <img
                      src={(m.variants.sm ?? m).url}
                      alt=""
                      style={{ objectPosition: `${m.focalX ?? 50}% ${m.focalY ?? 50}%` }}
                      className="aspect-square w-full rounded-sm object-cover ring-accent group-aria-pressed:ring-2 group-hover:ring-2"
                    />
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
      <aside className="lg:col-start-2 2xl:col-start-auto">
        {selected ? <MediaDetail key={selected} id={selected} folders={folders.data ?? []} canManage={canManage} onDeleted={() => setSelected(null)} /> : <p className="text-sm text-muted">Ayrıntılarını görmek için bir dosya seçin.</p>}
      </aside>
    </div>
  );
}

function UploadQueue({ queue, onClear }: { queue: QueuedUpload[]; onClear: () => void }) {
  const done = queue.filter((x) => x.status === 'done').length;
  const busy = queue.some((x) => x.status === 'uploading' || x.status === 'waiting');
  return (
    <div className="mb-5 grid gap-2 rounded-md border border-line p-3" aria-live="polite">
      <div className="flex items-center justify-between text-sm">
        <span className="font-medium">
          Yükleme: {done}/{queue.length}
        </span>
        {!busy ? (
          <Button size="sm" variant="ghost" onClick={onClear}>
            Listeyi temizle
          </Button>
        ) : null}
      </div>
      <ul className="grid gap-2">
        {queue.map((x) => (
          <li key={x.key} className="grid gap-1 text-xs">
            <div className="flex items-center gap-2">
              {x.status === 'done' ? <CheckCircle2 className="size-3.5 text-success" aria-label="Yüklendi" /> : x.status === 'error' ? <XCircle className="size-3.5 text-danger" aria-label="Hata" /> : null}
              <span className="min-w-0 flex-1 truncate">{x.name}</span>
              <span className="text-muted tabular-nums">{x.status === 'waiting' ? 'Sırada' : x.status === 'error' ? 'Hata' : `${Math.round(x.progress * 100)}%`}</span>
            </div>
            {x.status === 'uploading' ? (
              <progress className="h-1 w-full accent-[var(--cz-accent)]" value={x.progress} max={1} aria-label={`${x.name} yükleniyor`} />
            ) : null}
            {x.error ? <span className="text-danger">{x.error}</span> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

function FolderNav({ folders, current, canManage, onSelect }: { folders: Folder[]; current: string; canManage: boolean; onSelect: (folder: string) => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameTo, setRenameTo] = useState('');
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin', 'media'] });
  const create = useMutation({ mutationFn: () => api('/cms/media/folders', { method: 'POST', body: { name } }), onSuccess: () => { setName(''); void refresh(); } });
  const rename = useMutation({ mutationFn: (id: string) => api(`/cms/media/folders/${id}`, { method: 'PUT', body: { name: renameTo } }), onSuccess: () => { setRenaming(null); void refresh(); } });
  const remove = useMutation({ mutationFn: (id: string) => api(`/cms/media/folders/${id}`, { method: 'DELETE' }), onSuccess: () => { onSelect(''); void refresh(); } });
  const item = (value: string, label: string, count?: number) => (
    <button type="button" aria-current={current === value ? 'true' : undefined} onClick={() => onSelect(value)} className={cn('flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-sm hover:bg-sunken', current === value && 'bg-sunken font-medium')}>
      <span className="truncate">{label}</span>
      {count !== undefined ? <span className="text-xs text-muted tabular-nums">{count}</span> : null}
    </button>
  );
  return (
    <nav aria-label="Klasörler" className="grid content-start gap-1">
      {item('', 'Tüm dosyalar')}
      {item('none', 'Klasörsüz')}
      <hr className="my-1 border-line" />
      {folders.map((f) =>
        renaming === f.id ? (
          <form
            key={f.id}
            className="flex gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              rename.mutate(f.id);
            }}
          >
            <Input aria-label="Yeni klasör adı" value={renameTo} onChange={(e) => setRenameTo(e.target.value)} autoFocus />
            <Button size="sm" type="submit">
              Tamam
            </Button>
          </form>
        ) : (
          <div key={f.id} className="group flex items-center">
            <div className="min-w-0 flex-1">{item(f.id, f.name, f.count)}</div>
            {canManage ? (
              <span className="hidden gap-0.5 group-focus-within:flex group-hover:flex">
                <button type="button" aria-label={`${f.name} klasörünü yeniden adlandır`} className="p-1 text-muted hover:text-ink" onClick={() => { setRenaming(f.id); setRenameTo(f.name); }}>
                  <Pencil className="size-3.5" />
                </button>
                <ConfirmDialog
                  trigger={
                    <button type="button" aria-label={`${f.name} klasörünü sil`} className="p-1 text-muted hover:text-danger">
                      <Trash2 className="size-3.5" />
                    </button>
                  }
                  title={`"${f.name}" klasörü silinsin mi?`}
                  description="İçindeki dosyalar silinmez, klasörsüz kalır."
                  confirmLabel="Klasörü sil"
                  onConfirm={() => remove.mutate(f.id)}
                />
              </span>
            ) : null}
          </div>
        ),
      )}
      {canManage ? (
        <form
          className="mt-2 flex gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) create.mutate();
          }}
        >
          <Input aria-label="Yeni klasör adı" placeholder="Yeni klasör" value={name} onChange={(e) => setName(e.target.value)} />
          <Button size="sm" variant="outline" type="submit" aria-label="Klasör oluştur" loading={create.isPending}>
            <FolderPlus />
          </Button>
        </form>
      ) : null}
      {create.error || rename.error || remove.error ? <Alert tone="danger">{errorMessage(create.error ?? rename.error ?? remove.error)}</Alert> : null}
    </nav>
  );
}

function MediaDetail({ id, folders, canManage, onDeleted }: { id: string; folders: Folder[]; canManage: boolean; onDeleted: () => void }) {
  const qc = useQueryClient();
  const detail = useQuery({ queryKey: ['admin', 'media', id], queryFn: () => api<{ data: MediaDto & { usage: string[] } }>(`/cms/media/${id}`).then((r) => r.data) });
  const [draft, setDraft] = useState<{ alt?: string; caption?: string; focalX?: number; focalY?: number; folderId?: string | null }>({});
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const save = useMutation({
    mutationFn: () => api(`/cms/media/${id}`, { method: 'PATCH', body: draft }),
    onSuccess: () => {
      setNotice({ tone: 'success', text: 'Kaydedildi.' });
      setDraft({});
      void qc.invalidateQueries({ queryKey: ['admin', 'media'] });
    },
    onError: (e) => setNotice({ tone: 'danger', text: errorMessage(e) }),
  });
  if (detail.isPending) return <Spinner className="size-6" />;
  if (detail.error) return <Alert tone="danger">{errorMessage(detail.error)}</Alert>;
  const m = detail.data;
  const fx = draft.focalX ?? m.focalX ?? 50;
  const fy = draft.focalY ?? m.focalY ?? 50;
  return (
    <Card>
      <CardBody className="grid gap-4">
        {m.kind === 'IMAGE' ? (
          <div className="grid gap-2">
            <div className="relative">
              <img
                src={(m.variants.md ?? m).url}
                alt={m.alt ?? ''}
                className={cn('w-full rounded-sm', canManage && 'cursor-crosshair')}
                onClick={(e) => {
                  if (!canManage) return;
                  const r = e.currentTarget.getBoundingClientRect();
                  setDraft((d) => ({ ...d, focalX: Math.round(((e.clientX - r.left) / r.width) * 100), focalY: Math.round(((e.clientY - r.top) / r.height) * 100) }));
                }}
              />
              <span aria-hidden="true" className="pointer-events-none absolute size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_2px_rgba(0,0,0,0.5)]" style={{ left: `${fx}%`, top: `${fy}%` }} />
            </div>
            {canManage ? (
              <fieldset className="grid gap-1.5">
                <legend className="text-sm font-medium">Odak noktası</legend>
                <p className="text-xs text-muted">Görsel kırpıldığında önemli kısım görünür kalsın diye görselde tıklayın ya da yüzde girin.</p>
                <div className="flex gap-2">
                  <Field id="focal-x" label="Yatay (%)">
                    <Input type="number" min={0} max={100} value={fx} onChange={(e) => setDraft((d) => ({ ...d, focalX: Math.max(0, Math.min(100, Number(e.target.value))) }))} />
                  </Field>
                  <Field id="focal-y" label="Dikey (%)">
                    <Input type="number" min={0} max={100} value={fy} onChange={(e) => setDraft((d) => ({ ...d, focalY: Math.max(0, Math.min(100, Number(e.target.value))) }))} />
                  </Field>
                </div>
                <div className="flex gap-2" aria-label="Kırpma önizlemesi">
                  {['aspect-square w-16', 'aspect-[16/9] w-28', 'aspect-[3/4] w-12'].map((c) => (
                    <img key={c} src={(m.variants.sm ?? m).url} alt="" className={cn('rounded-sm object-cover', c)} style={{ objectPosition: `${fx}% ${fy}%` }} />
                  ))}
                </div>
              </fieldset>
            ) : null}
          </div>
        ) : null}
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
            <Input value={draft.alt ?? m.alt ?? ''} onChange={(e) => setDraft((d) => ({ ...d, alt: e.target.value }))} />
          </Field>
          <Field id="media-caption" label="Açıklama">
            <Textarea rows={2} value={draft.caption ?? m.caption ?? ''} onChange={(e) => setDraft((d) => ({ ...d, caption: e.target.value }))} />
          </Field>
          <Field id="media-folder" label="Klasör">
            <Select value={(draft.folderId !== undefined ? draft.folderId : m.folderId) ?? ''} onChange={(e) => setDraft((d) => ({ ...d, folderId: e.target.value || null }))}>
              <option value="">Klasörsüz</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
          </Field>
          {canManage ? (
            <Button loading={save.isPending} disabled={!Object.keys(draft).length} onClick={() => save.mutate()} className="justify-self-start">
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
