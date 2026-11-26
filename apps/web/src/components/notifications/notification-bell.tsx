'use client';

import { Bell } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api/client';
import { useRealtime } from '@/lib/realtime';

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

const rel = new Intl.RelativeTimeFormat('tr', { numeric: 'auto' });
export function ago(iso: string) {
  const s = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  if (Math.abs(s) < 60) return 'şimdi';
  const m = Math.round(s / 60);
  if (Math.abs(m) < 60) return rel.format(m, 'minute');
  const h = Math.round(m / 60);
  if (Math.abs(h) < 24) return rel.format(h, 'hour');
  return rel.format(Math.round(h / 24), 'day');
}

/**
 * Notification bell (admin, portal and the public header). Unread count and new items arrive
 * live over `/user`; the panel loads the latest ten on open.
 */
export function NotificationBell({ tone = 'app' }: { tone?: 'app' | 'site' }) {
  const router = useRouter();
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[] | null>(null);
  const [flash, setFlash] = useState<NotificationItem | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useRealtime('/user', {
    'notification:unread': (p: { unread: number }) => setUnread(p.unread),
    'notification:new': (p: { notification: NotificationItem; unread: number }) => {
      setUnread(p.unread);
      setItems((prev) => (prev ? [p.notification, ...prev].slice(0, 10) : prev));
      setFlash(p.notification);
    },
  });

  const load = useCallback(() => {
    api<{ data: { items: NotificationItem[]; unread: number } }>('/me/notifications?limit=10')
      .then((r) => {
        setItems(r.data.items);
        setUnread(r.data.unread);
      })
      .catch(() => setItems([]));
  }, []);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 5000);
    return () => clearTimeout(t);
  }, [flash]);

  useEffect(() => {
    if (!open) return;
    load();
    const onDoc = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, load]);

  const markAll = async () => {
    const r = await api<{ data: { unread: number } }>('/me/notifications/read', { method: 'POST', body: { all: true } }).catch(() => null);
    if (r) setUnread(r.data.unread);
    setItems((prev) => prev?.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })) ?? prev);
  };

  const openItem = async (n: NotificationItem) => {
    setOpen(false);
    if (!n.readAt) {
      const r = await api<{ data: { unread: number } }>('/me/notifications/read', { method: 'POST', body: { ids: [n.id] } }).catch(() => null);
      if (r) setUnread(r.data.unread);
    }
    if (n.link) router.push(n.link);
  };

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={unread ? `Bildirimler, ${unread} okunmamış` : 'Bildirimler'}
        className={tone === 'site' ? 'relative grid size-10 place-items-center rounded-full text-ink hover:text-accent' : 'relative grid size-9 place-items-center rounded-md text-muted hover:bg-sunken hover:text-ink'}
      >
        <Bell className="size-5" aria-hidden />
        {unread ? <span className="absolute -top-0.5 -right-0.5 min-w-5 rounded-full bg-accent px-1 text-center text-[11px] leading-5 font-semibold text-accent-contrast tabular-nums">{unread > 99 ? '99+' : unread}</span> : null}
      </button>
      <p className="sr-only" role="status" aria-live="polite">
        {flash ? `Yeni bildirim: ${flash.title}` : ''}
      </p>
      {open ? (
        <div role="dialog" aria-label="Bildirimler" className="absolute right-0 z-[70] mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-lg border border-line bg-surface text-ink shadow-md">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="text-sm font-semibold">Bildirimler</p>
            {unread ? (
              <button type="button" className="text-xs font-medium text-accent hover:underline" onClick={markAll}>
                Tümünü okundu say
              </button>
            ) : null}
          </div>
          <ul className="max-h-96 divide-y divide-line overflow-y-auto">
            {items === null ? <li className="px-4 py-6 text-center text-sm text-muted">Yükleniyor…</li> : null}
            {items?.length === 0 ? <li className="px-4 py-6 text-center text-sm text-muted">Henüz bildiriminiz yok.</li> : null}
            {items?.map((n) => (
              <li key={n.id}>
                <button type="button" onClick={() => openItem(n)} className="flex w-full gap-3 px-4 py-3 text-left hover:bg-sunken">
                  <span aria-hidden className={`mt-1.5 size-2 shrink-0 rounded-full ${n.readAt ? 'bg-transparent' : 'bg-accent'}`} />
                  <span className="min-w-0">
                    <span className={`block text-sm ${n.readAt ? '' : 'font-semibold'}`}>{n.title}</span>
                    {n.body ? <span className="line-clamp-2 block text-xs text-muted">{n.body}</span> : null}
                    <span className="mt-1 block text-[11px] text-subtle">{ago(n.createdAt)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <Link href="/hesabim/bildirimler" onClick={() => setOpen(false)} className="block border-t border-line px-4 py-2.5 text-center text-sm font-medium hover:bg-sunken">
            Tüm bildirimler ve tercihler
          </Link>
        </div>
      ) : null}
    </div>
  );
}
