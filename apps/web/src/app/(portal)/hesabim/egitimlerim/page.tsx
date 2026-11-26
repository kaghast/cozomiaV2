import { Badge, Button, Card, CardBody, EmptyState } from '@cozomia/ui';
import { type Metadata } from 'next';
import Link from 'next/link';
import { CertificatePdfButton, IcsButton } from '@/components/learn/learn-client';
import { serverApi } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Eğitimlerim', robots: { index: false } };

const dtf = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Europe/Istanbul' });
const when = (iso: string) => dtf.format(new Date(iso));

interface SessionView {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  status: 'SCHEDULED' | 'COMPLETED' | 'CANCELLED';
  location: string | null;
  joinUrl: string | null;
  hasJoinUrl: boolean;
  recordingUrl: string | null;
  previousStartsAt: string | null;
  cancelReason: string | null;
  program?: string;
  programId?: string;
  cohort?: string;
}

interface Dashboard {
  programs: { enrollmentId: string; status: string; progressPct: number; completedAt: string | null; accessExpiresAt: string | null; program: { id: string; title: string; slug: string }; cohort: { name: string; startsAt: string | null } | null }[];
  sessions: SessionView[];
  announcements: { id: string; title: string; body: string; publishedAt: string; program: string }[];
}

export default async function LearnDashboard() {
  const d = (await serverApi<{ data: Dashboard }>('/learn/dashboard'))?.data;
  if (!d) return null;
  const certs = (await serverApi<{ data: { id: string; serial: string; programTitle: string; issuedAt: string }[] }>('/learn/certificates').catch(() => null))?.data ?? [];
  return (
    <div className="grid gap-10">
      <h1 className="font-display text-4xl font-medium">Eğitimlerim</h1>
      {d.programs.length ? (
        <ul className="grid gap-4 md:grid-cols-2">
          {d.programs.map((p) => (
            <li key={p.enrollmentId}>
              <Card className="h-full">
                <CardBody className="grid h-full gap-3">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="text-lg font-semibold">
                      <Link href={`/hesabim/egitimlerim/${p.program.id}`}>{p.program.title}</Link>
                    </h2>
                    {p.status === 'COMPLETED' ? <Badge tone="success">Tamamlandı</Badge> : null}
                  </div>
                  {p.cohort ? <p className="text-sm text-muted">{p.cohort.name}</p> : null}
                  <div className="mt-auto grid gap-1">
                    <div className="flex justify-between text-xs text-muted">
                      <span>İlerleme</span>
                      <span className="tabular-nums">%{p.progressPct}</span>
                    </div>
                    <progress className="h-2 w-full accent-[var(--cz-accent)]" value={p.progressPct} max={100} aria-label={`${p.program.title} ilerleme`} />
                  </div>
                  <Button asChild size="sm" className="justify-self-start">
                    <Link href={`/hesabim/egitimlerim/${p.program.id}`}>{p.progressPct ? 'Devam et' : 'Başla'}</Link>
                  </Button>
                </CardBody>
              </Card>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="Henüz kayıtlı olduğunuz bir eğitim yok">
          <Link href="/egitimler">Eğitimlere göz atın</Link>
        </EmptyState>
      )}

      <section aria-labelledby="up-h" className="grid gap-2">
        <div className="flex items-center justify-between">
          <h2 id="up-h" className="text-xl font-semibold">
            Yaklaşan canlı dersler
          </h2>
          <Link href="/hesabim/takvim" className="text-sm">
            Takvim
          </Link>
        </div>
        {d.sessions.length ? <ul className="divide-y divide-line border-y border-line">{d.sessions.map((s) => <SessionItem key={s.id} s={s} />)}</ul> : <p className="text-sm text-muted">Planlanmış canlı ders yok.</p>}
      </section>

      {certs.length ? (
        <section aria-labelledby="cert-h" className="grid gap-2">
          <h2 id="cert-h" className="text-xl font-semibold">
            Sertifikalarım
          </h2>
          <ul className="divide-y divide-line border-y border-line">
            {certs.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{c.programTitle}</span>
                  <span className="font-mono text-xs text-muted">{c.serial}</span>
                </span>
                <CertificatePdfButton id={c.id} />
                <Link href={`/sertifika/${c.serial}`} className="text-sm">
                  Doğrula
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {d.announcements.length ? (
        <section aria-labelledby="an-h" className="grid gap-3">
          <h2 id="an-h" className="text-xl font-semibold">
            Duyurular
          </h2>
          <ul className="grid gap-3">
            {d.announcements.map((a) => (
              <li key={a.id} className="rounded-lg border border-line bg-surface p-4">
                <p className="font-medium">{a.title}</p>
                <p className="text-xs text-muted">
                  {a.program} · {new Date(a.publishedAt).toLocaleDateString('tr-TR')}
                </p>
                <p className="mt-2 whitespace-pre-line text-sm">{a.body}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function SessionItem({ s }: { s: SessionView }) {
  const past = new Date(s.endsAt) < new Date();
  return (
    <li className="flex flex-wrap items-start gap-4 py-4">
      <div className="min-w-0 flex-1">
        <p className="font-medium">
          {s.title}
          {s.status === 'CANCELLED' ? <Badge tone="danger" className="ml-2">İptal</Badge> : null}
        </p>
        <p className="text-sm text-muted">
          <time dateTime={s.startsAt}>{when(s.startsAt)}</time>
          {s.program ? ` · ${s.program}` : ''}
          {s.location ? ` · ${s.location}` : ''}
        </p>
        {s.previousStartsAt && s.status !== 'CANCELLED' ? <p className="text-xs text-warning">Saat değişti (önceki: {when(s.previousStartsAt)})</p> : null}
        {s.cancelReason ? <p className="text-xs text-muted">Neden: {s.cancelReason}</p> : null}
      </div>
      {s.joinUrl ? (
        <Button asChild size="sm">
          <a href={s.joinUrl} target="_blank" rel="noopener noreferrer">
            Derse katıl
          </a>
        </Button>
      ) : s.status === 'SCHEDULED' && !past && s.hasJoinUrl ? (
        <span className="text-xs text-muted">Bağlantı dersten 30 dk önce açılır</span>
      ) : s.recordingUrl ? (
        <a href={s.recordingUrl} target="_blank" rel="noopener noreferrer" className="text-sm underline">
          Kaydı izle
        </a>
      ) : null}
      {s.status !== 'CANCELLED' && !past ? <IcsButton path={`/learn/sessions/${s.id}/ics`} label="Takvime ekle" /> : null}
    </li>
  );
}
