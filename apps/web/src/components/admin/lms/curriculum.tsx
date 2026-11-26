'use client';

import { LESSON_TYPE_LABELS, LESSON_TYPES } from '@cozomia/validation';
import { Alert, Badge, Button, Card, CardBody, CardHeader, CardTitle, Checkbox, Field, Input, Select, Spinner, Textarea } from '@cozomia/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, FileText, Link2, PlayCircle, Plus, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { RichTextEditor } from '@/components/admin/cms/rich-text-editor';
import { DragHandle, useSortable } from '@/components/admin/cms/sortable';
import { DeleteButton } from '@/components/admin/crm/work-panels';
import { api } from '@/lib/api/client';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { API_PUBLIC_URL } from '@/lib/env';
import { COOKIES, CSRF_HEADER } from '@cozomia/shared';

export interface MaterialDto {
  id: string;
  kind: 'FILE' | 'VIDEO' | 'LINK';
  title: string;
  fileName: string | null;
  mime: string | null;
  size: number | null;
  url: string | null;
  isDownloadable: boolean;
}
interface LessonRow {
  id: string;
  moduleId: string;
  title: string;
  type: (typeof LESSON_TYPES)[number];
  status: 'DRAFT' | 'PUBLISHED';
  access: 'ENROLLED' | 'PREVIEW';
  isRequired: boolean;
  durationMinutes: number | null;
  availableFrom: string | null;
  availableAfterDays: number | null;
  prerequisiteIds: string[];
  materials: MaterialDto[];
  liveSessionCount: number;
}
interface ModuleRow {
  id: string;
  title: string;
  summary: string | null;
  availableFrom: string | null;
  availableAfterDays: number | null;
  lessons: LessonRow[];
}
export interface CurriculumDto {
  program: { id: string; title: string; slug: string; status: string; cohorts: { id: string; name: string; startsAt: string | null; endsAt: string | null; status: string }[] };
  modules: ModuleRow[];
  instructors: { userId: string; role: string; email: string; name: string }[];
}

export function useCurriculum(programId: string) {
  return useQuery({ queryKey: ['lms', 'curriculum', programId], queryFn: () => api<{ data: CurriculumDto }>(`/lms/programs/${programId}/curriculum`).then((r) => r.data) });
}

const toLocal = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '');
const fromLocal = (v: string) => (v ? new Date(v).toISOString() : null);
const swap = <T,>(a: T[], i: number, j: number) => {
  const n = [...a];
  [n[i], n[j]] = [n[j]!, n[i]!];
  return n;
};

