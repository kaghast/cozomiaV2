'use client';

import { ASSESSMENT_PURPOSES, PURPOSE_LABELS, SUBMISSION_TYPES } from '@cozomia/validation';
import { Alert, Badge, Button, Card, CardBody, CardHeader, CardTitle, Checkbox, EmptyState, Field, Input, Select, Spinner, Table, Td, Textarea, Th } from '@cozomia/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { downloadFromApi } from '@/components/learn/learn-client';
import { DeleteButton } from '@/components/admin/crm/work-panels';
import { api } from '@/lib/api/client';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { useCurriculum } from './curriculum';
import { useTemplates } from './templates';

const dtf = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul' });
const when = (iso: string | null) => (iso ? dtf.format(new Date(iso)) : '—');
const toLocal = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '');
const fromLocal = (v: string) => (v ? new Date(v).toISOString() : null);
const pct = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `%${v}`);

/* ───────────── assessments ───────────── */

interface AssessmentRow {
  id: string;
  templateId: string;
  purpose: (typeof ASSESSMENT_PURPOSES)[number];
  title: string;
  cohortId: string | null;
  lessonId: string | null;
  opensAt: string | null;
  closesAt: string | null;
  isRequired: boolean;
  maxAttempts: number;
  timeLimitMinutes: number | null;
  passScore: number | null;
  showResults: 'IMMEDIATE' | 'AFTER_CLOSE' | 'NEVER';
  isAnonymous: boolean;
  isPublished: boolean;
  template: { title: string; version: number };
  cohort: { name: string } | null;
  lesson: { title: string } | null;
  _count: { attempts: number };
  pendingGrading: number;
}

