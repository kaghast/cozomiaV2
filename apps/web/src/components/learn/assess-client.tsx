'use client';

import { LIKERT_LABELS, PURPOSE_LABELS } from '@cozomia/validation';
import { Alert, Badge, Button, Field, Input, Spinner, Textarea } from '@cozomia/ui';
import { CheckCircle2, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { RichText } from '@/components/content/rich-text';
import { api, refreshSession } from '@/lib/api/client';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { API_PUBLIC_URL } from '@/lib/env';
import { COOKIES, CSRF_HEADER } from '@cozomia/shared';
import { downloadFromApi } from './learn-client';

/* ───────────── assessment attempt ───────────── */

interface AttemptQuestion {
  id: string;
  type: 'SINGLE' | 'MULTI' | 'TRUE_FALSE' | 'SHORT_TEXT' | 'LONG_TEXT' | 'RATING' | 'LIKERT';
  prompt: string;
  required: boolean;
  points: number;
  scale: { min: number; max: number } | null;
  options: { id: string; label: string; isCorrect?: boolean }[];
  answer: { optionIds: string[]; text: string | null; numberValue: number | null; score?: number | null } | null;
}
interface Attempt {
  id: string;
  status: 'IN_PROGRESS' | 'SUBMITTED' | 'GRADED';
  attemptNo: number;
  deadline: string | null;
  assessment: { id: string; title: string; purpose: keyof typeof PURPOSE_LABELS; programId: string; maxAttempts: number; passScore: number | null };
  result: { scorePct: number | null; finalScore: number | null; maxScore: number | null; passed: boolean | null } | null;
  questions: AttemptQuestion[];
}
type Answer = { optionIds: string[]; text: string | null; numberValue: number | null };

export function AttemptRunner({ assessmentId, programId }: { assessmentId: string; programId: string }) {
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [submitting, setSubmitting] = useState(false);
  const dirty = useRef<Set<string>>(new Set());
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    api<{ data: Attempt }>(`/learn/assessments/${assessmentId}/attempts`, { method: 'POST' })
      .then((r) => {
        setAttempt(r.data);
        setAnswers(Object.fromEntries(r.data.questions.map((q) => [q.id, { optionIds: q.answer?.optionIds ?? [], text: q.answer?.text ?? null, numberValue: q.answer?.numberValue ?? null }])));
      })
      .catch((e) => setError(errorMessage(e)));
  }, [assessmentId]);

  const flush = useCallback(async () => {
    if (!attempt || attempt.status !== 'IN_PROGRESS' || !dirty.current.size) return;
    const ids = [...dirty.current];
    dirty.current.clear();
    setSaving('saving');
    try {
      await api(`/learn/attempts/${attempt.id}/answers`, { method: 'PUT', body: { answers: ids.map((questionId) => ({ questionId, ...answers[questionId] })) } });
      setSaving('saved');
    } catch (e) {
      setError(errorMessage(e));
      if (e instanceof ApiError && e.status === 409) window.location.reload();
    }
  }, [attempt, answers]);

  // Autosave a moment after the last change; tick the timer.
  useEffect(() => {
    const t = setTimeout(() => void flush(), 800);
    return () => clearTimeout(t);
  }, [answers, flush]);
  useEffect(() => {
    if (!attempt?.deadline) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [attempt?.deadline]);

  if (error && !attempt) return <Alert tone="danger">{error}</Alert>;
  if (!attempt) return <Spinner className="size-6" />;
  const back = `/hesabim/egitimlerim/${programId}`;
  const set = (qid: string, patch: Partial<Answer>) => {
    dirty.current.add(qid);
    setMissing((m) => {
      const n = new Set(m);
      n.delete(qid);
      return n;
    });
    setAnswers((a) => ({ ...a, [qid]: { ...a[qid]!, ...patch } }));
  };
  const submit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await flush();
      const r = await api<{ data: Attempt }>(`/learn/attempts/${attempt.id}/submit`, { method: 'POST' });
      setAttempt(r.data);
      window.scrollTo({ top: 0 });
    } catch (e) {
      if (e instanceof ApiError && e.status === 422) setMissing(new Set((e.problem.errors ?? []).map((x) => x.path.replace('answers.', ''))));
      setError(errorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  const left = attempt.deadline ? Math.max(0, Math.floor((new Date(attempt.deadline).getTime() - now) / 1000)) : null;
  const locked = attempt.status !== 'IN_PROGRESS';
  const survey = attempt.assessment.purpose === 'SATISFACTION';

  return (
    <div className="grid gap-8">
      <nav aria-label="Konum" className="text-sm text-muted">
        <Link href={back}>Programa dön</Link>
      </nav>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.14em] text-muted">{PURPOSE_LABELS[attempt.assessment.purpose]}</p>
          <h1 className="font-display text-4xl font-medium">{attempt.assessment.title}</h1>
          {attempt.assessment.maxAttempts > 1 ? <p className="mt-1 text-sm text-muted">{attempt.attemptNo}. deneme / {attempt.assessment.maxAttempts}</p> : null}
        </div>
        {!locked && left !== null ? (
          <p role="timer" aria-live="off" className={`rounded-md px-3 py-2 font-mono tabular-nums ${left < 60 ? 'bg-danger-soft text-danger' : 'bg-sunken'}`}>
            {String(Math.floor(left / 60)).padStart(2, '0')}:{String(left % 60).padStart(2, '0')}
          </p>
        ) : null}
      </header>

      {locked ? (
        <div role="status" className="grid gap-2 rounded-lg border border-line bg-surface p-5">
          {attempt.result ? (
            <>
              <p className="flex items-center gap-2 text-lg font-semibold">
                {attempt.result.passed === false ? <XCircle className="size-5 text-danger" aria-hidden /> : <CheckCircle2 className="size-5 text-success" aria-hidden />}
                {attempt.result.scorePct !== null ? `Puanınız: %${attempt.result.scorePct}` : 'Yanıtlarınız alındı'}
                {attempt.result.passed === true ? <Badge tone="success">Geçti</Badge> : attempt.result.passed === false ? <Badge tone="danger">Geçmedi</Badge> : null}
              </p>
              {attempt.result.maxScore ? <p className="text-sm text-muted">{attempt.result.finalScore} / {attempt.result.maxScore} puan</p> : null}
            </>
          ) : (
            <p className="text-lg font-semibold">{survey ? 'Teşekkürler, yanıtlarınız alındı.' : attempt.status === 'SUBMITTED' ? 'Yanıtlarınız alındı; açık uçlu sorular eğitmeniniz tarafından değerlendirilecek.' : 'Yanıtlarınız alındı.'}</p>
          )}
          <Link href={back} className="text-sm">
            Programa dön
          </Link>
        </div>
      ) : null}

      {error ? <Alert tone="danger">{error}</Alert> : null}

      <ol className="grid gap-6">
        {attempt.questions.map((q, i) => {
          const a = answers[q.id] ?? { optionIds: [], text: null, numberValue: null };
          const name = `q-${q.id}`;
          const invalid = missing.has(q.id);
          return (
            <li key={q.id} className={`grid gap-3 rounded-lg border p-5 ${invalid ? 'border-danger' : 'border-line'} bg-surface`}>
              <fieldset className="grid gap-3" disabled={locked}>
                <legend className="mb-2 font-medium">
                  <span className="mr-2 font-mono text-xs text-subtle">{i + 1}.</span>
                  {q.prompt}
                  {q.required ? <span className="text-danger" aria-label="zorunlu"> *</span> : null}
                  {q.points > 0 && !survey ? <span className="ml-2 text-xs font-normal text-muted">({q.points} puan)</span> : null}
                </legend>
                {q.type === 'SINGLE' || q.type === 'TRUE_FALSE' || q.type === 'MULTI'
                  ? q.options.map((o) => (
                      <label key={o.id} className={`flex items-center gap-3 rounded-md border px-3 py-2 ${o.isCorrect ? 'border-success' : 'border-line'}`}>
                        <input
                          type={q.type === 'MULTI' ? 'checkbox' : 'radio'}
                          name={name}
                          checked={a.optionIds.includes(o.id)}
                          onChange={(e) => set(q.id, { optionIds: q.type === 'MULTI' ? (e.target.checked ? [...a.optionIds, o.id] : a.optionIds.filter((x) => x !== o.id)) : [o.id] })}
                        />
                        <span>{o.label}</span>
                        {o.isCorrect ? <CheckCircle2 className="ml-auto size-4 text-success" aria-label="Doğru yanıt" /> : null}
                      </label>
                    ))
                  : null}
                {q.type === 'SHORT_TEXT' ? <Input aria-label="Yanıtınız" value={a.text ?? ''} onChange={(e) => set(q.id, { text: e.target.value })} /> : null}
                {q.type === 'LONG_TEXT' ? <Textarea aria-label="Yanıtınız" rows={5} value={a.text ?? ''} onChange={(e) => set(q.id, { text: e.target.value })} /> : null}
                {q.type === 'RATING' || q.type === 'LIKERT' ? (
                  <div role="radiogroup" aria-label={q.prompt} className="flex flex-wrap gap-2">
                    {Array.from({ length: q.scale?.max ?? 5 }, (_, k) => k + 1).map((n) => (
                      <button
                        key={n}
                        type="button"
                        role="radio"
                        aria-checked={a.numberValue === n}
                        onClick={() => set(q.id, { numberValue: n })}
                        className="min-w-11 rounded-md border border-line px-3 py-2 text-sm aria-checked:border-ink aria-checked:bg-ink aria-checked:text-paper"
                      >
                        {q.type === 'LIKERT' ? LIKERT_LABELS[n - 1] : n}
                      </button>
                    ))}
                  </div>
                ) : null}
                {invalid ? <p className="text-sm text-danger">Bu soru zorunlu.</p> : null}
                {locked && q.answer?.score !== undefined && q.answer?.score !== null && q.points > 0 ? <p className="text-sm text-muted">Bu sorudan: {q.answer.score} / {q.points}</p> : null}
              </fieldset>
            </li>
          );
        })}
      </ol>
      {!locked ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={submit} loading={submitting}>
            {survey ? 'Gönder' : 'Sınavı bitir ve gönder'}
          </Button>
          <span className="text-xs text-muted" aria-live="polite">
            {saving === 'saving' ? 'Kaydediliyor…' : saving === 'saved' ? 'Yanıtlar kaydedildi' : 'Yanıtlarınız otomatik kaydedilir'}
          </span>
        </div>
      ) : null}
    </div>
  );
}

