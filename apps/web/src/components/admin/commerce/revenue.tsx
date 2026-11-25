'use client';

import { Alert, Card, CardBody, CardHeader, CardTitle, Spinner, Table, Td, Th } from '@cozomia/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { formatTl } from '@/lib/commerce-types';

interface Revenue {
  totals: { orders: number; grossMinor: number; discountMinor: number; taxMinor: number; refundedMinor: number; netMinor: number; averageOrderMinor: number; refunds: number };
  checkout: { placed: number; paid: number; abandoned: number };
  daily: { day: string; grossMinor: number; orders: number; refundedMinor: number }[];
  products: { productId: string; name: string; quantity: number; grossMinor: number; refundedMinor: number }[];
}

const RANGES = [
  { days: 7, label: 'Son 7 gün' },
  { days: 30, label: 'Son 30 gün' },
  { days: 90, label: 'Son 90 gün' },
  { days: 365, label: 'Son 12 ay' },
];
const pct = new Intl.NumberFormat('tr-TR', { style: 'percent', maximumFractionDigits: 0 });
const nf = new Intl.NumberFormat('tr-TR');

function dayKeys(days: number): string[] {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' });
  return Array.from({ length: days }, (_, i) => fmt.format(new Date(Date.now() - (days - 1 - i) * 86400_000)));
}

export function RevenueReport() {
  const [days, setDays] = useState(30);
  const range = useMemo(() => {
    const to = new Date();
    const from = new Date(to.getTime() - days * 86400_000);
    from.setHours(0, 0, 0, 0);
    return { from: from.toISOString(), to: to.toISOString() };
  }, [days]);
  const q = useQuery({
    queryKey: ['revenue', days],
    queryFn: () => api<{ data: Revenue }>(`/admin/reports/revenue?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`).then((r) => r.data),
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
        <p className="ml-auto text-xs text-muted">Tutarlar KDV dahil. Brüt: ödeme tarihine; iadeler: iade tarihine göre.</p>
      </div>
      {q.error ? <Alert tone="danger">{errorMessage(q.error)}</Alert> : null}
      {q.isPending ? <Spinner className="size-6" /> : null}
      {q.data ? (
        <>
          <dl className="grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2 lg:grid-cols-5">
            {[
              ['Brüt satış', formatTl(q.data.totals.grossMinor)],
              ['İadeler', formatTl(q.data.totals.refundedMinor)],
              ['Net', formatTl(q.data.totals.netMinor)],
              ['Ödenen sipariş', nf.format(q.data.totals.orders)],
              ['Ortalama sipariş', formatTl(q.data.totals.averageOrderMinor)],
            ].map(([k, v]) => (
              <div key={k} className="bg-surface p-5">
                <dt className="text-sm text-muted">{k}</dt>
                <dd className="mt-1 font-display text-2xl tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>

          <Card>
            <CardHeader>
              <CardTitle>Günlük brüt satış</CardTitle>
            </CardHeader>
            <CardBody>
              <Bars data={q.data.daily} days={dayKeys(Math.min(days, 90))} />
            </CardBody>
          </Card>

          <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
            <Card>
              <CardHeader>
                <CardTitle>Ürünler</CardTitle>
              </CardHeader>
              <Table>
                <thead>
                  <tr>
                    <Th>Ürün</Th>
                    <Th className="text-right">Adet</Th>
                    <Th className="text-right">Brüt</Th>
                    <Th className="text-right">İade</Th>
                  </tr>
                </thead>
                <tbody>
                  {q.data.products.map((p) => (
                    <tr key={p.productId}>
                      <Td>{p.name}</Td>
                      <Td className="text-right tabular-nums">{nf.format(p.quantity)}</Td>
                      <Td className="text-right tabular-nums">{formatTl(p.grossMinor)}</Td>
                      <Td className="text-right tabular-nums text-muted">{p.refundedMinor ? formatTl(p.refundedMinor) : '—'}</Td>
                    </tr>
                  ))}
                  {!q.data.products.length ? (
                    <tr>
                      <Td colSpan={4} className="text-muted">
                        Bu aralıkta satış yok.
                      </Td>
                    </tr>
                  ) : null}
                </tbody>
              </Table>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Ödeme adımı</CardTitle>
              </CardHeader>
              <CardBody>
                <dl className="grid gap-2 text-sm">
                  {[
                    ['Oluşturulan sipariş', q.data.checkout.placed],
                    ['Ödenen', q.data.checkout.paid],
                    ['Yarım kalan / başarısız', q.data.checkout.abandoned],
                  ].map(([k, v]) => (
                    <div key={k} className="flex justify-between">
                      <dt className="text-muted">{k}</dt>
                      <dd className="tabular-nums">{nf.format(Number(v))}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between border-t border-line pt-2 font-semibold">
                    <dt>Ödeme oranı</dt>
                    <dd className="tabular-nums">{q.data.checkout.placed ? pct.format(q.data.checkout.paid / q.data.checkout.placed) : '—'}</dd>
                  </div>
                </dl>
              </CardBody>
            </Card>
          </div>
        </>
      ) : null}
    </div>
  );
}

/** Single-series daily bars with a screen-reader table (same conventions as the traffic report). */
function Bars({ data, days }: { data: Revenue['daily']; days: string[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const byDay = new Map(data.map((d) => [d.day, d.grossMinor]));
  const values = days.map((d) => byDay.get(d) ?? 0);
  const max = Math.max(1, ...values);
  const W = 720;
  const H = 200;
  const pad = { top: 10, bottom: 24, left: 8, right: 8 };
  const plotH = H - pad.top - pad.bottom;
  const step = (W - pad.left - pad.right) / days.length;
  const barW = Math.max(2, Math.min(18, step - 2));
  const dayFmt = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const every = Math.ceil(days.length / 8);
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Günlük brüt satış, ${days.length} gün`} onMouseLeave={() => setHover(null)}>
        <line x1={pad.left} x2={W - pad.right} y1={pad.top + plotH} y2={pad.top + plotH} stroke="var(--cz-line-strong)" />
        {values.map((v, i) => {
          const h = (v / max) * plotH;
          const x = pad.left + i * step + (step - barW) / 2;
          return (
            <g key={days[i]}>
              <rect x={pad.left + i * step} y={pad.top} width={step} height={plotH} fill="transparent" onMouseEnter={() => setHover(i)} />
              {h > 0 ? <rect x={x} y={pad.top + plotH - h} width={barW} height={h} rx={Math.min(3, barW / 2)} fill="var(--cz-accent)" opacity={hover === null || hover === i ? 1 : 0.45} pointerEvents="none" /> : null}
              {i % every === 0 ? (
                <text x={pad.left + i * step + step / 2} y={H - 6} textAnchor="middle" fontSize={10} fill="var(--cz-ink-subtle)">
                  {dayFmt.format(new Date(`${days[i]}T00:00:00Z`))}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
      {hover !== null ? (
        <div role="status" className="pointer-events-none absolute top-0 rounded-md border border-line bg-surface px-3 py-2 text-xs shadow-md" style={{ left: `${((pad.left + hover * step + step / 2) / W) * 100}%`, transform: 'translateX(-50%)' }}>
          <p className="text-muted">{dayFmt.format(new Date(`${days[hover]}T00:00:00Z`))}</p>
          <p className="font-medium tabular-nums">{formatTl(values[hover]!)}</p>
        </div>
      ) : null}
      <table className="sr-only">
        <caption>Günlük brüt satış</caption>
        <tbody>
          {days.map((d, i) => (
            <tr key={d}>
              <td>{d}</td>
              <td>{formatTl(values[i]!)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