export function AssessmentsAdmin({ programId }: { programId: string }) {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['lms', 'assessments', programId], queryFn: () => api<{ data: AssessmentRow[] }>(`/lms/programs/${programId}/assessments`).then((r) => r.data) });
  const [editing, setEditing] = useState<AssessmentRow | 'new' | null>(null);
  const [grading, setGrading] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ['lms'] });
  const pending = list.data?.reduce((s, a) => s + a.pendingGrading, 0) ?? 0;
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap gap-2">
        {pending ? (
          <Button variant={grading ? 'primary' : 'outline'} onClick={() => setGrading((g) => !g)}>
            Notlandırılacak yanıtlar <Badge tone="warning" className="ml-1">{pending}</Badge>
          </Button>
        ) : null}
        {!editing ? (
          <Button className="ml-auto" onClick={() => setEditing('new')}>
            Değerlendirme ekle
          </Button>
        ) : null}
      </div>
      {grading ? <GradingQueue programId={programId} onGraded={refresh} /> : null}
      {editing ? <AssessmentForm programId={programId} row={editing === 'new' ? undefined : editing} onDone={() => { setEditing(null); void refresh(); }} /> : null}
      <Card>
        {list.isPending ? <Spinner className="m-6 size-6" /> : null}
        {list.error ? <Alert tone="danger">{errorMessage(list.error)}</Alert> : null}
        {list.data && !list.data.length ? <EmptyState title="Değerlendirme yok">Ön test, son test, ders testi veya memnuniyet anketi ekleyin. Önce Sınav şablonları sayfasında bir şablon hazırlayın.</EmptyState> : null}
        {list.data?.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Değerlendirme</Th>
                <Th>Tür</Th>
                <Th>Zaman</Th>
                <Th className="text-right">Yanıt</Th>
                <Th>Durum</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {list.data.map((a) => (
                <tr key={a.id}>
                  <Td>
                    <span className="font-medium">{a.title}</span>
                    <div className="text-xs text-muted">
                      {a.template.title} s{a.template.version}
                      {a.lesson ? ` · ${a.lesson.title}` : ''}
                      {a.cohort ? ` · ${a.cohort.name}` : ''}
                    </div>
                  </Td>
                  <Td>{PURPOSE_LABELS[a.purpose]}</Td>
                  <Td className="text-xs text-muted">{a.opensAt || a.closesAt ? `${when(a.opensAt)} – ${when(a.closesAt)}` : 'Her zaman'}</Td>
                  <Td className="text-right tabular-nums">
                    {a._count.attempts}
                    {a.pendingGrading ? <span className="text-warning"> ({a.pendingGrading} bekliyor)</span> : null}
                  </Td>
                  <Td>{a.isPublished ? <Badge tone="success">Yayında</Badge> : <Badge>Taslak</Badge>}</Td>
                  <Td className="text-right">
                    <Button size="sm" variant="ghost" onClick={() => setEditing(a)}>
                      Düzenle
                    </Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : null}
      </Card>
      <Reports programId={programId} assessments={list.data ?? []} />
    </div>
  );
}

function AssessmentForm({ programId, row, onDone }: { programId: string; row?: AssessmentRow; onDone: () => void }) {
  const templates = useTemplates();
  const cur = useCurriculum(programId);
  const [v, setV] = useState({
    templateId: row?.templateId ?? '',
    purpose: row?.purpose ?? ('PRE_TEST' as AssessmentRow['purpose']),
    title: row?.title ?? '',
    cohortId: row?.cohortId ?? '',
    lessonId: row?.lessonId ?? '',
    opensAt: toLocal(row?.opensAt ?? null),
    closesAt: toLocal(row?.closesAt ?? null),
    isRequired: row?.isRequired ?? true,
    maxAttempts: row?.maxAttempts ?? 1,
    timeLimitMinutes: row?.timeLimitMinutes?.toString() ?? '',
    passScore: row?.passScore?.toString() ?? '',
    showResults: row?.showResults ?? 'IMMEDIATE',
    isAnonymous: row?.isAnonymous ?? false,
    isPublished: row?.isPublished ?? false,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: () =>
      api(row ? `/lms/programs/${programId}/assessments/${row.id}` : `/lms/programs/${programId}/assessments`, {
        method: row ? 'PUT' : 'POST',
        body: {
          ...v,
          cohortId: v.cohortId || null,
          lessonId: v.lessonId || null,
          opensAt: fromLocal(v.opensAt),
          closesAt: fromLocal(v.closesAt),
          timeLimitMinutes: v.timeLimitMinutes === '' ? null : Number(v.timeLimitMinutes),
          passScore: v.passScore === '' ? null : Number(v.passScore),
        },
      }),
    onSuccess: onDone,
    onError: (e) => setErrors(e instanceof ApiError ? e.fieldErrors : {}),
  });
  const survey = v.purpose === 'SATISFACTION';
  const lessons = cur.data?.modules.flatMap((m) => m.lessons) ?? [];
  return (
    <Card>
      <CardHeader>
        <CardTitle>{row ? 'Değerlendirmeyi düzenle' : 'Değerlendirme ekle'}</CardTitle>
      </CardHeader>
      <CardBody className="grid gap-4">
        {save.error ? <Alert tone="danger">{errorMessage(save.error)}</Alert> : null}
        <div className="grid gap-4 md:grid-cols-3">
          <Field id="as-purpose" label="Tür">
            <Select value={v.purpose} onChange={(e) => setV({ ...v, purpose: e.target.value as AssessmentRow['purpose'] })}>
              {ASSESSMENT_PURPOSES.map((p) => (
                <option key={p} value={p}>
                  {PURPOSE_LABELS[p]}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="as-title" label="Başlık" error={errors.title}>
            <Input value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} />
          </Field>
          <Field id="as-template" label="Şablon" error={errors.templateId}>
            <Select value={v.templateId} onChange={(e) => setV({ ...v, templateId: e.target.value })}>
              <option value="">Seçin</option>
              {templates.data?.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} (s{t.version}, {t._count.questions} soru)
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="grid gap-4 md:grid-cols-4">
          <Field id="as-lesson" label="Ders (ders testi için)" error={errors.lessonId}>
            <Select value={v.lessonId} onChange={(e) => setV({ ...v, lessonId: e.target.value })}>
              <option value="">—</option>
              {lessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="as-cohort" label="Dönem">
            <Select value={v.cohortId} onChange={(e) => setV({ ...v, cohortId: e.target.value })}>
              <option value="">Tüm dönemler</option>
              {cur.data?.program.cohorts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="as-opens" label="Açılış">
            <Input type="datetime-local" value={v.opensAt} onChange={(e) => setV({ ...v, opensAt: e.target.value })} />
          </Field>
          <Field id="as-closes" label="Kapanış" error={errors.closesAt}>
            <Input type="datetime-local" value={v.closesAt} onChange={(e) => setV({ ...v, closesAt: e.target.value })} />
          </Field>
        </div>
        <div className="grid gap-4 md:grid-cols-4">
          <Field id="as-attempts" label="Deneme hakkı">
            <Input type="number" min={1} max={20} value={v.maxAttempts} onChange={(e) => setV({ ...v, maxAttempts: Number(e.target.value) })} />
          </Field>
          <Field id="as-time" label="Süre (dk)" hint="Boş = süresiz">
            <Input type="number" min={1} value={v.timeLimitMinutes} onChange={(e) => setV({ ...v, timeLimitMinutes: e.target.value })} />
          </Field>
          {!survey ? (
            <Field id="as-pass" label="Geçme notu (%)" hint="Boş = yok">
              <Input type="number" min={0} max={100} value={v.passScore} onChange={(e) => setV({ ...v, passScore: e.target.value })} />
            </Field>
          ) : null}
          <Field id="as-show" label="Sonuçları göster">
            <Select value={v.showResults} onChange={(e) => setV({ ...v, showResults: e.target.value as 'IMMEDIATE' })}>
              <option value="IMMEDIATE">Notlanınca hemen</option>
              <option value="AFTER_CLOSE">Kapanıştan sonra</option>
              <option value="NEVER">Gösterme</option>
            </Select>
          </Field>
        </div>
        <div className="flex flex-wrap gap-6 text-sm">
          <label className="flex items-center gap-2">
            <Checkbox checked={v.isRequired} onChange={(e) => setV({ ...v, isRequired: e.target.checked })} /> Zorunlu
          </label>
          {survey ? (
            <label className="flex items-center gap-2">
              <Checkbox checked={v.isAnonymous} onChange={(e) => setV({ ...v, isAnonymous: e.target.checked })} /> Anonim (raporlarda kimlik gösterilmez)
            </label>
          ) : null}
          <label className="flex items-center gap-2">
            <Checkbox checked={v.isPublished} onChange={(e) => setV({ ...v, isPublished: e.target.checked })} /> Öğrencilere yayınla
          </label>
        </div>
        {survey ? <p className="text-xs text-muted">Memnuniyet anketleri öğrenme puanlarına ve sertifika kurallarına hiçbir zaman katılmaz.</p> : null}
        <div className="flex gap-2">
          <Button onClick={() => save.mutate()} loading={save.isPending}>
            Kaydet
          </Button>
          <Button variant="ghost" onClick={onDone}>
            Vazgeç
          </Button>
          {row ? (
            <span className="ml-auto">
              <DeleteButton
                label="Sil"
                title="Değerlendirme silinsin mi?"
                description="Yanıtı olan değerlendirme silinemez; yayından kaldırın."
                onConfirm={async () => {
                  await api(`/lms/programs/${programId}/assessments/${row.id}`, { method: 'DELETE' });
                  onDone();
                }}
              />
            </span>
          ) : null}
        </div>
      </CardBody>
    </Card>
  );
}

interface AttemptRow {
  id: string;
  status: string;
  submittedAt: string | null;
  scorePct: number | null;
  assessment: { title: string; purpose: string };
  learner: { email: string; name: string } | null;
}
interface AttemptDetail {
  id: string;
  learnerEmail: string | null;
  answers: { questionId: string; optionIds: string[]; text: string | null; numberValue: number | null; score: number | null }[];
  questions: { id: string; type: string; prompt: string; points: number; options: { id: string; label: string; isCorrect: boolean }[] }[];
}

function GradingQueue({ programId, onGraded }: { programId: string; onGraded: () => void }) {
  const q = useQuery({ queryKey: ['lms', 'attempts', programId, 'SUBMITTED'], queryFn: () => api<{ data: AttemptRow[] }>(`/lms/programs/${programId}/attempts?status=SUBMITTED`).then((r) => r.data) });
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Notlandırılacak yanıtlar</CardTitle>
      </CardHeader>
      {q.isPending ? <Spinner className="m-6 size-6" /> : null}
      {q.data && !q.data.length ? <EmptyState title="Bekleyen yanıt yok" /> : null}
      <ul className="divide-y divide-line">
        {q.data?.map((a) => (
          <li key={a.id} className="grid gap-3 px-5 py-3">
            <button type="button" className="flex flex-wrap items-center gap-2 text-left" onClick={() => setOpen(open === a.id ? null : a.id)} aria-expanded={open === a.id}>
              <span className="font-medium">{a.learner?.name || a.learner?.email || 'Anonim'}</span>
              <span className="text-sm text-muted">
                {a.assessment.title} · {when(a.submittedAt)}
              </span>
            </button>
            {open === a.id ? <GradeAttempt programId={programId} attemptId={a.id} onGraded={() => { setOpen(null); void q.refetch(); onGraded(); }} /> : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function GradeAttempt({ programId, attemptId, onGraded }: { programId: string; attemptId: string; onGraded: () => void }) {
  const q = useQuery({ queryKey: ['lms', 'attempt', attemptId], queryFn: () => api<{ data: AttemptDetail }>(`/lms/programs/${programId}/attempts/${attemptId}`).then((r) => r.data) });
  const [scores, setScores] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: () => api(`/lms/programs/${programId}/attempts/${attemptId}/grade`, { method: 'PUT', body: { grades: Object.entries(scores).filter(([, s]) => s !== '').map(([questionId, s]) => ({ questionId, score: Number(s) })) } }),
    onSuccess: onGraded,
  });
  if (q.isPending) return <Spinner className="size-5" />;
  if (q.error) return <Alert tone="danger">{errorMessage(q.error)}</Alert>;
  const manual = q.data.questions.filter((x) => {
    const a = q.data.answers.find((y) => y.questionId === x.id);
    return a && a.score === null && x.points > 0 && (x.type === 'LONG_TEXT' || x.type === 'SHORT_TEXT');
  });
  return (
    <div className="grid gap-4 rounded-md bg-sunken p-4">
      {manual.map((x) => (
        <div key={x.id} className="grid gap-2">
          <p className="font-medium">{x.prompt}</p>
          <p className="whitespace-pre-line rounded-md border border-line bg-surface p-3 text-sm">{q.data.answers.find((a) => a.questionId === x.id)?.text}</p>
          <Field id={`g-${x.id}`} label={`Puan (0–${x.points})`}>
            <Input type="number" min={0} max={x.points} className="w-28" value={scores[x.id] ?? ''} onChange={(e) => setScores({ ...scores, [x.id]: e.target.value })} />
          </Field>
        </div>
      ))}
      {save.error ? <Alert tone="danger">{errorMessage(save.error)}</Alert> : null}
      <Button className="justify-self-start" onClick={() => save.mutate()} loading={save.isPending} disabled={!Object.values(scores).some((s) => s !== '')}>
        Notu kaydet
      </Button>
    </div>
  );
}

interface PrePost {
  summary: { learners: number; paired: number; preAvg: number | null; postAvg: number | null; deltaAvg: number | null };
  learners: { name: string; email: string; pre: number | null; post: number | null; delta: number | null }[];
  outcomes: { tag: string; preAvg: number | null; postAvg: number | null; delta: number | null }[];
}
interface Satisfaction {
  respondents: number;
  questions: { id: string; prompt: string; type: string; responses: number; average?: number | null; max?: number; distribution?: number[]; options?: { label: string; count: number }[]; comments?: { text: string; email: string | null }[] }[];
}

function Reports({ programId, assessments }: { programId: string; assessments: AssessmentRow[] }) {
  const [error, setError] = useState<string | null>(null);
  const prePost = useQuery({ queryKey: ['lms', 'report', 'prepost', programId], queryFn: () => api<{ data: PrePost }>(`/lms/programs/${programId}/reports/pre-post`).then((r) => r.data) });
  const surveys = assessments.filter((a) => a.purpose === 'SATISFACTION');
  const [surveyId, setSurveyId] = useState('');
  const sat = useQuery({ queryKey: ['lms', 'report', 'sat', surveyId], enabled: Boolean(surveyId), queryFn: () => api<{ data: Satisfaction }>(`/lms/programs/${programId}/reports/satisfaction/${surveyId}`).then((r) => r.data) });
  const exp = (path: string, name: string) => downloadFromApi(path, name).catch((e: Error) => setError(e.message));
  const s = prePost.data?.summary;
  return (
    <div className="grid gap-6">
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle>Ön test / son test karşılaştırması</CardTitle>
          <span className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => exp(`/lms/programs/${programId}/reports/pre-post?format=csv`, 'on-son-test.csv')}>
              CSV
            </Button>
            <Button size="sm" variant="outline" onClick={() => exp(`/lms/programs/${programId}/reports/pre-post?format=xlsx`, 'on-son-test.xlsx')}>
              Excel
            </Button>
          </span>
        </CardHeader>
        {prePost.isPending ? <Spinner className="m-6 size-6" /> : null}
        {s ? (
          <CardBody className="grid gap-6">
            <dl className="grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-4">
              {[
                ['Öğrenci', String(s.learners)],
                ['Ön test ort.', pct(s.preAvg)],
                ['Son test ort.', pct(s.postAvg)],
                ['Ortalama gelişim', s.deltaAvg === null ? '—' : `${s.deltaAvg > 0 ? '+' : ''}${s.deltaAvg} puan`],
              ].map(([k, val]) => (
                <div key={k} className="bg-surface p-4">
                  <dt className="text-xs text-muted">{k}</dt>
                  <dd className="font-display text-2xl tabular-nums">{val}</dd>
                </div>
              ))}
            </dl>
            {prePost.data!.outcomes.length ? (
              <div>
                <h3 className="mb-2 text-sm font-semibold">Öğrenme çıktılarına göre</h3>
                <ul className="grid gap-2 text-sm">
                  {prePost.data!.outcomes.map((o) => (
                    <li key={o.tag} className="grid grid-cols-[10rem_1fr_auto] items-center gap-3">
                      <span className="truncate">{o.tag}</span>
                      <span className="grid gap-1" aria-hidden>
                        <span className="h-1.5 rounded-full bg-sunken">
                          <span className="block h-full rounded-full bg-line-strong" style={{ width: `${o.preAvg ?? 0}%` }} />
                        </span>
                        <span className="h-1.5 rounded-full bg-sunken">
                          <span className="block h-full rounded-full bg-accent" style={{ width: `${o.postAvg ?? 0}%` }} />
                        </span>
                      </span>
                      <span className="tabular-nums text-muted">
                        {pct(o.preAvg)} → {pct(o.postAvg)}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-muted">Gri: ön test, renkli: son test (soru başına başarı oranı).</p>
              </div>
            ) : null}
            {prePost.data!.learners.length ? (
              <Table>
                <thead>
                  <tr>
                    <Th>Öğrenci</Th>
                    <Th className="text-right">Ön test</Th>
                    <Th className="text-right">Son test</Th>
                    <Th className="text-right">Gelişim</Th>
                  </tr>
                </thead>
                <tbody>
                  {prePost.data!.learners.map((l) => (
                    <tr key={l.email}>
                      <Td>
                        {l.name || l.email}
                        <div className="text-xs text-muted">{l.email}</div>
                      </Td>
                      <Td className="text-right tabular-nums">{pct(l.pre)}</Td>
                      <Td className="text-right tabular-nums">{pct(l.post)}</Td>
                      <Td className="text-right tabular-nums">{l.delta === null ? '—' : `${l.delta > 0 ? '+' : ''}${l.delta}`}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : (
              <p className="text-sm text-muted">Henüz notlanmış ön/son test yanıtı yok.</p>
            )}
          </CardBody>
        ) : null}
      </Card>
      {surveys.length ? (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <CardTitle>Memnuniyet anketi sonuçları</CardTitle>
            <span className="flex gap-2">
              <Select aria-label="Anket" value={surveyId} onChange={(e) => setSurveyId(e.target.value)} className="w-56">
                <option value="">Anket seçin</option>
                {surveys.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title}
                  </option>
                ))}
              </Select>
              {surveyId ? (
                <Button size="sm" variant="outline" onClick={() => exp(`/lms/programs/${programId}/reports/satisfaction/${surveyId}?format=xlsx`, 'memnuniyet.xlsx')}>
                  Excel
                </Button>
              ) : null}
            </span>
          </CardHeader>
          {sat.data ? (
            <CardBody className="grid gap-5">
              <p className="text-sm text-muted">{sat.data.respondents} yanıt</p>
              {sat.data.questions.map((x) => (
                <div key={x.id} className="grid gap-2">
                  <p className="font-medium">{x.prompt}</p>
                  {x.distribution ? (
                    <div className="grid gap-1 text-sm">
                      <p>
                        Ortalama: <strong className="tabular-nums">{x.average ?? '—'}</strong> / {x.max}
                      </p>
                      <ul className="grid gap-1">
                        {x.distribution.map((n, i) => (
                          <li key={i} className="grid grid-cols-[2rem_1fr_2rem] items-center gap-2 text-xs">
                            <span className="tabular-nums">{i + 1}</span>
                            <span className="h-1.5 rounded-full bg-sunken" aria-hidden>
                              <span className="block h-full rounded-full bg-accent" style={{ width: `${x.responses ? (n / x.responses) * 100 : 0}%` }} />
                            </span>
                            <span className="text-right tabular-nums text-muted">{n}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : x.options ? (
                    <ul className="text-sm">
                      {x.options.map((o) => (
                        <li key={o.label}>
                          {o.label}: <span className="tabular-nums">{o.count}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <ul className="grid gap-1 text-sm">
                      {x.comments?.length ? x.comments.map((c, i) => <li key={i} className="rounded-md bg-sunken px-3 py-2">“{c.text}”{c.email ? <span className="text-muted"> — {c.email}</span> : null}</li>) : <li className="text-muted">Yorum yok.</li>}
                    </ul>
                  )}
                </div>
              ))}
            </CardBody>
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}

/* ───────────── assignments ───────────── */

interface AssignmentRow {
  id: string;
  lessonId: string;
  title: string;
  instructions: unknown;
  dueAt: string | null;
  dueAfterDays: number | null;
  maxScore: number;
  passScore: number | null;
  allowLate: boolean;
  submissionTypes: string[];
  maxAttempts: number;
  lesson: { title: string };
  _count: { submissions: number };
}
interface SubmissionRow {
  id: string;
  attemptNo: number;
  text: string | null;
  link: string | null;
  fileName: string | null;
  hasFile: boolean;
  isLate: boolean;
  status: 'SUBMITTED' | 'RETURNED' | 'GRADED';
  score: number | null;
  feedback: string | null;
  submittedAt: string;
  assignment: { id: string; title: string; maxScore: number };
  learner: { email: string; name: string };
}
const TYPE_LABEL: Record<string, string> = { TEXT: 'Metin', LINK: 'Bağlantı', FILE: 'Dosya' };

export function AssignmentsAdmin({ programId }: { programId: string }) {
  const qc = useQueryClient();
  const cur = useCurriculum(programId);
  const list = useQuery({ queryKey: ['lms', 'assignments', programId], queryFn: () => api<{ data: AssignmentRow[] }>(`/lms/programs/${programId}/assignments`).then((r) => r.data) });
  const [status, setStatus] = useState<'SUBMITTED' | 'GRADED' | 'RETURNED'>('SUBMITTED');
  const subs = useQuery({ queryKey: ['lms', 'submissions', programId, status], queryFn: () => api<{ data: SubmissionRow[] }>(`/lms/programs/${programId}/submissions?status=${status}`).then((r) => r.data) });
  const [editing, setEditing] = useState<AssignmentRow | 'new' | null>(null);
  const [v, setV] = useState<Record<string, unknown>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const refresh = () => qc.invalidateQueries({ queryKey: ['lms'] });
  const start = (a: AssignmentRow | 'new') => {
    setEditing(a);
    setErrors({});
    setV(
      a === 'new'
        ? { lessonId: '', title: '', instructionsText: '', dueAt: '', dueAfterDays: '', maxScore: 100, passScore: '', allowLate: true, submissionTypes: ['TEXT'], maxAttempts: 3 }
        : { ...a, instructionsText: docText(a.instructions), dueAt: toLocal(a.dueAt), dueAfterDays: a.dueAfterDays ?? '', passScore: a.passScore ?? '' },
    );
  };
  const save = useMutation({
    mutationFn: () =>
      api(editing && editing !== 'new' ? `/lms/programs/${programId}/assignments/${editing.id}` : `/lms/programs/${programId}/assignments`, {
        method: editing && editing !== 'new' ? 'PUT' : 'POST',
        body: {
          lessonId: v.lessonId,
          title: v.title,
          instructions: textDoc(String(v.instructionsText ?? '')),
          dueAt: fromLocal(String(v.dueAt ?? '')),
          dueAfterDays: v.dueAfterDays === '' ? null : Number(v.dueAfterDays),
          maxScore: Number(v.maxScore),
          passScore: v.passScore === '' ? null : Number(v.passScore),
          allowLate: v.allowLate,
          submissionTypes: v.submissionTypes,
          maxAttempts: Number(v.maxAttempts),
        },
      }),
    onSuccess: () => {
      setEditing(null);
      void refresh();
    },
    onError: (e) => setErrors(e instanceof ApiError ? e.fieldErrors : {}),
  });
  const lessons = cur.data?.modules.flatMap((m) => m.lessons) ?? [];
  const types = (v.submissionTypes as string[] | undefined) ?? [];
  return (
    <div className="grid gap-6">
      {!editing ? (
        <div className="flex justify-end">
          <Button onClick={() => start('new')}>Ödev ekle</Button>
        </div>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{editing === 'new' ? 'Ödev ekle' : 'Ödevi düzenle'}</CardTitle>
          </CardHeader>
          <CardBody className="grid gap-4">
            {save.error ? <Alert tone="danger">{errorMessage(save.error)}</Alert> : null}
            <div className="grid gap-4 md:grid-cols-2">
              <Field id="asg-lesson" label="Ders" error={errors.lessonId}>
                <Select value={String(v.lessonId ?? '')} onChange={(e) => setV({ ...v, lessonId: e.target.value })}>
                  <option value="">Seçin</option>
                  {lessons.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.title}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field id="asg-title" label="Başlık" error={errors.title}>
                <Input value={String(v.title ?? '')} onChange={(e) => setV({ ...v, title: e.target.value })} />
              </Field>
            </div>
            <Field id="asg-instructions" label="Yönerge">
              <Textarea rows={4} value={String(v.instructionsText ?? '')} onChange={(e) => setV({ ...v, instructionsText: e.target.value })} />
            </Field>
            <div className="grid gap-4 md:grid-cols-5">
              <Field id="asg-due" label="Son teslim">
                <Input type="datetime-local" value={String(v.dueAt ?? '')} onChange={(e) => setV({ ...v, dueAt: e.target.value })} />
              </Field>
              <Field id="asg-days" label="veya kayıttan gün sonra">
                <Input type="number" min={0} value={String(v.dueAfterDays ?? '')} onChange={(e) => setV({ ...v, dueAfterDays: e.target.value })} />
              </Field>
              <Field id="asg-max" label="En yüksek puan">
                <Input type="number" min={1} value={String(v.maxScore)} onChange={(e) => setV({ ...v, maxScore: e.target.value })} />
              </Field>
              <Field id="asg-pass" label="Geçme puanı" error={errors.passScore}>
                <Input type="number" min={0} value={String(v.passScore ?? '')} onChange={(e) => setV({ ...v, passScore: e.target.value })} />
              </Field>
              <Field id="asg-att" label="Teslim hakkı">
                <Input type="number" min={1} max={20} value={String(v.maxAttempts)} onChange={(e) => setV({ ...v, maxAttempts: e.target.value })} />
              </Field>
            </div>
            <div className="flex flex-wrap gap-6 text-sm">
              {SUBMISSION_TYPES.map((t) => (
                <label key={t} className="flex items-center gap-2">
                  <Checkbox checked={types.includes(t)} onChange={(e) => setV({ ...v, submissionTypes: e.target.checked ? [...types, t] : types.filter((x) => x !== t) })} /> {TYPE_LABEL[t]}
                </label>
              ))}
              <label className="flex items-center gap-2">
                <Checkbox checked={Boolean(v.allowLate)} onChange={(e) => setV({ ...v, allowLate: e.target.checked })} /> Geç teslime izin ver
              </label>
            </div>
            <div className="flex gap-2">
              <Button onClick={() => save.mutate()} loading={save.isPending}>
                Kaydet
              </Button>
              <Button variant="ghost" onClick={() => setEditing(null)}>
                Vazgeç
              </Button>
              {editing !== 'new' ? (
                <span className="ml-auto">
                  <DeleteButton
                    label="Sil"
                    title="Ödev silinsin mi?"
                    description="Teslim edilmiş ödev silinemez."
                    onConfirm={async () => {
                      await api(`/lms/programs/${programId}/assignments/${editing.id}`, { method: 'DELETE' });
                      setEditing(null);
                      void refresh();
                    }}
                  />
                </span>
              ) : null}
            </div>
          </CardBody>
        </Card>
      )}
      <Card>
        {list.data && !list.data.length ? <EmptyState title="Ödev yok" /> : null}
        {list.data?.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Ödev</Th>
                <Th>Teslim</Th>
                <Th className="text-right">Bekleyen</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {list.data.map((a) => (
                <tr key={a.id}>
                  <Td>
                    <span className="font-medium">{a.title}</span>
                    <div className="text-xs text-muted">{a.lesson.title}</div>
                  </Td>
                  <Td className="text-sm">{a.submissionTypes.map((t) => TYPE_LABEL[t]).join(', ')}</Td>
                  <Td className="text-right tabular-nums">{a._count.submissions}</Td>
                  <Td className="text-right">
                    <Button size="sm" variant="ghost" onClick={() => start(a)}>
                      Düzenle
                    </Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : null}
      </Card>
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle>Teslimler</CardTitle>
          <Select aria-label="Durum" className="w-48" value={status} onChange={(e) => setStatus(e.target.value as 'SUBMITTED')}>
            <option value="SUBMITTED">Değerlendirilecek</option>
            <option value="RETURNED">Geri gönderilen</option>
            <option value="GRADED">Notlanan</option>
          </Select>
        </CardHeader>
        {subs.data && !subs.data.length ? <EmptyState title="Teslim yok" /> : null}
        <ul className="divide-y divide-line">
          {subs.data?.map((s) => (
            <SubmissionItem key={s.id} s={s} programId={programId} onDone={() => void refresh()} />
          ))}
        </ul>
      </Card>
    </div>
  );
}

function SubmissionItem({ s, programId, onDone }: { s: SubmissionRow; programId: string; onDone: () => void }) {
  const [score, setScore] = useState(s.score?.toString() ?? '');
  const [feedback, setFeedback] = useState(s.feedback ?? '');
  const grade = useMutation({
    mutationFn: (status: 'GRADED' | 'RETURNED') => api(`/lms/programs/${programId}/submissions/${s.id}/grade`, { method: 'PUT', body: { status, score: score === '' ? null : Number(score), feedback } }),
    onSuccess: onDone,
  });
  return (
    <li className="grid gap-3 px-5 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{s.learner.name || s.learner.email}</span>
        <span className="text-sm text-muted">
          {s.assignment.title} · {s.attemptNo}. teslim · {when(s.submittedAt)}
        </span>
        {s.isLate ? <Badge tone="warning">Geç</Badge> : null}
      </div>
      {s.text ? <p className="whitespace-pre-line rounded-md bg-sunken p-3 text-sm">{s.text}</p> : null}
      {s.link ? (
        <a href={s.link} target="_blank" rel="noopener noreferrer" className="text-sm underline">
          {s.link}
        </a>
      ) : null}
      {s.hasFile ? (
        <Button size="sm" variant="outline" className="justify-self-start" onClick={() => void downloadFromApi(`/lms/programs/${programId}/submissions/${s.id}/file`, s.fileName ?? 'dosya')}>
          {s.fileName ?? 'Dosya'} indir
        </Button>
      ) : null}
      <div className="grid gap-2 md:grid-cols-[8rem_1fr_auto] md:items-end">
        <Field id={`sc-${s.id}`} label={`Puan (/${s.assignment.maxScore})`}>
          <Input type="number" min={0} max={s.assignment.maxScore} value={score} onChange={(e) => setScore(e.target.value)} />
        </Field>
        <Field id={`fb-${s.id}`} label="Geri bildirim">
          <Input value={feedback} onChange={(e) => setFeedback(e.target.value)} />
        </Field>
        <span className="flex gap-2">
          <Button size="sm" onClick={() => grade.mutate('GRADED')} loading={grade.isPending && grade.variables === 'GRADED'} disabled={score === ''}>
            Notla
          </Button>
          <Button size="sm" variant="outline" onClick={() => grade.mutate('RETURNED')} loading={grade.isPending && grade.variables === 'RETURNED'}>
            Düzeltmeye gönder
          </Button>
        </span>
      </div>
      {grade.error ? <Alert tone="danger">{errorMessage(grade.error)}</Alert> : null}
    </li>
  );
}

/** Plain text ↔ minimal rich-text document (instructions are simple paragraphs here). */
function textDoc(text: string) {
  const paras = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  return paras.length ? { type: 'doc', content: paras.map((p) => ({ type: 'paragraph', content: [{ type: 'text', text: p }] })) } : null;
}
function docText(doc: unknown): string {
  const d = doc as { content?: { content?: { text?: string }[] }[] } | null;
  return (d?.content ?? []).map((p) => (p.content ?? []).map((t) => t.text ?? '').join('')).join('\n\n');
}

/* ───────────── certificates ───────────── */

interface CertData {
  settings: { certificateEnabled: boolean; certificateHours: number | null; minProgressPct: number; minPostTestPct: number | null; minAttendancePct: number | null };
  learners: { enrollmentId: string; name: string; email: string; progressPct: number; certificate: { id: string; serial: string; issuedAt: string; revokedAt: string | null } | null; check: { conditions: { key: string; label: string; met: boolean }[] } | null }[];
}

export function CertificatesAdmin({ programId, canManage }: { programId: string; canManage: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['lms', 'certificates', programId], queryFn: () => api<{ data: CertData }>(`/lms/programs/${programId}/certificates`).then((r) => r.data) });
  const [v, setV] = useState<CertData['settings'] | null>(null);
  const settings = v ?? q.data?.settings ?? null;
  const refresh = () => qc.invalidateQueries({ queryKey: ['lms', 'certificates', programId] });
  const save = useMutation({ mutationFn: () => api(`/lms/programs/${programId}/certificates/settings`, { method: 'PUT', body: settings }), onSuccess: () => { setV(null); void refresh(); } });
  const issue = useMutation({ mutationFn: (enrollmentId: string) => api(`/lms/programs/${programId}/certificates`, { method: 'POST', body: { enrollmentId } }), onSuccess: refresh });
  if (q.isPending || !settings) return <Spinner className="size-6" />;
  const num = (s: string) => (s === '' ? null : Number(s));
  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Sertifika kuralı</CardTitle>
        </CardHeader>
        <CardBody className="grid gap-4">
          {save.error ? <Alert tone="danger">{errorMessage(save.error)}</Alert> : null}
          <fieldset disabled={!canManage} className="grid gap-4">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={settings.certificateEnabled} onChange={(e) => setV({ ...settings, certificateEnabled: e.target.checked })} /> Koşulları sağlayan öğrencilere otomatik sertifika ver
            </label>
            <div className="grid gap-4 md:grid-cols-4">
              <Field id="c-progress" label="Ders tamamlama (%)">
                <Input type="number" min={0} max={100} value={settings.minProgressPct} onChange={(e) => setV({ ...settings, minProgressPct: Number(e.target.value) })} />
              </Field>
              <Field id="c-post" label="Son test en az (%)" hint="Boş = aranmaz">
                <Input type="number" min={0} max={100} value={settings.minPostTestPct ?? ''} onChange={(e) => setV({ ...settings, minPostTestPct: num(e.target.value) })} />
              </Field>
              <Field id="c-att" label="Canlı ders katılımı (%)" hint="Boş = aranmaz">
                <Input type="number" min={0} max={100} value={settings.minAttendancePct ?? ''} onChange={(e) => setV({ ...settings, minAttendancePct: num(e.target.value) })} />
              </Field>
              <Field id="c-hours" label="Sertifikada yazacak saat">
                <Input type="number" min={1} value={settings.certificateHours ?? ''} onChange={(e) => setV({ ...settings, certificateHours: num(e.target.value) })} />
              </Field>
            </div>
          </fieldset>
          {canManage ? (
            <Button className="justify-self-start" onClick={() => save.mutate()} loading={save.isPending} disabled={!v}>
              Kaydet
            </Button>
          ) : (
            <p className="text-xs text-muted">Kuralı yalnızca eğitim yöneticileri değiştirebilir.</p>
          )}
        </CardBody>
      </Card>
      {issue.error ? <Alert tone="danger">{errorMessage(issue.error)}</Alert> : null}
      <Card>
        <Table>
          <thead>
            <tr>
              <Th>Öğrenci</Th>
              <Th className="text-right">İlerleme</Th>
              <Th>Sertifika</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {q.data!.learners.map((l) => (
              <tr key={l.enrollmentId}>
                <Td>
                  {l.name}
                  <div className="text-xs text-muted">{l.email}</div>
                </Td>
                <Td className="text-right tabular-nums">%{l.progressPct}</Td>
                <Td className="text-sm">
                  {l.certificate ? (
                    <>
                      <a href={`/sertifika/${l.certificate.serial}`} target="_blank" className="font-mono">
                        {l.certificate.serial}
                      </a>
                      {l.certificate.revokedAt ? <Badge tone="danger" className="ml-2">İptal</Badge> : <span className="ml-2 text-muted">{when(l.certificate.issuedAt)}</span>}
                    </>
                  ) : (
                    <span className="text-muted">{l.check?.conditions.filter((c) => !c.met).map((c) => c.label).join(' · ') || 'Koşullar sağlandı'}</span>
                  )}
                </Td>
                <Td className="whitespace-nowrap text-right">
                  {canManage && l.certificate && !l.certificate.revokedAt ? (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => void downloadFromApi(`/lms/certificates/${l.certificate!.id}/pdf`, `sertifika-${l.certificate!.serial}.pdf`)}>
                        PDF
                      </Button>
                      <RevokeButton id={l.certificate.id} onDone={() => void refresh()} />
                    </>
                  ) : null}
                  {canManage && !l.certificate ? (
                    <Button size="sm" variant="ghost" onClick={() => issue.mutate(l.enrollmentId)}>
                      Elle ver
                    </Button>
                  ) : null}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}

function RevokeButton({ id, onDone }: { id: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const revoke = useMutation({ mutationFn: () => api(`/lms/certificates/${id}/revoke`, { method: 'POST', body: { reason } }), onSuccess: onDone });
  if (!open)
    return (
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        İptal et
      </Button>
    );
  return (
    <span className="inline-flex items-center gap-1">
      <Input aria-label="İptal nedeni" placeholder="Neden" className="w-40" value={reason} onChange={(e) => setReason(e.target.value)} />
      <Button size="sm" variant="danger" onClick={() => revoke.mutate()} loading={revoke.isPending} disabled={reason.trim().length < 3}>
        Onayla
      </Button>
    </span>
  );
}
