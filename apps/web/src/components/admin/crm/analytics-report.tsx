'use client';

import { Alert, Card, CardBody, CardHeader, CardTitle, Select, Spinner, Table, Td, Th } from '@cozomia/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';

interface Traffic {
  totals: { visitors: number; sessions: number; pageViews: number; bounceRate: number; avgTimeOnPageMs: number | null };
  daily: { day: string; visitors: number; sessions: number; pageViews: number }[];
  pages: { path: string; views: number; visitors: number; avgTimeMs: number | null }[];
  sources: { source: string; sessions: number }[];
  devices: { device: string; sessions: number }[];
  browsers: { browser: string; sessions: number }[];
  ctas: { label: string; path: string; clicks: number }[];
}

const RANGES = [
  { days: 7, label: 'Son 7 gün' },
  { days: 30, label: 'Son 30 gün' },
  { days: 90, label: 'Son 90 gün' },
];
const METRICS = [
  { key: 'visitors', label: 'Ziyaretçi' },
  { key: 'sessions', label: 'Oturum' },
  { key: 'pageViews', label: 'Sayfa görüntüleme' },
] as const;
type MetricKey = (typeof METRICS)[number]['key'];

const DEVICE_LABEL: Record<string, string> = { DESKTOP: 'Masaüstü', MOBILE: 'Mobil', TABLET: 'Tablet', UNKNOWN: 'Bilinmiyor', BOT: 'Bot' };
const nf = new Intl.NumberFormat('tr-TR');
const pct = new Intl.NumberFormat('tr-TR', { style: 'percent', maximumFractionDigits: 0 });
const dur = (ms: number | null) => (ms == null ? '—' : ms < 60_000 ? `${Math.round(ms / 1000)} sn` : `${Math.floor(ms / 60_000)} dk ${Math.round((ms % 60_000) / 1000)} sn`);

/** Istanbul-local day keys between from and to (inclusive), so empty days still get a bar. */
export function dayKeys(days: number): string[] {
  const out: string[] = [];
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' });
  for (let i = days - 1; i >= 0; i--) out.push(fmt.format(new Date(Date.now() - i * 86400_000)));
  return out;
}

