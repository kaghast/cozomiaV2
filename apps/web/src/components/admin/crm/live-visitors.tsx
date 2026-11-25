'use client';

import { Alert, Card, CardBody, CardHeader, CardTitle, Table, Td, Th } from '@cozomia/ui';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { io } from 'socket.io-client';
import { refreshSession } from '@/lib/api/client';
import { API_PUBLIC_URL } from '@/lib/env';

interface LiveVisitor {
  visitorId: string;
  sessionId: string;
  path: string;
  title: string | null;
  device: string;
  browser: string | null;
  source: string | null;
  since: number;
  lastSeen: number;
  pageViews: number;
  contact: { id: string; name: string } | null;
}

interface Snapshot {
  at: number;
  count: number;
  visitors: LiveVisitor[];
}

type Status = 'connecting' | 'live' | 'reconnecting' | 'denied';

const DEVICE_LABEL: Record<string, string> = { DESKTOP: 'Masaüstü', MOBILE: 'Mobil', TABLET: 'Tablet', UNKNOWN: 'Bilinmiyor' };
const STATUS_LABEL: Record<Status, string> = { connecting: 'Bağlanıyor…', live: 'Canlı', reconnecting: 'Yeniden bağlanıyor…', denied: 'Erişim yok' };

function elapsed(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s} sn`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} dk ${s % 60} sn` : `${Math.floor(m / 60)} sa ${m % 60} dk`;
}

/**
 * Live visitors on the public site (Socket.IO `/agent`). Only visitors who accepted analytics
 * cookies appear; a visitor drops off ~90 s after their tab stops sending heartbeats.
 */
export function LiveVisitors() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [status, setStatus] = useState<Status>('connecting');
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const socket = io(`${API_PUBLIC_URL}/agent`, { withCredentials: true, transports: ['websocket', 'polling'] });
    let refreshed = false;
    socket.on('connect', () => setStatus('live'));
    socket.on('presence:snapshot', (s: Snapshot) => {
      refreshed = false;
      setSnap(s);
    });
    socket.on('error:auth', async ({ code }: { code: string }) => {
      if (code === 'FORBIDDEN') return setStatus('denied');
      // Expired access token: rotate the session once, then reconnect.
      setStatus('reconnecting');
      if (!refreshed && (await refreshSession())) {
        refreshed = true;
        socket.connect();
      } else setStatus('denied');
    });
    socket.on('disconnect', (reason) => {
      if (reason !== 'io server disconnect' && reason !== 'io client disconnect') setStatus('reconnecting');
    });
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(t);
      socket.disconnect();
    };
  }, []);

  const topPages = useMemo(() => {
    const counts = new Map<string, number>();
    for (const v of snap?.visitors ?? []) counts.set(v.path, (counts.get(v.path) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [snap]);

  if (status === 'denied') return <Alert tone="danger">Canlı ziyaretçi akışına erişilemedi. Oturumunuz sona ermiş olabilir; sayfayı yenileyin.</Alert>;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex items-baseline gap-3">
          <span className="font-display text-5xl tabular-nums" aria-live="polite" aria-atomic="true">
            {snap ? snap.count : '—'}
          </span>
          <span className="text-muted">şu anda sitede</span>
        </div>
        <span className="ml-auto inline-flex items-center gap-2 text-sm text-muted" role="status">
          <span className={`size-2 rounded-full ${status === 'live' ? 'animate-pulse bg-success' : 'bg-warning'}`} aria-hidden />
          {STATUS_LABEL[status]}
        </span>
      </div>
      <p className="-mt-4 text-xs text-muted">Yalnızca analitik çerezlerine izin veren ziyaretçiler görünür. Kişi adı yalnızca giriş yapmış ve CRM kaydıyla eşleşmiş ziyaretçilerde gösterilir.</p>

      {topPages.length ? (
        <Card>
          <CardHeader>
            <CardTitle>En çok bakılan sayfalar (şu an)</CardTitle>
          </CardHeader>
          <CardBody>
            <ul className="grid gap-2">
              {topPages.map(([path, n]) => (
                <li key={path} className="flex items-center gap-3 text-sm">
                  <span className="min-w-0 flex-1 truncate font-mono">{path}</span>
                  <span className="tabular-nums">{n}</span>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Aktif ziyaretçiler</CardTitle>
        </CardHeader>
        <CardBody className="p-0">
          {snap && !snap.visitors.length ? (
            <p className="p-6 text-sm text-muted">Şu anda sitede ziyaretçi yok.</p>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Sayfa</Th>
                  <Th>Kaynak</Th>
                  <Th>Cihaz</Th>
                  <Th className="text-right">Görüntüleme</Th>
                  <Th className="text-right">Sitede</Th>
                  <Th>Kişi</Th>
                </tr>
              </thead>
              <tbody>
                {snap?.visitors.map((v) => (
                  <tr key={v.visitorId}>
                    <Td className="max-w-80">
                      <div className="truncate">{v.title ?? v.path}</div>
                      {v.title ? <div className="truncate font-mono text-xs text-muted">{v.path}</div> : null}
                    </Td>
                    <Td>{v.source ?? <span className="text-muted">(doğrudan)</span>}</Td>
                    <Td>
                      {DEVICE_LABEL[v.device] ?? v.device}
                      {v.browser ? <span className="text-muted"> · {v.browser}</span> : null}
                    </Td>
                    <Td className="text-right tabular-nums">{v.pageViews}</Td>
                    <Td className="text-right tabular-nums">{elapsed(now - v.since)}</Td>
                    <Td>{v.contact ? <Link href={`/yonetim/kisiler/${v.contact.id}`}>{v.contact.name}</Link> : <span className="text-muted">Anonim</span>}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
