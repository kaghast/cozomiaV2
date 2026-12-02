import { type NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

/**
 * Content-Security-Policy without nonces (ADR-027): nonces would force dynamic rendering and
 * defeat ISR, so inline scripts stay allowed, but every *origin* is pinned — no third-party
 * scripts (except Google's tag hosts, loaded only after cookie consent: ADR-054/059), frames only from the two video hosts, connections only to the API, no plugins,
 * no <base> hijacking, no framing by other sites.
 */
function contentSecurityPolicy() {
  const api = new URL(process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000');
  const ws = `${api.protocol === 'https:' ? 'wss' : 'ws'}://${api.host}`;
  const dev = process.env.NODE_ENV !== 'production';
  // Google tags (ADR-054, ADR-059): GA4 and the Google Tag Manager container (its id is set in
  // Site ayarları at runtime), e.g. Google Ads conversion and remarketing tags. Hosts from Google's
  // CSP guide for GTM + Google Ads; nothing from them loads before cookie consent.
  const googleScript = ' https://www.googletagmanager.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://www.google.com';
  const googleConnect =
    ' https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com https://www.google.com https://www.google.com.tr https://www.googleadservices.com https://googleads.g.doubleclick.net https://pagead2.googlesyndication.com';
  const googleFrame = ' https://www.googletagmanager.com https://td.doubleclick.net';
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}${googleScript}`,
    "style-src 'self' 'unsafe-inline'",
    // Media is served by the API (local driver) or an S3/CDN host (https).
    `img-src 'self' data: blob: ${api.origin} https:`,
    "font-src 'self'",
    `connect-src 'self' ${api.origin} ${ws}${googleConnect}`,
    `frame-src https://www.youtube-nocookie.com https://player.vimeo.com${googleFrame}`,
    "media-src 'self' https:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
    // Only on HTTPS deployments (a local `next start` over http must keep working).
    ...((process.env.NEXT_PUBLIC_SITE_URL ?? '').startsWith('https://') ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}

/**
 * Low-memory production build (set in the Docker image): one static-generation worker instead of
 * one per CPU, and no type check inside `next build` — CI already runs `tsc` on every commit.
 * Keeps the build within a small server's memory while other containers run beside it.
 */
const lowMemoryBuild = process.env.NEXT_BUILD_LOW_MEMORY === '1';

const config: NextConfig = {
  output: 'standalone',
  ...(lowMemoryBuild ? { experimental: { cpus: 1, memoryBasedWorkersCount: false }, typescript: { ignoreBuildErrors: true } } : {}),
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ['@cozomia/ui'],
  // Monorepo: trace files from the repository root for the standalone Docker output.
  outputFileTracingRoot: new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'Content-Security-Policy', value: contentSecurityPolicy() },
        ],
      },
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
    ];
  },
};

export default withNextIntl(config);
