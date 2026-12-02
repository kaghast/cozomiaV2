'use client';

import { Alert, Card, CardBody, CardHeader, CardTitle, Spinner, Table, Td, Th } from '@cozomia/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { formatTl } from '@/lib/commerce-types';
import { DailyBars, dayKeys } from './analytics-report';

interface Row {
  sessions: number;
  visitors: number;
  bounceRate: number;
  ctaSessions: number;
  forms: number;
  signups: number;
  orders: number;
  revenueMinor: number;
  orderRate: number;
}
interface Ads {
  scope: 'paid' | 'all';
  totals: Row;
  daily: { day: string; sessions: number; orders: number }[];
  campaigns: (Row & { source: string; medium: string; campaign: string })[];
  landings: (Row & { path: string })[];
  terms: (Row & { term: string })[];
  orders: { number: string; totalMinor: number; paidAt: string; source: string; medium: string; campaign: string; term: string | null; landingPath: string }[];
}

const RANGES = [
  { days: 7, label: 'Son 7 gün' },
  { days: 30, label: 'Son 30 gün' },
  { days: 90, label: 'Son 90 gün' },
];
const nf = new Intl.NumberFormat('tr-TR');
const pct = new Intl.NumberFormat('tr-TR', { style: 'percent', maximumFractionDigits: 1 });
const dateFmt = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul' });

const pill = 'rounded-full border border-line px-3 py-1 text-sm aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper';

/**
 * Ad traffic (ADR-059): visits from Google Ads (click id) and other paid campaigns, what they did
 * on the site and the paid orders they led to (last ad click within 30 days of payment).
 */
