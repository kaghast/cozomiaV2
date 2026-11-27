'use client';

import { Alert, Button, Checkbox } from '@cozomia/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { ago, type NotificationItem } from './notification-bell';

type Channel = 'IN_APP' | 'EMAIL' | 'PUSH';
const CHANNEL_LABEL: Record<Channel, string> = { IN_APP: 'uygulama içi', EMAIL: 'e-posta', PUSH: 'anlık' };

interface Pref {
  eventKey: string;
  label: string;
  channels: { channel: Channel; locked: boolean; enabled: boolean }[];
}

export function NotificationList() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async (before?: string) => {
    setLoading(true);
    try {
      const r = await api<{ data: { items: NotificationItem[]; hasMore: boolean; unread: number } }>(`/me/notifications?limit=20${before ? `&before=${encodeURIComponent(before)}` : ''}`);
      setItems((prev) => (before ? [...prev, ...r.data.items] : r.data.items));
      setHasMore(r.data.hasMore);
      setUnread(r.data.unread);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load();
  }, []);

  const markAll = async () => {
    await api('/me/notifications/read', { method: 'POST', body: { all: true } });
    setUnread(0);
    setItems((prev) => prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })));
  };

  return (
    <section aria-labelledby="n-h" className="grid gap-4">
      <div className="flex items-center justify-between gap-4">
        <h2 id="n-h" className="text-xl font-semibold">
          Bildirimler {unread ? <span className="text-base font-normal text-muted">· {unread} okunmamış</span> : null}
        </h2>
        {unread ? (
          <Button size="sm" variant="outline" onClick={markAll}>
            Tümünü okundu say
          </Button>
        ) : null}
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {!loading && !items.length ? <p className="text-muted">Henüz bildiriminiz yok.</p> : null}
      <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
        {items.map((n) => (
          <li key={n.id} className="flex gap-3 px-5 py-4">
            <span aria-hidden className={`mt-2 size-2 shrink-0 rounded-full ${n.readAt ? 'bg-line' : 'bg-accent'}`} />
            <div className="min-w-0 flex-1">
              <p className={n.readAt ? '' : 'font-semibold'}>{n.link ? <Link href={n.link} className="hover:underline">{n.title}</Link> : n.title}</p>
              {n.body ? <p className="mt-0.5 text-sm whitespace-pre-line text-muted">{n.body}</p> : null}
              <p className="mt-1 text-xs text-subtle">{ago(n.createdAt)}</p>
            </div>
          </li>
        ))}
      </ul>
      {hasMore ? (
        <Button variant="outline" loading={loading} onClick={() => load(items.at(-1)?.createdAt)}>
          Daha eski bildirimler
        </Button>
      ) : null}
    </section>
  );
}

export function NotificationPreferences() {
  const [prefs, setPrefs] = useState<Pref[] | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ data: Pref[] }>('/me/notification-preferences')
      .then((r) => setPrefs(r.data))
      .catch((e) => setError(errorMessage(e)));
  }, []);

  const toggle = async (eventKey: string, channel: Channel, enabled: boolean) => {
    setSaved(false);
    setError(null);
    setPrefs((p) => p?.map((x) => (x.eventKey === eventKey ? { ...x, channels: x.channels.map((c) => (c.channel === channel ? { ...c, enabled } : c)) } : x)) ?? p);
    try {
      const r = await api<{ data: Pref[] }>('/me/notification-preferences', { method: 'PUT', body: { items: [{ eventKey, channel, enabled }] } });
      setPrefs(r.data);
      setSaved(true);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <section aria-labelledby="p-h" className="grid gap-4">
      <div>
        <h2 id="p-h" className="text-xl font-semibold">
          Bildirim tercihleri
        </h2>
        <p className="mt-1 text-sm text-muted">Hangi konularda nasıl haber almak istediğinizi seçin. Ödeme ve sipariş onayları yasal olarak e-postayla gönderilir. Pazarlama izinleriniz bu ayarlardan ayrıdır.</p>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div role="status" aria-live="polite" className="sr-only">
        {saved ? 'Tercih kaydedildi.' : ''}
      </div>
      {prefs ? (
        <table className="w-full overflow-hidden rounded-lg border border-line bg-surface text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs text-muted uppercase">
              <th scope="col" className="px-4 py-2.5 font-medium">
                Konu
              </th>
              <th scope="col" className="w-28 px-4 py-2.5 text-center font-medium">
                Uygulama içi
              </th>
              <th scope="col" className="w-28 px-4 py-2.5 text-center font-medium">
                E-posta
              </th>
              <th scope="col" className="w-28 px-4 py-2.5 text-center font-medium">
                Anlık
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {prefs.map((p) => (
              <tr key={p.eventKey}>
                <th scope="row" className="px-4 py-3 text-left font-normal">
                  {p.label}
                </th>
                {(['IN_APP', 'EMAIL', 'PUSH'] as const).map((ch) => {
                  const c = p.channels.find((x) => x.channel === ch);
                  return (
                    <td key={ch} className="px-4 py-3 text-center">
                      {c ? (
                        <Checkbox
                          aria-label={`${p.label} — ${CHANNEL_LABEL[ch]}`}
                          checked={c.enabled}
                          disabled={c.locked}
                          title={c.locked ? 'Bu bildirim kapatılamaz.' : undefined}
                          onChange={(e) => toggle(p.eventKey, ch, e.target.checked)}
                        />
                      ) : (
                        <span className="text-subtle">—</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </section>
  );
}
