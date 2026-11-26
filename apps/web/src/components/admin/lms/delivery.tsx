'use client';

import { ATTENDANCE_LABELS, ATTENDANCE_STATUSES } from '@cozomia/validation';
import { Alert, Badge, Button, Card, CardBody, CardHeader, CardTitle, Checkbox, EmptyState, Field, Input, Select, Spinner, Table, Td, Textarea, Th, type Tone } from '@cozomia/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { DeleteButton } from '@/components/admin/crm/work-panels';
import { api } from '@/lib/api/client';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { type CurriculumDto, useCurriculum } from './curriculum';

const dtf = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul' });
const when = (iso: string | null) => (iso ? dtf.format(new Date(iso)) : '—');
const toLocal = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '');
const fromLocal = (v: string) => (v ? new Date(v).toISOString() : null);

interface SessionRow {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  status: 'SCHEDULED' | 'COMPLETED' | 'CANCELLED';
  location: string | null;
  joinUrl: string | null;
  recordingUrl: string | null;
  notes: string | null;
  cancelReason: string | null;
  previousStartsAt: string | null;
  cohort: { id: string; name: string };
  lesson: { id: string; title: string } | null;
  _count: { attendances: number };
}

const STATUS: Record<SessionRow['status'], { label: string; tone: Tone }> = {
  SCHEDULED: { label: 'Planlandı', tone: 'info' },
  COMPLETED: { label: 'Yapıldı', tone: 'success' },
  CANCELLED: { label: 'İptal', tone: 'danger' },
};