export function AdsReport() {
  const [days, setDays] = useState(30);
  const [scope, setScope] = useState<'paid' | 'all'>('paid');
  const [metric, setMetric] = useState<'sessions' | 'orders'>('sessions');
  const range = useMemo(() => {
    const to = new Date();
    const from = new Date(to.getTime() - days * 86400_000);
    from.setHours(0, 0, 0, 0);
    return { from: from.toISOString(), to: to.toISOString() };
  }, [days]);
  const q = useQuery({
    queryKey: ['analytics', 'ads', days, scope],
    queryFn: () => api<{ data: Ads }>(`/analytics/ads?${new URLSearchParams({ ...range, scope })}`).then((r) => r.data),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Tarih aralığı" className="flex flex-wrap gap-2">
          {RANGES.map((r) => (
            <button key={r.days} type="button" aria-pressed={days === r.days} onClick={() => setDays(r.days)} className={pill}>
              {r.label}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Kapsam" className="flex flex-wrap gap-2 sm:ml-4">
          <button type="button" aria-pressed={scope === 'paid'} onClick={() => setScope('paid')} className={pill}>
            Ücretli reklamlar
          </button>
          <button type="button" aria-pressed={scope === 'all'} onClick={() => setScope('all')} className={pill}>
            Tüm kampanya bağlantıları
          </button>
        </div>
        <p className="ml-auto text-xs text-muted">Yalnızca analitik çerezlerine izin veren ziyaretçiler sayılır.</p>
      </div>
      {q.error ? <Alert tone="danger">{errorMessage(q.error)}</Alert> : null}
      {q.isPending ? <Spinner className="size-6" /> : null}
      {q.data ? (
        <>
          <dl className="grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3 lg:grid-cols-6">
            {[
              ['Reklam oturumu', nf.format(q.data.totals.sessions)],
              ['Ziyaretçi', nf.format(q.data.totals.visitors)],
              ['Tek sayfalık oturum', pct.format(q.data.totals.bounceRate)],
              ['Form + üyelik', nf.format(q.data.totals.forms + q.data.totals.signups)],
              ['Sipariş', `${nf.format(q.data.totals.orders)} · ${pct.format(q.data.totals.orderRate)}`],
              ['Gelir', formatTl(q.data.totals.revenueMinor)],
            ].map(([label, value]) => (
              <div key={label} className="bg-surface p-5">
                <dt className="text-sm text-muted">{label}</dt>
                <dd className="font-display mt-1 text-2xl tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>

          {!q.data.totals.sessions ? (
            <Alert tone="info">
              Bu aralıkta reklamdan gelen ziyaret yok. Google Ads otomatik etiketlemesi (gclid) açık olmalı; diğer reklamlarda bağlantıya utm_source, utm_medium=cpc ve utm_campaign
              ekleyin. Anahtar kelimeyi görmek için Google Ads&apos;te izleme şablonuna <code className="font-mono text-xs">{'{lpurl}?utm_source=google&utm_medium=cpc&utm_campaign={_kampanya}&utm_term={keyword}'}</code> yazabilirsiniz.
            </Alert>
          ) : null}

          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <CardTitle>Günlük {metric === 'sessions' ? 'reklam oturumu' : 'sipariş'}</CardTitle>
              <div role="group" aria-label="Ölçü" className="flex gap-1">
                {(
                  [
                    ['sessions', 'Oturum'],
                    ['orders', 'Sipariş'],
                  ] as const
                ).map(([k, l]) => (
                  <button key={k} type="button" aria-pressed={metric === k} onClick={() => setMetric(k)} className="rounded-md px-2.5 py-1 text-xs text-muted aria-pressed:bg-sunken aria-pressed:font-medium aria-pressed:text-ink">
                    {l}
                  </button>
                ))}
              </div>
            </CardHeader>
            <CardBody>
              <DailyBars data={q.data.daily} days={dayKeys(days)} metric={metric} label={metric === 'sessions' ? 'Oturum' : 'Sipariş'} />
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Kampanyalar</CardTitle>
            </CardHeader>
            <RowsTable first="Kaynak / ortam · kampanya" rows={q.data.campaigns.map((c) => ({ key: `${c.source}|${c.medium}|${c.campaign}`, label: c.campaign, sub: `${c.source} / ${c.medium}`, ...c }))} />
          </Card>

          <div className="grid gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Giriş sayfaları</CardTitle>
              </CardHeader>
              <RowsTable first="Sayfa" compact rows={q.data.landings.map((l) => ({ key: l.path, label: l.path, mono: true, ...l }))} />
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Anahtar kelimeler</CardTitle>
              </CardHeader>
              {q.data.terms.length ? (
                <RowsTable first="Kelime (utm_term)" compact rows={q.data.terms.map((t) => ({ key: t.term, label: t.term, ...t }))} />
              ) : (
                <CardBody>
                  <p className="text-sm text-muted">Anahtar kelime verisi yok. Google Ads izleme şablonuna utm_term={'{keyword}'} eklenirse burada görünür.</p>
                </CardBody>
              )}
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Reklamdan gelen siparişler</CardTitle>
            </CardHeader>
            <Table>
              <thead>
                <tr>
                  <Th>Sipariş</Th>
                  <Th>Ödeme</Th>
                  <Th>Kampanya</Th>
                  <Th>Giriş sayfası</Th>
                  <Th className="text-right">Tutar</Th>
                </tr>
              </thead>
              <tbody>
                {q.data.orders.map((o) => (
                  <tr key={o.number}>
                    <Td className="font-mono text-xs">{o.number}</Td>
                    <Td className="text-muted">{dateFmt.format(new Date(o.paidAt))}</Td>
                    <Td>
                      {o.campaign}
                      <span className="block text-xs text-muted">
                        {o.source} / {o.medium}
                        {o.term ? ` · ${o.term}` : ''}
                      </span>
                    </Td>
                    <Td className="max-w-56 truncate font-mono text-xs">{o.landingPath}</Td>
                    <Td className="text-right tabular-nums">{formatTl(o.totalMinor)}</Td>
                  </tr>
                ))}
                {!q.data.orders.length ? (
                  <tr>
                    <Td colSpan={5} className="text-muted">
                      Bu aralıktaki reklam ziyaretlerinden sipariş yok.
                    </Td>
                  </tr>
                ) : null}
              </tbody>
            </Table>
          </Card>
          <p className="text-xs text-muted">
            Sipariş, ödemeden önceki 30 gün içindeki son reklam ziyaretine yazılır (son tıklama); ödeme sonraki bir ziyarette yapılsa da sayılır. Form ve üyelik, reklam ziyaretinin kendisinde
            gerçekleşenlerdir.
          </p>
        </>
      ) : null}
    </div>
  );
}

type TableRow = Row & { key: string; label: string; sub?: string; mono?: boolean };

function RowsTable({ first, rows, compact = false }: { first: string; rows: TableRow[]; compact?: boolean }) {
  return (
    <Table>
      <thead>
        <tr>
          <Th>{first}</Th>
          <Th className="text-right">Oturum</Th>
          {compact ? null : <Th className="text-right">Tek sayfa</Th>}
          <Th className="text-right">Form + üyelik</Th>
          <Th className="text-right">Sipariş</Th>
          <Th className="text-right">Gelir</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key}>
            <Td className={`max-w-72 truncate ${r.mono ? 'font-mono text-xs' : ''}`}>
              {r.label}
              {r.sub ? <span className="block text-xs text-muted">{r.sub}</span> : null}
            </Td>
            <Td className="text-right tabular-nums">{nf.format(r.sessions)}</Td>
            {compact ? null : <Td className="text-right tabular-nums text-muted">{pct.format(r.bounceRate)}</Td>}
            <Td className="text-right tabular-nums">{nf.format(r.forms + r.signups)}</Td>
            <Td className="text-right tabular-nums">
              {nf.format(r.orders)}
              {r.orders ? <span className="block text-xs text-muted">{pct.format(r.orderRate)}</span> : null}
            </Td>
            <Td className="text-right tabular-nums">{r.revenueMinor ? formatTl(r.revenueMinor) : '—'}</Td>
          </tr>
        ))}
        {!rows.length ? (
          <tr>
            <Td colSpan={compact ? 5 : 6} className="text-muted">
              Bu aralıkta veri yok.
            </Td>
          </tr>
        ) : null}
      </tbody>
    </Table>
  );
}