export function CurriculumBuilder({ programId }: { programId: string }) {
  const qc = useQueryClient();
  const q = useCurriculum(programId);
  const [modules, setModules] = useState<ModuleRow[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [newModule, setNewModule] = useState('');
  useEffect(() => setModules(q.data?.modules ?? []), [q.data]);
  const refresh = () => qc.invalidateQueries({ queryKey: ['lms', 'curriculum', programId] });

  const order = useMutation({
    mutationFn: (mods: ModuleRow[]) => api(`/lms/programs/${programId}/curriculum/order`, { method: 'PUT', body: { modules: mods.map((m) => ({ id: m.id, lessonIds: m.lessons.map((l) => l.id) })) } }),
    onError: () => void refresh(),
  });
  const applyOrder = (mods: ModuleRow[]) => {
    setModules(mods);
    order.mutate(mods);
  };
  const addModule = useMutation({
    mutationFn: () => api(`/lms/programs/${programId}/modules`, { method: 'POST', body: { title: newModule } }),
    onSuccess: () => {
      setNewModule('');
      void refresh();
    },
  });
  const moduleSort = useSortable(modules, applyOrder);

  if (q.isPending) return <Spinner className="size-6" />;
  if (q.error) return <Alert tone="danger">{errorMessage(q.error)}</Alert>;
  const allLessons = modules.flatMap((m) => m.lessons);

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className="grid gap-4">
        {order.error ? <Alert tone="danger">{errorMessage(order.error)}</Alert> : null}
        {modules.length === 0 ? <p className="rounded-md border border-dashed border-line-strong p-6 text-center text-sm text-muted">Henüz modül yok. İlk modülü ekleyin.</p> : null}
        {modules.map((m, i) => (
          <ModuleCard
            key={m.id}
            module={m}
            index={i}
            count={modules.length}
            sortItem={moduleSort.itemProps(i)}
            sortHandle={moduleSort.handleProps(i)}
            selected={selected}
            onSelect={setSelected}
            onMove={(dir) => applyOrder(swap(modules, i, i + dir))}
            onLessons={(lessons) => applyOrder(modules.map((x) => (x.id === m.id ? { ...x, lessons } : x)))}
            programId={programId}
            onChanged={refresh}
          />
        ))}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (newModule.trim()) addModule.mutate();
          }}
        >
          <Input aria-label="Yeni modül adı" placeholder="Yeni modül adı" value={newModule} onChange={(e) => setNewModule(e.target.value)} />
          <Button type="submit" variant="outline" loading={addModule.isPending}>
            <Plus /> Modül ekle
          </Button>
        </form>
        {addModule.error ? <Alert tone="danger">{errorMessage(addModule.error)}</Alert> : null}
      </div>
      <div className="xl:sticky xl:top-6">
        {selected ? (
          <LessonEditor key={selected} lessonId={selected} programId={programId} modules={modules} allLessons={allLessons} onSaved={refresh} onDeleted={() => { setSelected(null); void refresh(); }} />
        ) : (
          <p className="rounded-md border border-dashed border-line-strong p-6 text-sm text-muted">Düzenlemek için soldan bir ders seçin. Dersleri tutamaçtan sürükleyerek sıralayabilirsiniz.</p>
        )}
      </div>
    </div>
  );
}

