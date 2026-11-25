'use client';

import { Alert, Badge, Button, Card, CardBody, CardHeader, CardTitle, Field, Input, Label, Select, Spinner } from '@cozomia/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, ChevronRight, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useFormatter } from 'next-intl';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api/client';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { DownloadButton, formatMoney, fullName, StaffSelect } from './shared';
import { DeleteButton, NotesPanel, type NoteDto, TasksPanel } from './work-panels';

type Category = 'OPEN' | 'WON' | 'LOST' | 'ARCHIVED';
interface StageDto {
  id: string;
  name: string;
  position: number;
  category: Category;
  probability: number;
  leadCount?: number;
}
interface PipelineDto {
  id: string;
  name: string;
  kind: 'INDIVIDUAL' | 'CORPORATE';
  stages: StageDto[];
}
interface BoardLead {
  id: string;
  title: string;
  stageId: string;
  value: number | null;
  expectedCloseAt: string | null;
  contact: { id: string; firstName: string; lastName: string };
  company: { id: string; name: string } | null;
  owner: { email: string } | null;
}

const CATEGORY_TONE = { OPEN: 'info', WON: 'success', LOST: 'danger', ARCHIVED: 'neutral' } as const;
const CATEGORY_LABEL: Record<Category, string> = { OPEN: 'Açık', WON: 'Kazanıldı', LOST: 'Kaybedildi', ARCHIVED: 'Arşiv' };

export function usePipelines() {
  return useQuery({ queryKey: ['crm', 'pipelines'], queryFn: () => api<{ data: PipelineDto[] }>('/crm/pipelines').then((r) => r.data) });
}

/**
 * Kanban board. Cards move with an accessible stage select or the "next stage" button
 * (keyboard and screen-reader friendly; drag-and-drop is a later enhancement).
 */