export function SessionsAdmin({ programId }: { programId: string }) {
  const qc = useQueryClient();
  const cur = useCurriculum(programId);
  const [cohortId, setCohortId] = useState('');
  const [editing, setEditing] = useState<SessionRow | 'new' | null>(null);
  const [roster, setRoster] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ['lms', 'sessions', programId, cohortId],
    queryFn: () => api<{ data: SessionRow[] }>(`/lms/programs/${programId}/sessions${cohortId ? `?cohortId=${cohortId}` : ''}`).then((r) => r.data),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['lms', 'sessions', programId] });
  if (cur.isPending) return <Spinner className="size-6" />;
  const cohorts = cur.data?.program.cohorts ?? [];
  if (!cohorts.length) return <Alert tone="info">Canlı ders planlamak için önce programa bir dönem ekleyin (Satış → Programlar).</Alert>;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end gap-2">
        <Field id="s-cohort-filter" label="Dönem">
          <Select value={cohortId} onChange={(e) => setCohortId(e.target.value)}>
            <option value="">Tüm dönemler</option>
            {cohorts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        {!editing ? (
          <Button className="ml-auto" onClick={() => setEditing('new')}>
            Canlı ders planla
          </Button>
        ) : null}
      </div>
      {editing ? <SessionForm programId={programId} curriculum={cur.data!} session={editing === 'new' ? undefined : editing} onDone={() => { setEditing(null); void refresh(); }} /> : null}
      <Card>
        {list.isPending ? <Spinner className="m-6 size-6" /> : null}
        {list.error ? <Alert tone="danger">{errorMessage(list.error)}</Alert> : null}
        {list.data && !list.data.length ? <EmptyState title="Planlanmış canlı ders yok" /> : null}
        {list.data?.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Ders</Th>
                <Th>Zaman</Th>
                <Th>Dönem</Th>
                <Th>Durum</Th>
                <Th className="text-right">Yoklama</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {list.data.map((s) => (
                <tr key={s.id}>
                  <Td>
                    <span className="font-medium">{s.title}</span>
                    {s.lesson ? <div className="text-xs text-muted">{s.lesson.title}</div> : null}
                  </Td>
                  <Td className="text-sm">
                    {when(s.startsAt)}
                    {s.previousStartsAt ? <div className="text-xs text-muted">Önceki: {when(s.previousStartsAt)}</div> : null}
                  </Td>
                  <Td className="text-sm">{s.cohort.name}</Td>
                  <Td>
                    <Badge tone={STATUS[s.status].tone}>{STATUS[s.status].label}</Badge>
                    {s.cancelReason ? <div className="text-xs text-muted">{s.cancelReason}</div> : null}
                  </Td>
                  <Td className="text-right tabular-nums">{s._count.attendances}</Td>
                  <Td className="whitespace-nowrap text-right">
                    {s.status !== 'CANCELLED' ? (
                      <>
                        <Button size="sm" variant="ghost" onClick={() => setRoster(roster === s.id ? null : s.id)}>
                          Yoklama
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setEditing(s)}>
                          Düzenle
                        </Button>
                      </>
                    ) : null}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : null}
      </Card>
      {roster ? <AttendancePanel key={roster} programId={programId} sessionId={roster} title={list.data?.find((s) => s.id === roster)?.title ?? ''} onSaved={refresh} /> : null}
    </div>
  );
}

function SessionForm({ programId, curriculum, session, onDone }: { programId: string; curriculum: CurriculumDto; session?: SessionRow; onDone: () => void }) {
  const lessons = curriculum.modules.flatMap((m) => m.lessons);
  const [v, setV] = useState({
    cohortId: session?.cohort.id ?? curriculum.program.cohorts[0]!.id,
    lessonId: session?.lesson?.id ?? '',
    title: session?.title ?? '',
    startsAt: toLocal(session?.startsAt ?? null),
    endsAt: toLocal(session?.endsAt ?? null),
    joinUrl: session?.joinUrl ?? '',
    location: session?.location ?? '',
    notes: session?.notes ?? '',
    recordingUrl: session?.recordingUrl ?? '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const save = useMutation({
    mutationFn: () =>
      api(session ? `/lms/programs/${programId}/sessions/${session.id}` : `/lms/programs/${programId}/sessions`, {
        method: session ? 'PUT' : 'POST',
        body: { ...v, lessonId: v.lessonId || null, startsAt: fromLocal(v.startsAt), endsAt: fromLocal(v.endsAt) },
      }),
    onSuccess: onDone,
    onError: (e) => setErrors(e instanceof ApiError ? e.fieldErrors : {}),
  });
  const cancel = useMutation({ mutationFn: () => api(`/lms/programs/${programId}/sessions/${session!.id}/cancel`, { method: 'POST', body: { reason } }), onSuccess: onDone });
  return (
    <Card>
      <CardHeader>
        <CardTitle>{session ? 'Canlı dersi düzenle' : 'Canlı ders planla'}</CardTitle>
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
          {session ? <Alert tone="info">Başlangıç saatini değiştirirseniz öğrencilere e-posta gider ve hatırlatmalar yeniden kurulur.</Alert> : null}
          <div className="grid gap-4 md:grid-cols-3">
            <Field id="s-title" label="Başlık" error={errors.title}>
              <Input value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} />
            </Field>
            <Field id="s-cohort" label="Dönem" error={errors.cohortId}>
              <Select value={v.cohortId} onChange={(e) => setV({ ...v, cohortId: e.target.value })}>
                {curriculum.program.cohorts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field id="s-lesson" label="Bağlı ders (isteğe bağlı)">
              <Select value={v.lessonId} onChange={(e) => setV({ ...v, lessonId: e.target.value })}>
                <option value="">—</option>
                {lessons.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Field id="s-start" label="Başlangıç" error={errors.startsAt}>
              <Input type="datetime-local" value={v.startsAt} onChange={(e) => setV({ ...v, startsAt: e.target.value })} />
            </Field>
            <Field id="s-end" label="Bitiş" error={errors.endsAt}>
              <Input type="datetime-local" value={v.endsAt} onChange={(e) => setV({ ...v, endsAt: e.target.value })} />
            </Field>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Field id="s-join" label="Toplantı bağlantısı (Zoom, Meet…)" hint="Şifreli saklanır; öğrenciler dersten 30 dk önce görür." error={errors.joinUrl}>
              <Input type="url" value={v.joinUrl} onChange={(e) => setV({ ...v, joinUrl: e.target.value })} />
            </Field>
            <Field id="s-location" label="Yer (yüz yüze ise)" error={errors.location}>
              <Input value={v.location} onChange={(e) => setV({ ...v, location: e.target.value })} />
            </Field>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Field id="s-recording" label="Kayıt bağlantısı (ders sonrası)" error={errors.recordingUrl}>
              <Input type="url" value={v.recordingUrl} onChange={(e) => setV({ ...v, recordingUrl: e.target.value })} />
            </Field>
            <Field id="s-notes" label="Notlar (yalnızca ekip)">
              <Textarea rows={2} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} />
            </Field>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={save.isPending}>
              Kaydet
            </Button>
            <Button type="button" variant="ghost" onClick={onDone}>
              Vazgeç
            </Button>
          </div>
        </form>
        {session ? (
          <form
            className="mt-6 flex flex-wrap items-end gap-2 border-t border-line pt-4"
            onSubmit={(e) => {
              e.preventDefault();
              cancel.mutate();
            }}
          >
            <Field id="s-cancel" label="İptal nedeni" className="min-w-64 flex-1">
              <Input value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
            <Button type="submit" variant="danger" loading={cancel.isPending} disabled={reason.trim().length < 3}>
              Dersi iptal et
            </Button>
            {cancel.error ? <Alert tone="danger">{errorMessage(cancel.error)}</Alert> : null}
          </form>
        ) : null}
      </CardBody>
    </Card>
  );
}

function AttendancePanel({ programId, sessionId, title, onSaved }: { programId: string; sessionId: string; title: string; onSaved: () => void }) {
  const q = useQuery({ queryKey: ['lms', 'attendance', sessionId], queryFn: () => api<{ data: { enrollmentId: string; name: string; email: string; status: string | null }[] }>(`/lms/programs/${programId}/sessions/${sessionId}/attendance`).then((r) => r.data) });
  const [marks, setMarks] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: () => api(`/lms/programs/${programId}/sessions/${sessionId}/attendance`, { method: 'PUT', body: { records: Object.entries(marks).map(([enrollmentId, status]) => ({ enrollmentId, status })) } }),
    onSuccess: () => {
      setMarks({});
      onSaved();
      void q.refetch();
    },
  });
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Yoklama: {title}</CardTitle>
        {q.data?.length ? (
          <Button size="sm" variant="outline" onClick={() => setMarks(Object.fromEntries(q.data!.map((r) => [r.enrollmentId, 'PRESENT'])))}>
            Hepsi katıldı
          </Button>
        ) : null}
      </CardHeader>
      {q.isPending ? <Spinner className="m-6 size-6" /> : null}
      {q.data && !q.data.length ? <EmptyState title="Bu dönemde kayıtlı öğrenci yok" /> : null}
      {q.data?.length ? (
        <>
          <Table>
            <tbody>
              {q.data.map((r) => (
                <tr key={r.enrollmentId}>
                  <Td>
                    {r.name || r.email}
                    <div className="text-xs text-muted">{r.email}</div>
                  </Td>
                  <Td>
                    <div role="radiogroup" aria-label={`${r.name || r.email} yoklama`} className="flex flex-wrap gap-1">
                      {ATTENDANCE_STATUSES.map((st) => {
                        const current = marks[r.enrollmentId] ?? r.status;
                        return (
                          <button
                            key={st}
                            type="button"
                            role="radio"
                            aria-checked={current === st}
                            onClick={() => setMarks((m) => ({ ...m, [r.enrollmentId]: st }))}
                            className="rounded-full border border-line px-2.5 py-1 text-xs aria-checked:border-ink aria-checked:bg-ink aria-checked:text-paper"
                          >
                            {ATTENDANCE_LABELS[st]}
                          </button>
                        );
                      })}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <CardBody className="flex items-center gap-3">
            <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!Object.keys(marks).length}>
              Yoklamayı kaydet
            </Button>
            {save.error ? <Alert tone="danger">{errorMessage(save.error)}</Alert> : null}
            {save.isSuccess ? <span className="text-sm text-success">Kaydedildi.</span> : null}
          </CardBody>
        </>
      ) : null}
    </Card>
  );
}