/* ───────────── assignments inside a lesson ───────────── */

interface AssignmentView {
  id: string;
  title: string;
  instructions: unknown;
  dueAt: string | null;
  maxScore: number;
  passScore: number | null;
  submissionTypes: string[];
  attemptsLeft: number;
  canSubmit: boolean;
  submissions: { id: string; attemptNo: number; status: 'SUBMITTED' | 'RETURNED' | 'GRADED'; score: number | null; feedback: string | null; text: string | null; link: string | null; fileName: string | null; hasFile: boolean; submittedAt: string; isLate: boolean }[];
}
const SUB_STATUS = { SUBMITTED: 'Değerlendiriliyor', RETURNED: 'Düzeltme istendi', GRADED: 'Notlandı' } as const;
const dtf = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul' });

export function LessonAssignments({ lessonId }: { lessonId: string }) {
  const [items, setItems] = useState<AssignmentView[] | null>(null);
  const load = useCallback(() => {
    api<{ data: AssignmentView[] }>(`/learn/lessons/${lessonId}/assignments`)
      .then((r) => setItems(r.data))
      .catch(() => setItems([]));
  }, [lessonId]);
  useEffect(load, [load]);
  if (!items?.length) return null;
  return (
    <section aria-labelledby="hw-h" className="grid gap-4">
      <h2 id="hw-h" className="text-xl font-semibold">
        Ödev
      </h2>
      {items.map((a) => (
        <AssignmentCard key={a.id} a={a} onChanged={load} />
      ))}
    </section>
  );
}