export function LeadsBoard({ canManage, canExport }: { canManage: boolean; canExport: boolean }) {
  const qc = useQueryClient();
  const pipelines = usePipelines();
  const [pipelineId, setPipelineId] = useState<string>('');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!pipelineId && pipelines.data?.[0]) setPipelineId(pipelines.data[0].id);
  }, [pipelines.data, pipelineId]);
  const board = useQuery({
    queryKey: ['crm', 'board', pipelineId, search],
    enabled: Boolean(pipelineId),
    queryFn: () => api<{ data: { stages: (StageDto & { leads: BoardLead[]; total: number })[] } }>(`/crm/pipelines/${pipelineId}/board${search ? `?q=${encodeURIComponent(search)}` : ''}`).then((r) => r.data),
  });
  const move = useMutation({
    mutationFn: ({ id, stageId, lostReason }: { id: string; stageId: string; lostReason?: string }) => api(`/crm/leads/${id}/move`, { method: 'POST', body: { stageId, lostReason } }),
    onSuccess: () => {
      setError(null);
      void qc.invalidateQueries({ queryKey: ['crm'] });
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const moveTo = (lead: BoardLead, stage: StageDto) => {
    let lostReason: string | undefined;
    if (stage.category === 'LOST') {
      lostReason = window.prompt(`"${lead.title}" neden kaybedildi?`) ?? undefined;
      if (!lostReason?.trim()) return;
    }
    move.mutate({ id: lead.id, stageId: stage.id, lostReason });
  };

  if (pipelines.isPending) return <Spinner className="size-6" />;
  const stages = board.data?.stages ?? [];
  const nextOpen = (stageId: string) => {
    const i = stages.findIndex((s) => s.id === stageId);
    return stages.slice(i + 1).find((s) => s.category === 'OPEN') ?? stages.slice(i + 1).find((s) => s.category === 'WON');
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="pipeline">Satış hattı</Label>
          <Select id="pipeline" className="w-56" value={pipelineId} onChange={(e) => setPipelineId(e.target.value)}>
            {pipelines.data?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </div>
        <form
          role="search"
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setSearch(q.trim());
          }}
        >
          <Input aria-label="Fırsat ara" type="search" placeholder="Başlık veya e-posta" value={q} onChange={(e) => setQ(e.target.value)} />
        </form>
        <span className="ml-auto flex gap-2">
          {canExport && pipelineId ? <DownloadButton path={`/crm/leads/export?format=xlsx&pipelineId=${pipelineId}`} label="Excel" /> : null}
          {canManage ? (
            <>
              <Button asChild variant="outline" size="sm">
                <Link href="/yonetim/firsatlar/ayarlar">Aşamaları düzenle</Link>
              </Button>
              <Button asChild size="sm">
                <Link href={`/yonetim/firsatlar/yeni?hat=${pipelineId}`}>
                  <Plus /> Yeni fırsat
                </Link>
              </Button>
            </>
          ) : null}
        </span>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {board.isPending && pipelineId ? <Spinner className="size-6" /> : null}
      <div className="-mx-6 overflow-x-auto px-6 pb-2">
        <div className="flex min-w-max gap-4">
          {stages.map((s) => (
            <section key={s.id} aria-label={`${s.name}: ${s.leads.length} fırsat`} className="flex w-72 shrink-0 flex-col rounded-lg border border-line bg-sunken/60">
              <header className="border-b border-line px-3 py-2.5">
                <p className="flex items-center justify-between text-sm font-medium">
                  {s.name}
                  <Badge tone={CATEGORY_TONE[s.category]}>{s.leads.length}</Badge>
                </p>
                <p className="text-xs text-muted tabular-nums">{formatMoney(s.total)}</p>
              </header>
              <ul className="grid gap-2 p-2">
                {s.leads.map((l) => {
                  const next = nextOpen(s.id);
                  return (
                    <li key={l.id} className="rounded-md border border-line bg-surface p-3 shadow-sm">
                      <Link href={`/yonetim/firsatlar/${l.id}`} className="block text-sm font-medium leading-snug underline-offset-4 hover:underline">
                        {l.title}
                      </Link>
                      <p className="mt-1 text-xs text-muted">
                        {fullName(l.contact)}
                        {l.company ? ` · ${l.company.name}` : ''}
                      </p>
                      <p className="mt-1 text-xs tabular-nums">{formatMoney(l.value)}</p>
                      {canManage ? (
                        <div className="mt-2 flex gap-1">
                          <Select
                            aria-label={`${l.title}: aşamayı değiştir`}
                            className="h-8 text-xs"
                            value={s.id}
                            disabled={move.isPending}
                            onChange={(e) => moveTo(l, stages.find((x) => x.id === e.target.value)!)}
                          >
                            {stages.map((x) => (
                              <option key={x.id} value={x.id}>
                                {x.name}
                              </option>
                            ))}
                          </Select>
                          {next && s.category === 'OPEN' ? (
                            <Button size="icon" variant="outline" className="size-8" aria-label={`Sonraki aşama: ${next.name}`} title={`Sonraki aşama: ${next.name}`} onClick={() => moveTo(l, next)}>
                              <ChevronRight />
                            </Button>
                          ) : null}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
                {!s.leads.length ? <li className="px-1 py-3 text-center text-xs text-subtle">Boş</li> : null}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ───────────── Lead form & detail ───────────── */

interface LeadDetail {
  id: string;
  title: string;
  value: number | null;
  currency: string;
  expectedCloseAt: string | null;
  source: string | null;
  lostReason: string | null;
  closedAt: string | null;
  createdAt: string;
  contactId: string;
  companyId: string | null;
  ownerId: string | null;
  pipelineId: string;
  stageId: string;
  contact: { id: string; firstName: string; lastName: string; email: string | null; phone: string | null };
  company: { id: string; name: string } | null;
  owner: { id: string; email: string } | null;
  pipeline: PipelineDto;
  stage: StageDto;
  history: { id: string; from: string | null; to: string; by: string | null; at: string }[];
  notes: NoteDto[];
}

function ContactPicker({ value, onChange, error }: { value: string; onChange: (id: string, label: string) => void; error?: string }) {
  const [q, setQ] = useState('');
  const [label, setLabel] = useState('');
  const results = useQuery({
    queryKey: ['crm', 'contact-pick', q],
    enabled: q.trim().length >= 2,
    queryFn: () => api<{ data: { id: string; firstName: string; lastName: string; email: string | null }[] }>(`/crm/contacts?pageSize=8&q=${encodeURIComponent(q.trim())}`).then((r) => r.data),
  });
  const preset = useQuery({
    queryKey: ['crm', 'contact', value],
    enabled: Boolean(value) && !label,
    queryFn: () => api<{ data: { firstName: string; lastName: string; email: string | null } }>(`/crm/contacts/${value}`).then((r) => r.data),
  });
  const shown = label || (preset.data ? `${fullName(preset.data)}${preset.data.email ? ` (${preset.data.email})` : ''}` : '');
  return (
    <div className="grid gap-1.5">
      <Label htmlFor="lead-contact">Kişi</Label>
      {value && shown ? (
        <div className="flex items-center justify-between rounded-md border border-line-strong px-3 py-2 text-sm">
          {shown}
          <button type="button" className="text-xs underline" onClick={() => { onChange('', ''); setLabel(''); }}>
            Değiştir
          </button>
        </div>
      ) : (
        <>
          <Input id="lead-contact" placeholder="Ad veya e-posta yazın" value={q} onChange={(e) => setQ(e.target.value)} aria-invalid={error ? true : undefined} />
          {results.data?.length ? (
            <ul className="rounded-md border border-line bg-surface text-sm shadow-sm">
              {results.data.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    className="w-full px-3 py-2 text-left hover:bg-sunken"
                    onClick={() => {
                      const l = `${fullName(c)}${c.email ? ` (${c.email})` : ''}`;
                      setLabel(l);
                      onChange(c.id, l);
                    }}
                  >
                    {fullName(c)} <span className="text-muted">{c.email}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}
      {error ? <p className="text-xs text-danger">{error}</p> : null}
    </div>
  );
}

export function LeadForm({ lead, onSaved }: { lead?: LeadDetail; onSaved: (id: string) => void }) {
  const params = useSearchParams();
  const pipelines = usePipelines();
  const qc = useQueryClient();
  const [s, setS] = useState({
    title: lead?.title ?? '',
    contactId: lead?.contactId ?? params.get('kisi') ?? '',
    pipelineId: lead?.pipelineId ?? params.get('hat') ?? '',
    value: lead?.value?.toString() ?? '',
    expectedCloseAt: lead?.expectedCloseAt?.slice(0, 10) ?? '',
    ownerId: lead?.ownerId ?? null,
    source: lead?.source ?? '',
  });
  useEffect(() => {
    if (!s.pipelineId && pipelines.data?.[0]) setS((x) => ({ ...x, pipelineId: pipelines.data[0]!.id }));
  }, [pipelines.data, s.pipelineId]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: () =>
      api<{ data: LeadDetail }>(lead ? `/crm/leads/${lead.id}` : '/crm/leads', {
        method: lead ? 'PUT' : 'POST',
        body: { ...s, value: s.value === '' ? null : Number(s.value.replace(',', '.')), expectedCloseAt: s.expectedCloseAt || null, companyId: lead?.companyId ?? null },
      }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['crm'] });
      onSaved(r.data.id);
    },
    onError: (e) => {
      if (e instanceof ApiError) setErrors(e.fieldErrors);
    },
  });
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      {save.error ? <Alert tone="danger">{errorMessage(save.error)}</Alert> : null}
      <Field id="lead-title" label="Başlık" error={errors.title}>
        <Input value={s.title} onChange={(e) => setS({ ...s, title: e.target.value })} placeholder="ör. Kurum Holding — veri okuryazarlığı eğitimi" />
      </Field>
      <ContactPicker value={s.contactId} onChange={(id) => setS({ ...s, contactId: id })} error={errors.contactId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="lead-pipeline" label="Satış hattı" hint={lead ? 'Mevcut fırsatın hattı değiştirilemez.' : undefined}>
          <Select value={s.pipelineId} disabled={Boolean(lead)} onChange={(e) => setS({ ...s, pipelineId: e.target.value })}>
            {pipelines.data?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="lead-value" label="Tahmini tutar (TRY)" error={errors.value}>
          <Input inputMode="decimal" value={s.value} onChange={(e) => setS({ ...s, value: e.target.value })} />
        </Field>
        <Field id="lead-close" label="Tahmini kapanış">
          <Input type="date" value={s.expectedCloseAt} onChange={(e) => setS({ ...s, expectedCloseAt: e.target.value })} />
        </Field>
        <div className="grid gap-1.5">
          <Label htmlFor="lead-owner">Sorumlu</Label>
          <StaffSelect id="lead-owner" value={s.ownerId} onChange={(v) => setS({ ...s, ownerId: v })} emptyLabel="Kişinin sorumlusu" />
        </div>
        <Field id="lead-source" label="Kaynak">
          <Input value={s.source} onChange={(e) => setS({ ...s, source: e.target.value })} />
        </Field>
      </div>
      <div>
        <Button type="submit" loading={save.isPending}>
          {lead ? 'Kaydet' : 'Fırsatı oluştur'}
        </Button>
      </div>
    </form>
  );
}

export function LeadDetailView({ id, canManage, canUpdate }: { id: string; canManage: boolean; canUpdate: boolean }) {
  const router = useRouter();
  const qc = useQueryClient();
  const format = useFormatter();
  const q = useQuery({ queryKey: ['crm', 'lead', id], queryFn: () => api<{ data: LeadDetail }>(`/crm/leads/${id}`).then((r) => r.data) });
  const [lostReason, setLostReason] = useState('');
  const [target, setTarget] = useState('');
  const move = useMutation({
    mutationFn: () => api(`/crm/leads/${id}/move`, { method: 'POST', body: { stageId: target, lostReason: lostReason || undefined } }),
    onSuccess: () => {
      setLostReason('');
      void qc.invalidateQueries({ queryKey: ['crm'] });
    },
  });
  if (q.isPending) return <Spinner className="size-6" />;
  if (q.error) return <Alert tone="danger">{errorMessage(q.error)}</Alert>;
  const l = q.data;
  const targetStage = l.pipeline.stages.find((s) => s.id === (target || l.stageId));

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
      <div className="grid content-start gap-6">
        <Card>
          <CardBody className="grid gap-2">
            <h1 className="font-display text-3xl font-medium">{l.title}</h1>
            <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
              <Badge tone={CATEGORY_TONE[l.stage.category]}>{l.stage.name}</Badge>
              {l.pipeline.name} · {formatMoney(l.value)}
              {l.expectedCloseAt ? ` · tahmini kapanış ${format.dateTime(new Date(l.expectedCloseAt), { dateStyle: 'medium' })}` : ''}
            </p>
            <p className="text-sm">
              <Link href={`/yonetim/kisiler/${l.contact.id}`} className="underline">
                {fullName(l.contact)}
              </Link>
              {l.company ? (
                <>
                  {' · '}
                  <Link href={`/yonetim/kurumlar/${l.company.id}`} className="underline">
                    {l.company.name}
                  </Link>
                </>
              ) : null}
              {l.owner ? <span className="text-muted"> · sorumlu {l.owner.email}</span> : null}
            </p>
            {l.lostReason ? <Alert tone="danger" title="Kaybedilme nedeni">{l.lostReason}</Alert> : null}
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Notlar</CardTitle>
          </CardHeader>
          <CardBody>
            <NotesPanel target={{ leadId: id }} notes={l.notes} invalidate={[['crm', 'lead', id]]} canEdit={canUpdate} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Görevler</CardTitle>
          </CardHeader>
          <CardBody>
            <TasksPanel target={{ leadId: id }} canEdit={canUpdate} />
          </CardBody>
        </Card>
        {canManage ? (
          <Card>
            <CardHeader>
              <CardTitle>Bilgiler</CardTitle>
            </CardHeader>
            <CardBody className="grid gap-4">
              <LeadForm lead={l} onSaved={() => void qc.invalidateQueries({ queryKey: ['crm', 'lead', id] })} />
              <div className="border-t border-line pt-4">
                <DeleteButton
                  label="Fırsatı sil"
                  title="Fırsat silinsin mi?"
                  description="Fırsat panodan kaldırılır; geçmiş denetim için saklanır."
                  onConfirm={async () => {
                    await api(`/crm/leads/${id}`, { method: 'DELETE' });
                    void qc.invalidateQueries({ queryKey: ['crm'] });
                    router.push('/yonetim/firsatlar');
                  }}
                />
              </div>
            </CardBody>
          </Card>
        ) : null}
      </div>
      <aside className="grid content-start gap-6">
        {canManage ? (
          <Card>
            <CardHeader>
              <CardTitle>Aşama</CardTitle>
            </CardHeader>
            <CardBody className="grid gap-3">
              {move.error ? <Alert tone="danger">{errorMessage(move.error)}</Alert> : null}
              <Select aria-label="Yeni aşama" value={target || l.stageId} onChange={(e) => setTarget(e.target.value)}>
                {l.pipeline.stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({CATEGORY_LABEL[s.category]})
                  </option>
                ))}
              </Select>
              {targetStage?.category === 'LOST' && target !== l.stageId ? (
                <Field id="lost-reason" label="Kaybedilme nedeni">
                  <Input value={lostReason} onChange={(e) => setLostReason(e.target.value)} />
                </Field>
              ) : null}
              <Button disabled={!target || target === l.stageId} loading={move.isPending} onClick={() => move.mutate()}>
                Aşamayı güncelle
              </Button>
            </CardBody>
          </Card>
        ) : null}
        <Card>
          <CardHeader>
            <CardTitle>Aşama geçmişi</CardTitle>
          </CardHeader>
          <CardBody>
            <ol className="grid gap-2 text-sm">
              {l.history.map((h) => (
                <li key={h.id}>
                  <p>{h.from ? `${h.from} → ${h.to}` : `${h.to} aşamasında oluşturuldu`}</p>
                  <p className="text-xs text-subtle">
                    {format.dateTime(new Date(h.at), { dateStyle: 'medium', timeStyle: 'short' })}
                    {h.by ? ` · ${h.by}` : ' · otomatik'}
                  </p>
                </li>
              ))}
            </ol>
          </CardBody>
        </Card>
      </aside>
    </div>
  );
}

/* ───────────── Pipeline settings ───────────── */

export function PipelineSettings() {
  const pipelines = usePipelines();
  if (pipelines.isPending) return <Spinner className="size-6" />;
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      {pipelines.data?.map((p) => (
        <PipelineEditor key={p.id} pipeline={p} />
      ))}
    </div>
  );
}

function PipelineEditor({ pipeline }: { pipeline: PipelineDto }) {
  const qc = useQueryClient();
  const [name, setName] = useState(pipeline.name);
  const [stages, setStages] = useState(pipeline.stages.map((s) => ({ id: s.id as string | undefined, name: s.name, category: s.category, probability: s.probability, leadCount: s.leadCount ?? 0 })));
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const save = useMutation({
    mutationFn: () => api(`/crm/pipelines/${pipeline.id}`, { method: 'PUT', body: { name, kind: pipeline.kind, stages: stages.map(({ leadCount: _l, ...s }) => s) } }),
    onSuccess: () => {
      setNotice({ tone: 'success', text: 'Kaydedildi.' });
      void qc.invalidateQueries({ queryKey: ['crm'] });
    },
    onError: (e) => setNotice({ tone: 'danger', text: errorMessage(e) }),
  });
  const set = (i: number, patch: Partial<(typeof stages)[number]>) => setStages(stages.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const move = (i: number, d: -1 | 1) => {
    const next = [...stages];
    [next[i], next[i + d]] = [next[i + d]!, next[i]!];
    setStages(next);
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>{pipeline.kind === 'CORPORATE' ? 'Kurumsal' : 'Bireysel'} satış hattı</CardTitle>
      </CardHeader>
      <CardBody className="grid gap-3">
        {notice ? <Alert tone={notice.tone}>{notice.text}</Alert> : null}
        <Field id={`p-${pipeline.id}`} label="Ad">
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <ol className="grid gap-2">
          {stages.map((s, i) => (
            <li key={s.id ?? `new-${i}`} className="grid grid-cols-[1fr_130px_70px_auto] items-center gap-2">
              <Input aria-label="Aşama adı" value={s.name} onChange={(e) => set(i, { name: e.target.value })} />
              <Select aria-label="Tür" value={s.category} onChange={(e) => set(i, { category: e.target.value as Category })}>
                {(Object.keys(CATEGORY_LABEL) as Category[]).map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABEL[c]}
                  </option>
                ))}
              </Select>
              <Input aria-label="Olasılık %" inputMode="numeric" value={s.probability} onChange={(e) => set(i, { probability: Number(e.target.value.replace(/\D/g, '') || 0) })} />
              <span className="flex">
                <button type="button" aria-label="Yukarı" disabled={i === 0} onClick={() => move(i, -1)} className="grid size-8 place-items-center rounded-sm hover:bg-sunken disabled:opacity-30">
                  <ArrowUp className="size-4" />
                </button>
                <button type="button" aria-label="Aşağı" disabled={i === stages.length - 1} onClick={() => move(i, 1)} className="grid size-8 place-items-center rounded-sm hover:bg-sunken disabled:opacity-30">
                  <ArrowDown className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label={s.leadCount ? `${s.name}: ${s.leadCount} fırsat var, silinemez` : `${s.name} aşamasını sil`}
                  title={s.leadCount ? `${s.leadCount} fırsat var` : 'Sil'}
                  disabled={s.leadCount > 0}
                  onClick={() => setStages(stages.filter((_, j) => j !== i))}
                  className="grid size-8 place-items-center rounded-sm hover:bg-sunken disabled:opacity-30"
                >
                  <Trash2 className="size-4" />
                </button>
              </span>
            </li>
          ))}
        </ol>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => setStages([...stages, { id: undefined, name: 'Yeni aşama', category: 'OPEN', probability: 50, leadCount: 0 }])}>
            <Plus /> Aşama ekle
          </Button>
          <Button type="button" size="sm" loading={save.isPending} onClick={() => save.mutate()}>
            Kaydet
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}