/* ───────────── learners ───────────── */

interface LearnerRow {
  id: string;
  status: string;
  source: string;
  progressPct: number;
  activatedAt: string;
  completedAt: string | null;
  accessExpiresAt: string | null;
  attended: number;
  cohort: { id: string; name: string } | null;
  contactId: string | null;
  user: { id: string; email: string; name: string };
}
const ENROLL_STATUS: Record<string, { label: string; tone: Tone }> = {
  ACTIVE: { label: 'Aktif', tone: 'info' },
  COMPLETED: { label: 'Tamamladı', tone: 'success' },
  CANCELLED: { label: 'İptal', tone: 'neutral' },
  REFUNDED: { label: 'İade', tone: 'neutral' },
};

export function LearnersAdmin({ programId, canEnroll }: { programId: string; canEnroll: boolean }) {
  const qc = useQueryClient();
  const cur = useCurriculum(programId);
  const list = useQuery({ queryKey: ['lms', 'learners', programId], queryFn: () => api<{ data: LearnerRow[] }>(`/lms/programs/${programId}/learners`).then((r) => r.data) });
  const [v, setV] = useState({ email: '', cohortId: '', accessExpiresAt: '' });
  const enroll = useMutation({
    mutationFn: () => api(`/lms/programs/${programId}/learners`, { method: 'POST', body: { email: v.email, cohortId: v.cohortId || null, accessExpiresAt: fromLocal(v.accessExpiresAt) } }),
    onSuccess: () => {
      setV({ ...v, email: '' });
      void qc.invalidateQueries({ queryKey: ['lms', 'learners', programId] });
    },
  });
  const cohorts = cur.data?.program.cohorts ?? [];
  return (
    <div className="grid gap-6">
      {canEnroll ? (
        <Card>
          <CardHeader>
            <CardTitle>Elle kayıt</CardTitle>
          </CardHeader>
          <CardBody>
            <form
              className="grid gap-3 md:grid-cols-[1.4fr_1fr_1fr_auto] md:items-end"
              onSubmit={(e) => {
                e.preventDefault();
                enroll.mutate();
              }}
            >
              <Field id="en-email" label="Öğrencinin e-postası" hint="Öğrencinin hesabı olmalı.">
                <Input type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} />
              </Field>
              <Field id="en-cohort" label="Dönem">
                <Select value={v.cohortId} onChange={(e) => setV({ ...v, cohortId: e.target.value })}>
                  <option value="">{cohorts.length ? 'Seçin' : '—'}</option>
                  {cohorts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field id="en-expiry" label="Erişim bitişi (isteğe bağlı)">
                <Input type="datetime-local" value={v.accessExpiresAt} onChange={(e) => setV({ ...v, accessExpiresAt: e.target.value })} />
              </Field>
              <Button type="submit" loading={enroll.isPending}>
                Kaydet
              </Button>
            </form>
            {enroll.error ? <Alert tone="danger" className="mt-3">{errorMessage(enroll.error)}</Alert> : null}
            <p className="mt-2 text-xs text-muted">Kurumsal gruplar, burslar ve dönem değişiklikleri için. Satın alınan kayıtlar ödeme sonrası otomatik oluşur.</p>
          </CardBody>
        </Card>
      ) : null}
      <Card>
        {list.isPending ? <Spinner className="m-6 size-6" /> : null}
        {list.data && !list.data.length ? <EmptyState title="Henüz kayıtlı öğrenci yok" /> : null}
        {list.data?.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Öğrenci</Th>
                <Th>Dönem</Th>
                <Th>Durum</Th>
                <Th>İlerleme</Th>
                <Th className="text-right">Katılım</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {list.data.map((e) => (
                <tr key={e.id}>
                  <Td>
                    {e.contactId ? <a href={`/yonetim/kisiler/${e.contactId}`}>{e.user.name || e.user.email}</a> : e.user.name || e.user.email}
                    <div className="text-xs text-muted">
                      {e.user.email} · {e.source === 'PURCHASE' ? 'Satın alma' : 'Elle'}
                    </div>
                  </Td>
                  <Td className="text-sm">{e.cohort?.name ?? '—'}</Td>
                  <Td>
                    <Badge tone={ENROLL_STATUS[e.status]?.tone ?? 'neutral'}>{ENROLL_STATUS[e.status]?.label ?? e.status}</Badge>
                  </Td>
                  <Td className="min-w-36">
                    <div className="flex items-center gap-2">
                      <span aria-hidden className="h-1.5 flex-1 rounded-full bg-sunken">
                        <span className="block h-full rounded-full bg-accent" style={{ width: `${e.progressPct}%` }} />
                      </span>
                      <span className="text-xs tabular-nums">%{e.progressPct}</span>
                    </div>
                  </Td>
                  <Td className="text-right tabular-nums">{e.attended}</Td>
                  <Td className="text-right">
                    {canEnroll && e.source !== 'PURCHASE' && ['ACTIVE', 'COMPLETED'].includes(e.status) ? (
                      <DeleteButton
                        label="Kaydı iptal et"
                        title="Kayıt iptal edilsin mi?"
                        description={`${e.user.email} bu programa erişemez.`}
                        onConfirm={async () => {
                          await api(`/lms/programs/${programId}/learners/${e.id}`, { method: 'DELETE' });
                          void qc.invalidateQueries({ queryKey: ['lms', 'learners', programId] });
                        }}
                      />
                    ) : null}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : null}
      </Card>
    </div>
  );
}

/* ───────────── announcements ───────────── */

export function AnnouncementsAdmin({ programId }: { programId: string }) {
  const qc = useQueryClient();
  const cur = useCurriculum(programId);
  const list = useQuery({ queryKey: ['lms', 'announcements', programId], queryFn: () => api<{ data: { id: string; title: string; body: string; publishedAt: string; cohort: { name: string } | null; author: { email: string } | null }[] }>(`/lms/programs/${programId}/announcements`).then((r) => r.data) });
  const [v, setV] = useState({ cohortId: '', title: '', body: '', notify: true });
  const post = useMutation({
    mutationFn: () => api(`/lms/programs/${programId}/announcements`, { method: 'POST', body: { ...v, cohortId: v.cohortId || null } }),
    onSuccess: () => {
      setV({ ...v, title: '', body: '' });
      void qc.invalidateQueries({ queryKey: ['lms', 'announcements', programId] });
    },
  });
  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Yeni duyuru</CardTitle>
        </CardHeader>
        <CardBody>
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              post.mutate();
            }}
          >
            {post.error ? <Alert tone="danger">{errorMessage(post.error)}</Alert> : null}
            <div className="grid gap-3 md:grid-cols-[2fr_1fr]">
              <Field id="an-title" label="Başlık">
                <Input value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} />
              </Field>
              <Field id="an-cohort" label="Kime">
                <Select value={v.cohortId} onChange={(e) => setV({ ...v, cohortId: e.target.value })}>
                  <option value="">Tüm dönemler</option>
                  {cur.data?.program.cohorts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field id="an-body" label="Metin">
              <Textarea rows={4} value={v.body} onChange={(e) => setV({ ...v, body: e.target.value })} />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={v.notify} onChange={(e) => setV({ ...v, notify: e.target.checked })} /> Öğrencilere e-postayla da gönder
            </label>
            <div>
              <Button type="submit" loading={post.isPending} disabled={!v.title.trim() || !v.body.trim()}>
                Yayınla
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
      {list.data?.length ? (
        <ul className="grid gap-3">
          {list.data.map((a) => (
            <li key={a.id}>
              <Card>
                <CardBody className="grid gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold">{a.title}</p>
                    <span className="text-xs text-muted">
                      {when(a.publishedAt)} · {a.cohort?.name ?? 'Tüm dönemler'}
                      {a.author ? ` · ${a.author.email}` : ''}
                    </span>
                    <span className="ml-auto">
                      <DeleteButton
                        label="Sil"
                        title="Duyuru silinsin mi?"
                        description="Öğrenci panelinden kaldırılır (gönderilmiş e-postalar geri alınamaz)."
                        onConfirm={async () => {
                          await api(`/lms/programs/${programId}/announcements/${a.id}`, { method: 'DELETE' });
                          void qc.invalidateQueries({ queryKey: ['lms', 'announcements', programId] });
                        }}
                      />
                    </span>
                  </div>
                  <p className="whitespace-pre-line text-sm">{a.body}</p>
                </CardBody>
              </Card>
            </li>
          ))}
        </ul>
      ) : list.data ? (
        <EmptyState title="Henüz duyuru yok" />
      ) : null}
    </div>
  );
}
