import { Badge, Button } from '@cozomia/ui';
import { type Metadata } from 'next';
import { IcsButton } from '@/components/learn/learn-client';
import { serverApi } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Takvim', robots: { index: false } };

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

export default async function CalendarPage() {
  const sessions = (await serverApi<{ data: SessionView[] }>('/learn/calendar'))?.data ?? [];
  const now = new Date();
  const upcoming = sessions.filter((s) => new Date(s.endsAt) >= now);
  const past = sessions.filter((s) => new Date(s.endsAt) < now).reverse();
  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-display text-2xl sm:text-3xl">Takvim</h1>
        {sessions.length ? <IcsButton path="/learn/calendar.ics" label="Tümünü takvimime aktar (.ics)" /> : null}
      </div>
      <section aria-labelledby="cal-up" className="grid gap-2">
        <h2 id="cal-up" className="text-xl font-semibold">
          Yaklaşan
        </h2>
        {upcoming.length ? <ul className="divide-y divide-line border-y border-line">{upcoming.map((s) => <SessionItem key={s.id} s={s} />)}</ul> : <p className="text-sm text-muted">Yaklaşan canlı ders yok.</p>}
      </section>
      {past.length ? (
        <section aria-labelledby="cal-past" className="grid gap-2">
          <h2 id="cal-past" className="text-xl font-semibold">
            Son 7 gün
          </h2>
          <ul className="divide-y divide-line border-y border-line">{past.map((s) => <SessionItem key={s.id} s={s} />)}</ul>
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