function AssignmentCard({ a, onChanged }: { a: AssignmentView; onChanged: () => void }) {
  const [text, setText] = useState('');
  const [link, setLink] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    setError(null);
    const body = new FormData();
    if (text.trim()) body.append('text', text);
    if (link.trim()) body.append('link', link);
    if (file) body.append('file', file);
    const csrf = decodeURIComponent(document.cookie.split('; ').find((c) => c.startsWith(`${COOKIES.csrf}=`))?.slice(COOKIES.csrf.length + 1) ?? '');
    const send = () => fetch(`${API_PUBLIC_URL}/api/v1/learn/assignments/${a.id}/submissions`, { method: 'POST', credentials: 'include', headers: { [CSRF_HEADER]: csrf }, body });
    let res = await send();
    if (res.status === 401 && (await refreshSession())) res = await send();
    setBusy(false);
    if (!res.ok) return setError(((await res.json().catch(() => ({}))) as { title?: string }).title ?? 'Teslim edilemedi.');
    setText('');
    setLink('');
    setFile(null);
    onChanged();
  };
  const latest = a.submissions[0];
  return (
    <div className="grid gap-4 rounded-lg border border-line bg-surface p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-lg font-semibold">{a.title}</h3>
        <span className="text-sm text-muted">
          {a.dueAt ? `Son teslim: ${dtf.format(new Date(a.dueAt))} · ` : ''}
          {a.maxScore} puan{a.passScore !== null ? ` (geçme ${a.passScore})` : ''}
        </span>
      </div>
      {a.instructions ? <RichText doc={a.instructions} /> : null}
      {latest ? (
        <div className="grid gap-1 rounded-md bg-sunken p-3 text-sm">
          <p>
            <Badge tone={latest.status === 'GRADED' ? 'success' : latest.status === 'RETURNED' ? 'warning' : 'info'}>{SUB_STATUS[latest.status]}</Badge>
            <span className="ml-2 text-muted">
              {latest.attemptNo}. teslim · {dtf.format(new Date(latest.submittedAt))}
              {latest.isLate ? ' · geç' : ''}
            </span>
          </p>
          {latest.status === 'GRADED' && latest.score !== null ? <p className="font-medium">Puan: {latest.score} / {a.maxScore}</p> : null}
          {latest.feedback ? <p className="whitespace-pre-line">Geri bildirim: {latest.feedback}</p> : null}
          {latest.hasFile ? (
            <button type="button" className="justify-self-start text-sm underline" onClick={() => void downloadFromApi(`/learn/submissions/${latest.id}/file`, latest.fileName ?? 'dosya')}>
              {latest.fileName ?? 'Teslim ettiğim dosya'}
            </button>
          ) : null}
        </div>
      ) : null}
      {a.canSubmit ? (
        <div className="grid gap-3">
          {a.submissionTypes.includes('TEXT') ? (
            <Field id={`t-${a.id}`} label="Metin">
              <Textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} />
            </Field>
          ) : null}
          {a.submissionTypes.includes('LINK') ? (
            <Field id={`l-${a.id}`} label="Bağlantı">
              <Input type="url" placeholder="https://" value={link} onChange={(e) => setLink(e.target.value)} />
            </Field>
          ) : null}
          {a.submissionTypes.includes('FILE') ? (
            <Field id={`f-${a.id}`} label="Dosya" hint="PDF, görsel, ZIP, Word, Excel, PowerPoint, CSV · en fazla 50 MB">
              <input type="file" accept=".pdf,.png,.jpg,.jpeg,.zip,.docx,.xlsx,.pptx,.csv,.txt" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </Field>
          ) : null}
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <Button className="justify-self-start" onClick={submit} loading={busy} disabled={!text.trim() && !link.trim() && !file}>
            {latest ? 'Yeniden teslim et' : 'Teslim et'}
          </Button>
          <p className="text-xs text-muted">Kalan teslim hakkı: {a.attemptsLeft}</p>
        </div>
      ) : null}
    </div>
  );
}