function ModuleCard({
  module: m,
  index,
  count,
  sortItem,
  sortHandle,
  selected,
  onSelect,
  onMove,
  onLessons,
  programId,
  onChanged,
}: {
  module: ModuleRow;
  index: number;
  count: number;
  sortItem: ReturnType<ReturnType<typeof useSortable>['itemProps']>;
  sortHandle: ReturnType<ReturnType<typeof useSortable>['handleProps']>;
  selected: string | null;
  onSelect: (id: string) => void;
  onMove: (dir: -1 | 1) => void;
  onLessons: (lessons: LessonRow[]) => void;
  programId: string;
  onChanged: () => void;
}) {
  const [title, setTitle] = useState('');
  const [editing, setEditing] = useState(false);
  const [mod, setMod] = useState({ title: m.title, summary: m.summary ?? '', availableFrom: toLocal(m.availableFrom), availableAfterDays: m.availableAfterDays?.toString() ?? '' });
  const lessonSort = useSortable(m.lessons, onLessons);
  const addLesson = useMutation({
    mutationFn: () => api<{ data: { id: string } }>(`/lms/programs/${programId}/lessons`, { method: 'POST', body: { moduleId: m.id, title } }),
    onSuccess: (r) => {
      setTitle('');
      onChanged();
      onSelect(r.data.id);
    },
  });
  const saveModule = useMutation({
    mutationFn: () => api(`/lms/modules/${m.id}`, { method: 'PUT', body: { title: mod.title, summary: mod.summary || null, availableFrom: fromLocal(mod.availableFrom), availableAfterDays: mod.availableAfterDays === '' ? null : Number(mod.availableAfterDays) } }),
    onSuccess: () => {
      setEditing(false);
      onChanged();
    },
  });

  return (
    <section data-sortable-item {...sortItem} className={`rounded-lg border border-line bg-surface ${sortItem.className ?? ''}`} aria-label={`Modül ${index + 1}: ${m.title}`}>
      <header className="flex items-center gap-2 border-b border-line py-2 pl-2 pr-3">
        <DragHandle {...sortHandle} />
        <span className="font-mono text-xs text-subtle">{String(index + 1).padStart(2, '0')}</span>
        <button type="button" className="min-w-0 flex-1 truncate text-left font-semibold" onClick={() => setEditing((e) => !e)} aria-expanded={editing}>
          {m.title}
        </button>
        {m.availableFrom || m.availableAfterDays !== null ? <Badge tone="info">Zamanlı</Badge> : null}
        <button type="button" aria-label="Modülü yukarı taşı" disabled={index === 0} onClick={() => onMove(-1)} className="p-1 text-muted disabled:opacity-30">
          <ArrowUp className="size-4" />
        </button>
        <button type="button" aria-label="Modülü aşağı taşı" disabled={index === count - 1} onClick={() => onMove(1)} className="p-1 text-muted disabled:opacity-30">
          <ArrowDown className="size-4" />
        </button>
      </header>
      {editing ? (
        <form
          className="grid gap-3 border-b border-line p-3"
          onSubmit={(e) => {
            e.preventDefault();
            saveModule.mutate();
          }}
        >
          {saveModule.error ? <Alert tone="danger">{errorMessage(saveModule.error)}</Alert> : null}
          <Field id={`m-${m.id}-title`} label="Modül adı">
            <Input value={mod.title} onChange={(e) => setMod({ ...mod, title: e.target.value })} />
          </Field>
          <Field id={`m-${m.id}-summary`} label="Açıklama">
            <Textarea rows={2} value={mod.summary} onChange={(e) => setMod({ ...mod, summary: e.target.value })} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id={`m-${m.id}-from`} label="Açılış tarihi">
              <Input type="datetime-local" value={mod.availableFrom} onChange={(e) => setMod({ ...mod, availableFrom: e.target.value })} />
            </Field>
            <Field id={`m-${m.id}-days`} label="Kayıttan kaç gün sonra açılsın" hint="Boş = hemen">
              <Input type="number" min={0} value={mod.availableAfterDays} onChange={(e) => setMod({ ...mod, availableAfterDays: e.target.value })} />
            </Field>
          </div>
          <div className="flex gap-2">
            <Button type="submit" size="sm" loading={saveModule.isPending}>
              Kaydet
            </Button>
            <span className="ml-auto">
              <DeleteButton
                label="Modülü sil"
                title={`"${m.title}" silinsin mi?`}
                description="Modül ve içindeki tüm dersler ile dosyaları silinir. Tamamlanmış dersi olan modül silinemez."
                onConfirm={async () => {
                  await api(`/lms/modules/${m.id}`, { method: 'DELETE' });
                  onChanged();
                }}
              />
            </span>
          </div>
        </form>
      ) : null}
      <ul className="divide-y divide-line">
        {m.lessons.map((l, j) => (
          <li key={l.id} data-sortable-item {...lessonSort.itemProps(j)} className={`flex items-center gap-2 py-1.5 pl-2 pr-3 ${selected === l.id ? 'bg-sunken' : ''} ${lessonSort.itemProps(j).className ?? ''}`}>
            <DragHandle {...lessonSort.handleProps(j)} />
            <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onSelect(l.id)} aria-current={selected === l.id ? 'true' : undefined}>
              <span className="block truncate text-sm font-medium">{l.title}</span>
              <span className="block text-xs text-muted">
                {LESSON_TYPE_LABELS[l.type]}
                {l.durationMinutes ? ` · ${l.durationMinutes} dk` : ''}
                {l.materials.length ? ` · ${l.materials.length} materyal` : ''}
                {l.prerequisiteIds.length ? ' · ön koşullu' : ''}
                {!l.isRequired ? ' · isteğe bağlı' : ''}
              </span>
            </button>
            {l.access === 'PREVIEW' ? <Badge tone="info">Önizleme</Badge> : null}
            {l.status === 'PUBLISHED' ? <Badge tone="success">Yayında</Badge> : <Badge>Taslak</Badge>}
          </li>
        ))}
      </ul>
      <form
        className="flex gap-2 border-t border-line p-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim()) addLesson.mutate();
        }}
      >
        <Input aria-label={`${m.title} modülüne ders ekle`} placeholder="Yeni ders adı" value={title} onChange={(e) => setTitle(e.target.value)} />
        <Button type="submit" size="sm" variant="outline" loading={addLesson.isPending}>
          <Plus /> Ders
        </Button>
      </form>
      {addLesson.error ? <Alert tone="danger">{errorMessage(addLesson.error)}</Alert> : null}
    </section>
  );
}

