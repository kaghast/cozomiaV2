import { Alert, Button } from '@cozomia/ui';
import { Lock } from 'lucide-react';
import { type Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { RichText } from '@/components/content/rich-text';
import { LessonAssignments } from '@/components/learn/assess-client';
import { CompleteButton, type LessonMaterialView, Materials } from '@/components/learn/learn-client';
import { serverApi } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Ders', robots: { index: false } };

interface LessonView {
  id: string;
  programId: string;
  moduleTitle?: string;
  title: string;
  type: string;
  durationMinutes?: number | null;
  body: unknown;
  locked: boolean;
  reason: string | null;
  completed: boolean;
  canTrack?: boolean;
  nav: { prev: { id: string; title: string } | null; next: { id: string; title: string } | null };
  materials: LessonMaterialView[];
  session: { id: string; startsAt: string; joinUrl: string | null; hasJoinUrl: boolean; status: string; recordingUrl: string | null } | null;
}

const dtf = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Europe/Istanbul' });

export default async function LessonPage({ params }: { params: Promise<{ programId: string; lessonId: string }> }) {
  const { programId, lessonId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(lessonId)) notFound();
  const res = await serverApi<{ data: LessonView }>(`/learn/lessons/${lessonId}`).catch(() => null);
  if (!res || res.data.programId !== programId) return <Alert tone="danger">Bu derse erişiminiz yok.</Alert>;
  const l = res.data;
  const href = (id: string) => `/hesabim/egitimlerim/${programId}/${id}`;
  const quizzes = !l.locked && l.canTrack ? ((await serverApi<{ data: { id: string; title: string; lesson: { id: string } | null; canStart: boolean; bestScorePct: number | null; inProgress: boolean }[] }>(`/learn/programs/${programId}/assessments`).catch(() => null))?.data ?? []).filter((a) => a.lesson?.id === l.id) : [];
  return (
    <article className="grid gap-8">
      <nav aria-label="Konum" className="text-sm text-muted">
        <Link href="/hesabim/egitimlerim">Eğitimlerim</Link> / <Link href={`/hesabim/egitimlerim/${programId}`}>Program</Link>
        {l.moduleTitle ? ` / ${l.moduleTitle}` : ''}
      </nav>
      <header>
        <h1 className="font-display text-4xl font-medium">{l.title}</h1>
        {l.durationMinutes ? <p className="mt-2 text-sm text-muted">{l.durationMinutes} dakika</p> : null}
      </header>
      {l.locked ? (
        <Alert tone="info">
          <Lock className="mr-1 inline size-4" aria-hidden /> {l.reason}
        </Alert>
      ) : (
        <>
          {l.session ? (
            <div className="rounded-lg border border-line bg-surface p-4">
              <p className="font-medium">Canlı ders: {dtf.format(new Date(l.session.startsAt))}</p>
              {l.session.joinUrl ? (
                <Button asChild size="sm" className="mt-3">
                  <a href={l.session.joinUrl} target="_blank" rel="noopener noreferrer">
                    Derse katıl
                  </a>
                </Button>
              ) : l.session.recordingUrl ? (
                <a href={l.session.recordingUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm underline">
                  Kaydı izle
                </a>
              ) : l.session.hasJoinUrl ? (
                <p className="mt-1 text-sm text-muted">Katılım bağlantısı dersten 30 dakika önce burada görünür.</p>
              ) : null}
            </div>
          ) : null}
          <Materials materials={l.materials.filter((m) => m.kind === 'VIDEO')} />
          {l.body ? <RichText doc={l.body} /> : null}
          <Materials materials={l.materials.filter((m) => m.kind !== 'VIDEO')} />
          {quizzes.map((q) => (
            <div key={q.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface p-4">
              <span>
                <span className="block font-medium">{q.title}</span>
                {q.bestScorePct !== null ? <span className="text-sm text-muted">En iyi sonuç: %{q.bestScorePct}</span> : <span className="text-sm text-muted">Bu dersi tamamlamak için testi geçin.</span>}
              </span>
              {q.canStart ? (
                <Button asChild size="sm">
                  <Link href={`/hesabim/egitimlerim/${programId}/degerlendirme/${q.id}`}>{q.inProgress ? 'Teste devam et' : 'Teste başla'}</Link>
                </Button>
              ) : null}
            </div>
          ))}
          {l.canTrack ? <LessonAssignments lessonId={l.id} /> : null}
          {l.canTrack ? <CompleteButton lessonId={l.id} completed={l.completed} nextHref={l.nav.next ? href(l.nav.next.id) : null} /> : null}
        </>
      )}
      <nav aria-label="Dersler arası" className="flex justify-between gap-4 border-t border-line pt-6 text-sm">
        {l.nav.prev ? <Link href={href(l.nav.prev.id)}>← {l.nav.prev.title}</Link> : <span />}
        {l.nav.next ? <Link href={href(l.nav.next.id)}>{l.nav.next.title} →</Link> : <span />}
      </nav>
    </article>
  );
}