/* ───────────── certificate status ───────────── */

export function CertificateCard({ programId }: { programId: string }) {
  const [data, setData] = useState<{ certificate: { id: string; serial: string; issuedAt: string } | null; check: { enabled: boolean; conditions: { key: string; label: string; met: boolean }[] } | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<{ data: typeof data }>(`/learn/programs/${programId}/certificate`)
      .then((r) => setData(r.data))
      .catch(() => setData(null));
  }, [programId]);
  if (!data || (!data.certificate && !data.check?.enabled)) return null;
  return (
    <section aria-labelledby="cert-h" className="grid gap-3 rounded-lg border border-line bg-surface p-5">
      <h2 id="cert-h" className="text-lg font-semibold">
        Sertifika
      </h2>
      {data.certificate ? (
        <>
          <p className="flex items-center gap-2">
            <CheckCircle2 className="size-5 text-success" aria-hidden /> Sertifikanız hazır · <span className="font-mono text-sm">{data.certificate.serial}</span>
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => downloadFromApi(`/learn/certificates/${data.certificate!.id}/pdf`, 'sertifika.pdf').catch((e: Error) => setError(e.message))}>
              PDF indir
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href={`/sertifika/${data.certificate.serial}`} target="_blank">
                Doğrulama sayfası
              </Link>
            </Button>
          </div>
          {error ? <Alert tone="danger">{error}</Alert> : null}
        </>
      ) : (
        <ul className="grid gap-1 text-sm">
          {data.check!.conditions.map((c) => (
            <li key={c.key} className="flex items-center gap-2">
              {c.met ? <CheckCircle2 className="size-4 text-success" aria-label="Tamam" /> : <span className="inline-block size-4 rounded-full border border-line-strong" aria-label="Bekliyor" />}
              {c.label}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