interface LessonDetail extends Omit<LessonRow, 'liveSessionCount'> {
  body: unknown;
}

function LessonEditor({ lessonId, modules, allLessons, onSaved, onDeleted }: { lessonId: string; programId: string; modules: ModuleRow[]; allLessons: LessonRow[]; onSaved: () => void; onDeleted: () => void }) {
  const q = useQuery({ queryKey: ['lms', 'lesson', lessonId], queryFn: () => api<{ data: LessonDetail }>(`/lms/lessons/${lessonId}`).then((r) => r.data) });
  if (q.isPending) return <Spinner className="size-6" />;
  if (q.error) return <Alert tone="danger">{errorMessage(q.error)}</Alert>;
  return <LessonForm lesson={q.data} modules={modules} allLessons={allLessons} onSaved={onSaved} onDeleted={onDeleted} />;
}

function LessonForm({ lesson, modules, allLessons, onSaved, onDeleted }: { lesson: LessonDetail; modules: ModuleRow[]; allLessons: LessonRow[]; onSaved: () => void; onDeleted: () => void }) {
  const qc = useQueryClient();
  const [v, setV] = useState({
    moduleId: lesson.moduleId,
    title: lesson.title,
    type: lesson.type,
    status: lesson.status,
    access: lesson.access,
    isRequired: lesson.isRequired,
    durationMinutes: lesson.durationMinutes?.toString() ?? '',
    availableFrom: toLocal(lesson.availableFrom),
    availableAfterDays: lesson.availableAfterDays?.toString() ?? '',
    prerequisiteIds: lesson.prerequisiteIds,
    body: (lesson.body ?? { type: 'doc', content: [] }) as unknown,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const save = useMutation({
    mutationFn: () =>
      api(`/lms/lessons/${lesson.id}`, {
        method: 'PUT',
        body: {
          ...v,
          durationMinutes: v.durationMinutes === '' ? null : Number(v.durationMinutes),
          availableFrom: fromLocal(v.availableFrom),
          availableAfterDays: v.availableAfterDays === '' ? null : Number(v.availableAfterDays),
        },
      }),
    onSuccess: () => {
      setErrors({});
      setSaved(true);
      onSaved();
      void qc.invalidateQueries({ queryKey: ['lms', 'lesson', lesson.id] });
    },
    onError: (e) => {
      setSaved(false);
      setErrors(e instanceof ApiError ? e.fieldErrors : {});
    },
  });
  const others = allLessons.filter((l) => l.id !== lesson.id);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Ders: {lesson.title}</CardTitle>
      </CardHeader>
      <CardBody>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          {save.error ? <Alert tone="danger">{errorMessage(save.error)}</Alert> : null}
          {saved ? <Alert tone="success">Kaydedildi.</Alert> : null}
          <Field id="l-title" label="Ders adı" error={errors.title}>
            <Input value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field id="l-type" label="Tür">
              <Select value={v.type} onChange={(e) => setV({ ...v, type: e.target.value as LessonRow['type'] })}>
                {LESSON_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {LESSON_TYPE_LABELS[t]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field id="l-status" label="Durum">
              <Select value={v.status} onChange={(e) => setV({ ...v, status: e.target.value as 'DRAFT' })}>
                <option value="DRAFT">Taslak</option>
                <option value="PUBLISHED">Yayında</option>
              </Select>
            </Field>
            <Field id="l-module" label="Modül">
              <Select value={v.moduleId} onChange={(e) => setV({ ...v, moduleId: e.target.value })}>
                {modules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field id="l-duration" label="Süre (dk)" error={errors.durationMinutes}>
              <Input type="number" min={1} value={v.durationMinutes} onChange={(e) => setV({ ...v, durationMinutes: e.target.value })} />
            </Field>
            <Field id="l-from" label="Açılış tarihi" error={errors.availableFrom}>
              <Input type="datetime-local" value={v.availableFrom} onChange={(e) => setV({ ...v, availableFrom: e.target.value })} />
            </Field>
            <Field id="l-days" label="Kayıttan gün sonra" hint="Boş = hemen" error={errors.availableAfterDays}>
              <Input type="number" min={0} value={v.availableAfterDays} onChange={(e) => setV({ ...v, availableAfterDays: e.target.value })} />
            </Field>
          </div>
          <div className="flex flex-wrap gap-6 text-sm">
            <label className="flex items-center gap-2">
              <Checkbox checked={v.isRequired} onChange={(e) => setV({ ...v, isRequired: e.target.checked })} /> Tamamlanması zorunlu (ilerlemeye sayılır)
            </label>
            <label className="flex items-center gap-2">
              <Checkbox checked={v.access === 'PREVIEW'} onChange={(e) => setV({ ...v, access: e.target.checked ? 'PREVIEW' : 'ENROLLED' })} /> Ücretsiz önizleme (kayıtsız da açık)
            </label>
          </div>
          {others.length ? (
            <fieldset className="grid gap-1.5">
              <legend className="mb-1 text-sm font-medium">Ön koşullar (önce tamamlanması gereken dersler)</legend>
              <div className="grid max-h-40 gap-1 overflow-auto rounded-md border border-line p-2 text-sm">
                {others.map((o) => (
                  <label key={o.id} className="flex items-center gap-2">
                    <Checkbox
                      checked={v.prerequisiteIds.includes(o.id)}
                      onChange={(e) => setV({ ...v, prerequisiteIds: e.target.checked ? [...v.prerequisiteIds, o.id] : v.prerequisiteIds.filter((x) => x !== o.id) })}
                    />
                    {o.title}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}
          <div className="grid gap-1.5">
            <span className="text-sm font-medium">İçerik</span>
            <RichTextEditor id="l-body" value={v.body} onChange={(b) => setV({ ...v, body: b })} invalid={Boolean(errors.body)} />
          </div>
          <div className="flex items-center gap-2">
            <Button type="submit" loading={save.isPending}>
              Kaydet
            </Button>
            <span className="ml-auto">
              <DeleteButton
                label="Dersi sil"
                title={`"${lesson.title}" silinsin mi?`}
                description="Ders ve dosyaları silinir. Tamamlayan öğrencisi olan ders silinemez; taslağa alın."
                onConfirm={async () => {
                  await api(`/lms/lessons/${lesson.id}`, { method: 'DELETE' });
                  onDeleted();
                }}
              />
            </span>
          </div>
        </form>
        <Materials lessonId={lesson.id} materials={lesson.materials} onChanged={() => { void qc.invalidateQueries({ queryKey: ['lms', 'lesson', lesson.id] }); onSaved(); }} />
      </CardBody>
    </Card>
  );
}

function csrf() {
  return decodeURIComponent(document.cookie.split('; ').find((c) => c.startsWith(`${COOKIES.csrf}=`))?.slice(COOKIES.csrf.length + 1) ?? '');
}

function Materials({ lessonId, materials, onChanged }: { lessonId: string; materials: MaterialDto[]; onChanged: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState({ kind: 'VIDEO' as 'VIDEO' | 'LINK', title: '', url: '' });
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const addLink = useMutation({
    mutationFn: () => api(`/lms/lessons/${lessonId}/materials`, { method: 'POST', body: link }),
    onSuccess: () => {
      setLink({ kind: link.kind, title: '', url: '' });
      onChanged();
    },
  });
  const toggle = useMutation({ mutationFn: (m: MaterialDto) => api(`/lms/materials/${m.id}`, { method: 'PATCH', body: { title: m.title, isDownloadable: !m.isDownloadable } }), onSuccess: onChanged });
  const remove = useMutation({ mutationFn: (id: string) => api(`/lms/materials/${id}`, { method: 'DELETE' }), onSuccess: onChanged });

  const upload = async (file: File) => {
    setUploading(true);
    setError(null);
    const body = new FormData();
    body.append('file', file);
    const res = await fetch(`${API_PUBLIC_URL}/api/v1/lms/lessons/${lessonId}/materials/file`, { method: 'POST', credentials: 'include', headers: { [CSRF_HEADER]: csrf() }, body });
    setUploading(false);
    if (!res.ok) setError(((await res.json().catch(() => ({}))) as { title?: string }).title ?? 'Yükleme başarısız.');
    else onChanged();
  };

  return (
    <section aria-labelledby="materials-h" className="mt-8 grid gap-3 border-t border-line pt-6">
      <h3 id="materials-h" className="font-semibold">
        Materyaller
      </h3>
      {error || addLink.error || remove.error ? <Alert tone="danger">{error ?? errorMessage(addLink.error ?? remove.error)}</Alert> : null}
      {materials.length ? (
        <ul className="divide-y divide-line rounded-md border border-line">
          {materials.map((m) => (
            <li key={m.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              {m.kind === 'FILE' ? <FileText className="size-4 text-muted" aria-hidden /> : m.kind === 'VIDEO' ? <PlayCircle className="size-4 text-muted" aria-hidden /> : <Link2 className="size-4 text-muted" aria-hidden />}
              <span className="min-w-0 flex-1 truncate">
                {m.title}
                {m.fileName ? <span className="text-muted"> · {m.fileName}{m.size ? ` · ${Math.max(1, Math.round(m.size / 1024))} KB` : ''}</span> : null}
              </span>
              {m.kind === 'FILE' ? (
                <label className="flex items-center gap-1.5 text-xs">
                  <Checkbox checked={m.isDownloadable} onChange={() => toggle.mutate(m)} /> İndirilebilir
                </label>
              ) : null}
              <button type="button" aria-label={`${m.title} materyalini sil`} className="p-1 text-muted hover:text-danger" onClick={() => remove.mutate(m.id)}>
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">Materyal yok.</p>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <input
          ref={fileRef}
          type="file"
          className="hidden"
          accept=".pdf,.png,.jpg,.jpeg,.zip,.docx,.xlsx,.pptx,.csv,.txt"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void upload(f);
            e.target.value = '';
          }}
        />
        <Button type="button" variant="outline" size="sm" loading={uploading} onClick={() => fileRef.current?.click()}>
          <Upload /> Dosya yükle
        </Button>
        <span className="text-xs text-muted">Dosyalar gizli saklanır; yalnızca derse erişebilen öğrenciler indirebilir.</span>
      </div>
      <form
        className="grid gap-2 sm:grid-cols-[auto_1fr_1.4fr_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          addLink.mutate();
        }}
      >
        <Field id="mat-kind" label="Tür">
          <Select value={link.kind} onChange={(e) => setLink({ ...link, kind: e.target.value as 'VIDEO' })}>
            <option value="VIDEO">Video</option>
            <option value="LINK">Bağlantı</option>
          </Select>
        </Field>
        <Field id="mat-title" label="Başlık">
          <Input value={link.title} onChange={(e) => setLink({ ...link, title: e.target.value })} />
        </Field>
        <Field id="mat-url" label={link.kind === 'VIDEO' ? 'YouTube / Vimeo adresi' : 'Adres'}>
          <Input type="url" value={link.url} onChange={(e) => setLink({ ...link, url: e.target.value })} />
        </Field>
        <Button type="submit" size="sm" variant="outline" loading={addLink.isPending}>
          Ekle
        </Button>
      </form>
      <p className="text-xs text-muted">Videoları YouTube&apos;da “liste dışı” ya da Vimeo&apos;da alan adı kısıtlı yükleyin. Korumalı video sağlayıcısı seçilince (ADR-012) buraya eklenecek.</p>
    </section>
  );
}
