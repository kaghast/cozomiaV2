import { COOKIES, CSRF_HEADER } from '@cozomia/shared';
import { type NextRequest, NextResponse } from 'next/server';
import { internalHeaders } from './lib/api/internal-headers';
import { API_INTERNAL_URL } from './lib/env';

const PROTECTED = ['/hesabim', '/yonetim'];
const isProtected = (path: string) => PROTECTED.some((p) => path === p || path.startsWith(`${p}/`));

function loginRedirect(req: NextRequest) {
  const url = req.nextUrl.clone();
  url.pathname = '/giris';
  url.search = `?next=${encodeURIComponent(req.nextUrl.pathname + req.nextUrl.search)}`;
  return NextResponse.redirect(url);
}

/** Parses `name=value` pairs out of Set-Cookie headers. */
function cookieValues(setCookies: string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const sc of setCookies) {
    const [pair] = sc.split(';');
    const i = pair!.indexOf('=');
    out.set(pair!.slice(0, i).trim(), pair!.slice(i + 1));
  }
  return out;
}

/**
 * Runs before page rendering:
 * 1. Silent session refresh — when the short-lived access cookie has expired but a refresh
 *    cookie exists, rotate it via the API and make the new cookies visible both to the
 *    browser (Set-Cookie) and to this request's Server Components (rewritten Cookie header).
 * 2. Coarse route protection — no session cookies at all → login. The authoritative checks
 *    (valid session, permissions) happen in layouts via /me and, above all, in the API.
 */
/* ───────────── CMS redirects (cached in memory, refreshed every 60 s) ───────────── */

type RedirectMap = Map<string, { to: string; status: number }>;
let redirectCache: { at: number; map: RedirectMap } | null = null;

async function redirectMap(): Promise<RedirectMap> {
  if (redirectCache && Date.now() - redirectCache.at < 60_000) return redirectCache.map;
  try {
    const token = process.env.INTERNAL_API_TOKEN;
    const res = await fetch(`${API_INTERNAL_URL}/api/v1/public/redirects`, {
      headers: token ? { 'x-internal-token': token } : {},
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    });
    if (res.ok) {
      const { data } = (await res.json()) as { data: { fromPath: string; toPath: string; statusCode: number }[] };
      redirectCache = { at: Date.now(), map: new Map(data.map((r) => [r.fromPath, { to: r.toPath, status: r.statusCode }])) };
    }
  } catch {
    // API unavailable: keep serving with the last known map.
  }
  return redirectCache?.map ?? new Map();
}

/* Redirect hit counts: aggregated in memory, flushed to the API at most every 15 s (best effort). */
const pendingHits = new Map<string, number>();
let lastFlush = Date.now();

function countHit(fromPath: string) {
  pendingHits.set(fromPath, (pendingHits.get(fromPath) ?? 0) + 1);
  if (Date.now() - lastFlush < 15_000 && pendingHits.size < 200) return;
  lastFlush = Date.now();
  const token = process.env.INTERNAL_API_TOKEN;
  const hits = [...pendingHits].map(([p, count]) => ({ fromPath: p, count }));
  pendingHits.clear();
  if (!token) return;
  void fetch(`${API_INTERNAL_URL}/api/v1/public/redirects/hits`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-internal-token': token },
    body: JSON.stringify({ hits }),
    signal: AbortSignal.timeout(3000),
  }).catch(() => undefined);
}

function isAppRoute(path: string) {
  return /^\/(api|yonetim|hesabim|giris|kayit|sifremi-unuttum|sifre-sifirla|eposta-dogrula|onizleme)(\/|$)/.test(path);
}

export async function proxy(req: NextRequest) {
  const path0 = req.nextUrl.pathname;
  if (!isAppRoute(path0)) {
    const key = path0.length > 1 ? path0.replace(/\/$/, '') : path0;
    const hit = (await redirectMap()).get(key);
    if (hit) {
      countHit(key);
      const target = hit.to.startsWith('/') ? new URL(hit.to + req.nextUrl.search, req.url) : new URL(hit.to);
      return NextResponse.redirect(target, hit.status);
    }
  }

  const access = req.cookies.get(COOKIES.access)?.value;
  const refresh = req.cookies.get(COOKIES.refresh)?.value;
  const path = req.nextUrl.pathname;

  if (!access && refresh) {
    let setCookies: string[] = [];
    let ok = false;
    try {
      const res = await fetch(`${API_INTERNAL_URL}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: {
          ...internalHeaders(req.headers),
          'content-type': 'application/json',
          cookie: req.headers.get('cookie') ?? '',
          [CSRF_HEADER]: decodeURIComponent(req.cookies.get(COOKIES.csrf)?.value ?? ''),
        },
        body: '{}',
        cache: 'no-store',
      });
      ok = res.ok;
      setCookies = res.headers.getSetCookie();
    } catch {
      // API unreachable: fall through; protected pages will show the login redirect.
    }

    if (ok) {
      const fresh = cookieValues(setCookies);
      const merged = new Map(req.cookies.getAll().map((c) => [c.name, c.value]));
      for (const [k, v] of fresh) merged.set(k, v);
      const requestHeaders = new Headers(req.headers);
      requestHeaders.set(
        'cookie',
        [...merged].map(([k, v]) => `${k}=${v}`).join('; '),
      );
      const response = NextResponse.next({ request: { headers: requestHeaders } });
      for (const c of setCookies) response.headers.append('set-cookie', c);
      return response;
    }

    // Refresh rejected (expired/revoked): drop the stale cookies the API cleared.
    const response = isProtected(path) ? loginRedirect(req) : NextResponse.next();
    for (const c of setCookies) response.headers.append('set-cookie', c);
    return response;
  }

  if (isProtected(path) && !access) return loginRedirect(req);
  return NextResponse.next();
}

export const config = {
  // Pages only: skip static assets, the service worker and Next internals.
  matcher: ['/((?!_next/|favicon|icons/|brand/|sw.js|offline.html|manifest.webmanifest|robots.txt|sitemap.xml).*)'],
};
