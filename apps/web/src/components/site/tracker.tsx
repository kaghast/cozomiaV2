'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { API_PUBLIC_URL } from '@/lib/env';
import { hasAnalyticsConsent } from './consent-banner';
import { CONSENT_CHANGED_EVENT, CONVERSION_EVENT, type ConversionType, SESSION_KEY, VISITOR_COOKIE } from './consent-events';

const SESSION_IDLE_MS = 30 * 60_000;
const HEARTBEAT_MS = 30_000;

function readCookie(name: string) {
  return document.cookie
    .split('; ')
    .find((c) => c.startsWith(`${name}=`))
    ?.slice(name.length + 1);
}

/** Pseudonymous visitor id, created only after analytics consent (13 months). */
function visitorId(): string {
  let id = readCookie(VISITOR_COOKIE);
  if (!id || !/^[0-9a-f-]{36}$/.test(id)) {
    id = crypto.randomUUID();
    const secure = location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${VISITOR_COOKIE}=${id}; Path=/; Max-Age=${395 * 86400}; SameSite=Lax${secure}`;
  }
  return id;
}

/** Session = browsing with < 30 min gaps (per tab, sessionStorage). */
function sessionId(): string {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    const now = Date.now();
    const parsed = raw ? (JSON.parse(raw) as { id: string; at: number }) : null;
    const id = parsed && now - parsed.at < SESSION_IDLE_MS ? parsed.id : crypto.randomUUID();
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ id, at: now }));
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

function send(events: Record<string, unknown>[]) {
  if (!hasAnalyticsConsent()) return;
  // Credentials included so a logged-in visitor can be linked to their CRM contact.
  void fetch(`${API_PUBLIC_URL}/api/v1/collect`, {
    method: 'POST',
    credentials: 'include',
    keepalive: true,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ visitorId: visitorId(), sessionId: sessionId(), consent: true, events }),
  }).catch(() => undefined);
}

/**
 * First-party, consent-gated tracker: page views (with time on page), clicks on elements
 * marked `data-track="cta"`, conversion markers (`trackConversion`) and a 30 s heartbeat.
 * Does nothing — sets no cookie, sends no request — until the visitor has accepted analytics. No form values, keystrokes or session recordings.
 */
export function Tracker() {
  const pathname = usePathname();
  const search = useSearchParams();
  const current = useRef<{ id: string; path: string; start: number } | null>(null);
  const firstView = useRef(true);
  // Landing URL, kept in memory only: a visitor who accepts cookies on a later page still counts
  // under the ad or campaign that brought them (ADR-059). Nothing is stored before consent.
  const landing = useRef<URLSearchParams | null>(null);
  if (landing.current === null && typeof window !== 'undefined') landing.current = new URLSearchParams(window.location.search);

  const leave = () => {
    const c = current.current;
    if (!c) return;
    send([{ id: crypto.randomUUID(), type: 'page_leave', path: c.path, ts: new Date().toISOString(), refId: c.id, durationMs: Math.min(Date.now() - c.start, 6 * 3600_000) }]);
    current.current = null;
  };

  // Page views on every client-side navigation.
  useEffect(() => {
    if (pathname.startsWith('/yonetim') || pathname.startsWith('/onizleme')) return; // staff screens aren't site traffic
    const track = () => {
      if (!hasAnalyticsConsent()) return;
      leave();
      const id = crypto.randomUUID();
      const params = firstView.current && landing.current ? landing.current : search;
      const param = (k: string, max: number) => params.get(k)?.trim().slice(0, max) || undefined;
      const utm = { source: param('utm_source', 100), medium: param('utm_medium', 100), campaign: param('utm_campaign', 150), term: param('utm_term', 150), content: param('utm_content', 150) };
      // Google Ads auto-tagging adds a click id instead of UTM tags (ADR-059).
      const clickType = (['gclid', 'gbraid', 'wbraid'] as const).find((k) => /^[A-Za-z0-9_-]{1,255}$/.test(params.get(k) ?? ''));
      const click = clickType ? { type: clickType, id: params.get(clickType)! } : undefined;
      send([
        {
          id,
          type: 'page_view',
          path: pathname,
          ts: new Date().toISOString(),
          title: document.title.slice(0, 200),
          ...(firstView.current && document.referrer ? { referrer: document.referrer } : {}),
          ...(Object.values(utm).some(Boolean) ? { utm } : {}),
          ...(click ? { click } : {}),
        },
      ]);
      firstView.current = false;
      current.current = { id, path: pathname, start: Date.now() };
    };
    // Title is set by Next after navigation; wait a tick.
    const t = setTimeout(track, 50);
    const onConsent = () => track();
    window.addEventListener(CONSENT_CHANGED_EVENT, onConsent);
    return () => {
      clearTimeout(t);
      window.removeEventListener(CONSENT_CHANGED_EVENT, onConsent);
    };
  }, [pathname, search]);

  // Time on page when the tab is hidden/closed; CTA clicks.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') leave();
    };
    const onClick = (e: MouseEvent) => {
      const el = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-track="cta"]');
      if (!el) return;
      const href = el.getAttribute('href') ?? undefined;
      send([{ id: crypto.randomUUID(), type: 'cta_click', path: location.pathname, ts: new Date().toISOString(), label: (el.dataset.trackLabel ?? el.textContent ?? '').trim().slice(0, 120), href: href?.slice(0, 500) }]);
    };
    // Keeps the visitor in the staff "live visitors" list while the tab is visible (not stored).
    const beat = setInterval(() => {
      const path = current.current?.path ?? location.pathname;
      if (document.visibilityState !== 'visible' || path.startsWith('/yonetim') || path.startsWith('/onizleme')) return;
      send([{ id: crypto.randomUUID(), type: 'heartbeat', path, ts: new Date().toISOString() }]);
    }, HEARTBEAT_MS);
    const onConversion = (e: Event) => {
      const { type, label } = (e as CustomEvent<{ type: ConversionType; label?: string }>).detail;
      send([{ id: crypto.randomUUID(), type, path: location.pathname, ts: new Date().toISOString(), ...(label ? { label: label.slice(0, 120) } : {}) }]);
    };
    window.addEventListener(CONVERSION_EVENT, onConversion);
    document.addEventListener('visibilitychange', onHide);
    document.addEventListener('click', onClick, { capture: true });
    return () => {
      clearInterval(beat);
      window.removeEventListener(CONVERSION_EVENT, onConversion);
      document.removeEventListener('visibilitychange', onHide);
      document.removeEventListener('click', onClick, { capture: true });
    };
  }, []);

  return null;
}
