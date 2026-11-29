import { Alert, Badge } from '@cozomia/ui';
import { CheckCircle2, Circle, Lock } from 'lucide-react';
import { type Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CertificateCard } from '@/components/learn/assess-client';
import { serverApi } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Program', robots: { index: false } };

const PURPOSE: Record<string, string> = { PRE_TEST: 'Ön test', LESSON_QUIZ: 'Ders testi', POST_TEST: 'Son test', SATISFACTION: 'Memnuniyet anketi' };

interface AssessmentItem {
  id: string;
  title: string;
  purpose: string;
  lesson: { title: string } | null;
  closesAt: string | null;
  isRequired: boolean;
  timeLimitMinutes: number | null;
  maxAttempts: number;
  attemptsUsed: number;
  open: boolean;
  canStart: boolean;
  inProgress: boolean;
  lastStatus: string | null;
  bestScorePct: number | null;
  passed: boolean | null;
}

const TYPE: Record<string, string> = { VIDEO: 'Video', READING: 'Okuma', LIVE: 'Canlı ders', ASSIGNMENT: 'Ödev', QUIZ: 'Test', EXTERNAL: 'Dış kaynak' };

interface ProgramView {
  program: { id: string; title: string; summary: string | null };
  enrollment: { progressPct: number; status: string } | null;
  preview: boolean;
  modules: { id: string; title: string; summary: string | null; lessons: { id: string; title: string; type: string; durationMinutes: number | null; isRequired: boolean; draft?: boolean; completed: boolean; locked: boolean; reason: string | null }[] }[];
}

export default async function ProgramPage({ params }: { params: Promise<{ programId: string }> }) {
  const { programId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(programId)) notFound();
  const v = await serverApi<{ data: ProgramView }>(`/learn/programs/${programId}`).catch(() => null);
  if (!v) return <Alert tone="danger">Bu programa erişiminiz yok.</Alert>;
  const p = v.data;
  const assessments = p.enrollment ? ((await serverApi<{ data: AssessmentItem[] }>(`/learn/programs/${programId}/assessments`).catch(() => null))?.data ?? []) : [];
  return (
    <div className="grid gap-8">
      <nav aria-label="Konum" className="text-sm text-muted">
        <Link href="/hesabim/egitimlerim">Eğitimlerim</Link>
      </nav>
      <div className="grid gap-3">
        <h1 className="font-display text-2xl sm:text-3xl">{p.program.title}</h1>
        {p.enrollment ? (
          <div className="grid max-w-md gap-1">
            <div className="flex justify-between text-sm text-muted">
              <span>İlerleme</span>
              <span className="tabular-nums">%{p.enrollment.progressPct}</span>
            </div>
            <progress className="h-2 w-full accent-[var(--cz-accent)]" value={p.enrollment.progressPct} max={100} aria-label="Program ilerlemesi" />
          </div>
        ) : (
          <Alert tone="info">Ekip görünümü: öğrenci ilerlemesi tutulmaz.</Alert>
        )}
      </div>
      {p.enrollment ? <CertificateCard programId={programId} /> : null}
      {assessments.length ? (
        <section aria-labelledby="as-h" className="grid gap-3">
          <h2 id="as-h" className="text-xl font-semibold">
            Değerlendirmeler
          </h2>
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
            {assessments.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{a.title}</span>
                  <span className="text-xs text-muted">
                    {PURPOSE[a.purpose] ?? a.purpose}
                    {a.lesson ? ` · ${a.lesson.title}` : ''}
                    {a.timeLimitMinutes ? ` · ${a.timeLimitMinutes} dk` : ''}
                    {a.maxAttempts > 1 ? ` · ${a.attemptsUsed}/${a.maxAttempts} deneme` : ''}
                    {a.closesAt ? ` · kapanış ${new Date(a.closesAt).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}
                  </span>
                </span>
                {a.bestScorePct !== null ? <Badge tone={a.passed === false ? 'danger' : 'success'}>%{a.bestScorePct}</Badge> : a.lastStatus === 'SUBMITTED' ? <Badge tone="info">Değerlendiriliyor</Badge> : a.lastStatus ? <Badge tone="success">Tamamlandı</Badge> : a.isRequired ? <Badge>Zorunlu</Badge> : null}
                {a.canStart ? (
                  <Link href={`/hesabim/egitimlerim/${programId}/degerlendirme/${a.id}`} className="text-sm font-medium underline">
                    {a.inProgress ? 'Devam et' : a.attemptsUsed ? 'Tekrar dene' : 'Başla'}
                  </Link>
                ) : !a.open ? (
                  <span className="text-xs text-muted">Kapalı</span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <ol className="grid gap-6">
        {p.modules.map((m, i) => (
          <li key={m.id} className="rounded-lg border border-line bg-surface">
            <div className="border-b border-line px-5 py-4">
              <p className="text-xs uppercase tracking-[0.14em] text-muted">Modül {i + 1}</p>
              <h2 className="text-lg font-semibold">{m.title}</h2>
              {m.summary ? <p className="mt-1 text-sm text-muted">{m.summary}</p> : null}
            </div>
            <ol className="divide-y divide-line">
              {m.lessons.map((l) => (
                <li key={l.id}>
                  {l.locked ? (
                    <div className="flex items-center gap-3 px-5 py-3 text-muted">
                      <Lock className="size-4 shrink-0" aria-label="Kilitli" />
                      <span className="min-w-0 flex-1">
                        <span className="block">{l.title}</span>
                        <span className="text-xs">{l.reason}</span>
                      </span>
                    </div>
                  ) : (
                    <Link href={`/hesabim/egitimlerim/${programId}/${l.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-sunken">
                      {l.completed ? <CheckCircle2 className="size-4 shrink-0 text-success" aria-label="Tamamlandı" /> : <Circle className="size-4 shrink-0 text-subtle" aria-label="Tamamlanmadı" />}
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{l.title}</span>
                        <span className="text-xs text-muted">
                          {TYPE[l.type] ?? l.type}
                          {l.durationMinutes ? ` · ${l.durationMinutes} dk` : ''}
                        </span>
                      </span>
                      {l.draft ? <Badge tone="warning">Taslak (yalnızca ekip görür)</Badge> : null}
                      {!l.isRequired ? <Badge>İsteğe bağlı</Badge> : null}
                    </Link>
                  )}
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ol>
    </div>
  );
}