export function AnalyticsReport() {
  const [days, setDays] = useState(30);
  const [metric, setMetric] = useState<MetricKey>('visitors');
  const range = useMemo(() => {
    const to = new Date();
    const from = new Date(to.getTime() - days * 86400_000);
    from.setHours(0, 0, 0, 0);
    return { from: from.toISOString(), to: to.toISOString() };
  }, [days]);
  const q = useQuery({
    queryKey: ['analytics', 'traffic', days],
    queryFn: () => api<{ data: Traffic }>(`/analytics/traffic?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`).then((r) => r.data),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Tarih aralığı">
        {RANGES.map((r) => (
          <button key={r.days} type="button" aria-pressed={days === r.days} onClick={() => setDays(r.days)} className="rounded-full border border-line px-3 py-1 text-sm aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper">
            {r.label}
          </button>
        ))}
        <p className="ml-auto text-xs text-muted">Yalnızca analitik çerezlerine izin veren ziyaretçiler sayılır.</p>
      </div>
      {q.error ? <Alert tone="danger">{errorMessage(q.error)}</Alert> : null}
      {q.isPending ? <Spinner className="size-6" /> : null}
      {q.data ? (
        <>
          <dl className="grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2 lg:grid-cols-5">
            {[
              ['Ziyaretçi', nf.format(q.data.totals.visitors)],
              ['Oturum', nf.format(q.data.totals.sessions)],
              ['Sayfa görüntüleme', nf.format(q.data.totals.pageViews)],
              ['Tek sayfalık oturum', pct.format(q.data.totals.bounceRate)],
              ['Sayfada ort. süre', dur(q.data.totals.avgTimeOnPageMs)],
            ].map(([label, value]) => (
              <div key={label} className="bg-surface p-5">
                <dt className="text-sm text-muted">{label}</dt>
                <dd className="font-display mt-1 text-3xl tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>

          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <CardTitle>Günlük {METRICS.find((m) => m.key === metric)!.label.toLocaleLowerCase('tr')}</CardTitle>
              <div role="group" aria-label="Ölçü" className="flex gap-1">
                {METRICS.map((m) => (
                  <button key={m.key} type="button" aria-pressed={metric === m.key} onClick={() => setMetric(m.key)} className="rounded-md px-2.5 py-1 text-xs text-muted aria-pressed:bg-sunken aria-pressed:font-medium aria-pressed:text-ink">
                    {m.label}
                  </button>
                ))}
              </div>
            </CardHeader>
            <CardBody>
              <DailyBars data={q.data.daily} days={dayKeys(days)} metric={metric} label={METRICS.find((m) => m.key === metric)!.label} />
            </CardBody>
          </Card>

          <Funnel range={range} days={days} sources={q.data.sources.map((x) => x.source)} />

          <div className="grid gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>En çok görüntülenen sayfalar</CardTitle>
              </CardHeader>
              <Table>
                <thead>
                  <tr>
                    <Th>Sayfa</Th>
                    <Th className="text-right">Görüntüleme</Th>
                    <Th className="text-right">Ziyaretçi</Th>
                    <Th className="text-right">Ort. süre</Th>
                  </tr>
                </thead>
                <tbody>
                  {q.data.pages.map((p) => (
                    <tr key={p.path}>
                      <Td className="max-w-64 truncate font-mono text-xs">{p.path}</Td>
                      <Td className="text-right tabular-nums">{nf.format(p.views)}</Td>
                      <Td className="text-right tabular-nums">{nf.format(p.visitors)}</Td>
                      <Td className="text-right tabular-nums text-muted">{dur(p.avgTimeMs)}</Td>
                    </tr>
                  ))}
                  {!q.data.pages.length ? (
                    <tr>
                      <Td colSpan={4} className="text-muted">
                        Bu aralıkta veri yok.
                      </Td>
                    </tr>
                  ) : null}
                </tbody>
              </Table>
            </Card>
            <div className="grid content-start gap-6">
              <RankCard title="Trafik kaynakları" rows={q.data.sources.map((s) => ({ label: s.source, value: s.sessions }))} unit="oturum" />
              <RankCard title="Cihazlar" rows={q.data.devices.map((d) => ({ label: DEVICE_LABEL[d.device] ?? d.device, value: d.sessions }))} unit="oturum" />
              <RankCard title="Tarayıcılar" rows={q.data.browsers.map((b) => ({ label: b.browser, value: b.sessions }))} unit="oturum" />
              <RankCard title="Buton tıklamaları" rows={q.data.ctas.map((c) => ({ label: `${c.label} · ${c.path}`, value: c.clicks }))} unit="tıklama" />
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

interface FunnelData {
  steps: { key: string; label: string; count: number }[];
  bySource: { source: string; sessions: number; forms: number; signups: number }[];
}

/**
 * Conversion funnel: share of sessions that reached each step. One hue, magnitude as bar
 * length from a common baseline, the number always printed; filters narrow the sessions.
 */
function Funnel({ range, days, sources }: { range: { from: string; to: string }; days: number; sources: string[] }) {
  const [source, setSource] = useState('');
  const [device, setDevice] = useState('');
  const q = useQuery({
    queryKey: ['analytics', 'funnel', days, source, device],
    queryFn: () => {
      const p = new URLSearchParams({ from: range.from, to: range.to });
      if (source) p.set('source', source);
      if (device) p.set('device', device);
      return api<{ data: FunnelData }>(`/analytics/funnel?${p}`).then((r) => r.data);
    },
    placeholderData: keepPreviousData,
  });
  const top = q.data?.steps[0]?.count ?? 0;
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <CardTitle>Dönüşüm hunisi</CardTitle>
        <div className="flex flex-wrap gap-2">
          <Select aria-label="Kaynak" value={source} onChange={(e) => setSource(e.target.value)} className="w-44">
            <option value="">Tüm kaynaklar</option>
            {[...new Set([...(source ? [source] : []), ...sources])].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
          <Select aria-label="Cihaz" value={device} onChange={(e) => setDevice(e.target.value)} className="w-36">
            <option value="">Tüm cihazlar</option>
            {['DESKTOP', 'MOBILE', 'TABLET'].map((d) => (
              <option key={d} value={d}>
                {DEVICE_LABEL[d]}
              </option>
            ))}
          </Select>
        </div>
      </CardHeader>
      <CardBody className="grid gap-6">
        {q.error ? <Alert tone="danger">{errorMessage(q.error)}</Alert> : null}
        {q.data ? (
          <>
            <ol className="grid gap-3">
              {q.data.steps.map((st, i) => {
                const prev = i ? q.data.steps[i - 1]!.count : null;
                return (
                  <li key={st.key} className="grid grid-cols-[minmax(10rem,14rem)_1fr_auto] items-center gap-3 text-sm max-sm:grid-cols-[1fr_auto]">
                    <span>{st.label}</span>
                    <span aria-hidden="true" className="h-3 rounded-full bg-sunken max-sm:order-last max-sm:col-span-2">
                      <span className="block h-full rounded-full bg-accent" style={{ width: `${top ? (st.count / top) * 100 : 0}%` }} />
                    </span>
                    <span className="text-right tabular-nums">
                      {nf.format(st.count)}
                      {i ? <span className="ml-2 text-xs text-muted">{top ? pct.format(st.count / top) : '—'}{prev ? ` · adım ${pct.format(st.count / prev)}` : ''}</span> : null}
                    </span>
                  </li>
                );
              })}
            </ol>
            <p className="text-xs text-muted">Adımlar sırasız sayılır: oturumun o adıma ulaşıp ulaşmadığı. Yüzde, oturumlara oranıdır; “adım” bir önceki adıma oranıdır.</p>
            {q.data.bySource.length ? (
              <Table>
                <thead>
                  <tr>
                    <Th>Kaynak</Th>
                    <Th className="text-right">Oturum</Th>
                    <Th className="text-right">Form</Th>
                    <Th className="text-right">Kayıt</Th>
                    <Th className="text-right">Form oranı</Th>
                  </tr>
                </thead>
                <tbody>
                  {q.data.bySource.map((r) => (
                    <tr key={r.source}>
                      <Td>{r.source}</Td>
                      <Td className="text-right tabular-nums">{nf.format(r.sessions)}</Td>
                      <Td className="text-right tabular-nums">{nf.format(r.forms)}</Td>
                      <Td className="text-right tabular-nums">{nf.format(r.signups)}</Td>
                      <Td className="text-right tabular-nums text-muted">{r.sessions ? pct.format(r.forms / r.sessions) : '—'}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : null}
          </>
        ) : (
          <Spinner className="size-5" />
        )}
      </CardBody>
    </Card>
  );
}

/**
 * Single-series daily bars (one measure at a time — never two axes). Thin bars with rounded
 * data ends anchored to the baseline, recessive grid, hover tooltip, and a visually hidden
 * table for screen readers.
 */
export function DailyBars<D extends { day: string }>({ data, days, metric, label }: { data: D[]; days: string[]; metric: keyof D & string; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const byDay = new Map(data.map((d) => [d.day, Number(d[metric])]));
  const values = days.map((d) => byDay.get(d) ?? 0);
  const max = Math.max(1, ...values);
  const nice = niceMax(max);
  const W = 720;
  const H = 220;
  const pad = { top: 12, right: 8, bottom: 26, left: 36 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const step = plotW / days.length;
  const barW = Math.max(2, Math.min(18, step - 2));
  const ticks = [0, nice / 2, nice];
  const dayFmt = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const labelEvery = Math.ceil(days.length / 8);

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Günlük ${label}, ${days.length} gün`} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => {
          const y = pad.top + plotH - (t / nice) * plotH;
          return (
            <g key={t}>
              <line x1={pad.left} x2={W - pad.right} y1={y} y2={y} stroke="var(--cz-line)" strokeWidth={1} />
              <text x={pad.left - 6} y={y + 3} textAnchor="end" fontSize={10} fill="var(--cz-ink-subtle)">
                {nf.format(t)}
              </text>
            </g>
          );
        })}
        {values.map((v, i) => {
          const h = (v / nice) * plotH;
          const x = pad.left + i * step + (step - barW) / 2;
          const y = pad.top + plotH - h;
          const r = Math.min(4, barW / 2, h);
          return (
            <g key={days[i]}>
              {/* hit target wider/taller than the mark */}
              <rect x={pad.left + i * step} y={pad.top} width={step} height={plotH} fill="transparent" onMouseEnter={() => setHover(i)} />
              {h > 0 ? (
                <path
                  d={`M${x},${pad.top + plotH} V${y + r} Q${x},${y} ${x + r},${y} H${x + barW - r} Q${x + barW},${y} ${x + barW},${y + r} V${pad.top + plotH} Z`}
                  fill="var(--cz-accent)"
                  opacity={hover === null || hover === i ? 1 : 0.45}
                  pointerEvents="none"
                />
              ) : null}
              {i % labelEvery === 0 ? (
                <text x={pad.left + i * step + step / 2} y={H - 8} textAnchor="middle" fontSize={10} fill="var(--cz-ink-subtle)">
                  {dayFmt.format(new Date(`${days[i]}T00:00:00Z`))}
                </text>
              ) : null}
            </g>
          );
        })}
        <line x1={pad.left} x2={W - pad.right} y1={pad.top + plotH} y2={pad.top + plotH} stroke="var(--cz-line-strong)" strokeWidth={1} />
      </svg>
      {hover !== null ? (
        <div
          role="status"
          className="pointer-events-none absolute top-0 rounded-md border border-line bg-surface px-3 py-2 text-xs shadow-md"
          style={{ left: `${((pad.left + hover * step + step / 2) / W) * 100}%`, transform: 'translateX(-50%)' }}
        >
          <p className="text-muted">{dayFmt.format(new Date(`${days[hover]}T00:00:00Z`))}</p>
          <p className="font-medium tabular-nums">
            {nf.format(values[hover]!)} {label.toLocaleLowerCase('tr')}
          </p>
        </div>
      ) : null}
      <table className="sr-only">
        <caption>Günlük {label}</caption>
        <thead>
          <tr>
            <th>Gün</th>
            <th>{label}</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d, i) => (
            <tr key={d}>
              <td>{d}</td>
              <td>{values[i]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function niceMax(v: number) {
  const mag = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * mag >= v) return m * mag;
  return 10 * mag;
}

/** Ranked list with inline magnitude bars (single hue; the number is always printed). */
export function RankCard({ title, rows, unit }: { title: string; rows: { label: string; value: number }[]; unit: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardBody>
        {rows.length ? (
          <ul className="grid gap-2.5 text-sm">
            {rows.map((r) => (
              <li key={r.label} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1">
                <span className="truncate">{r.label}</span>
                <span className="tabular-nums text-muted">
                  {nf.format(r.value)} <span className="sr-only">{unit}</span>
                </span>
                <span aria-hidden="true" className="col-span-2 h-1.5 rounded-full bg-sunken">
                  <span className="block h-full rounded-full bg-accent" style={{ width: `${(r.value / max) * 100}%` }} />
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">Veri yok.</p>
        )}
      </CardBody>
    </Card>
  );
}
