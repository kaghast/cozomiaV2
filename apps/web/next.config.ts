import { type NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

/**
 * Content-Security-Policy without nonces (ADR-027): nonces would force dynamic rendering and
 * defeat ISR, so inline scripts stay allowed, but every *origin* is pinned — no third-party
 * scripts (except Google Analytics when configured, ADR-054), frames only from the two video hosts, connections only to the API, no plugins,
 * no <base> hijacking, no framing by other sites.
 */
function contentSecurityPolicy() {
  const api = new URL(process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000');
  const ws = `${api.protocol === 'https:' ? 'wss' : 'ws'}://${api.host}`;
  const dev = process.env.NODE_ENV !== 'production';
  // Google Analytics 4 (ADR-054): its hosts are allowed only when a measurement id is set.
  const ga = /^G-[A-Z0-9]{4,20}$/.test(process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ?? '');
  const gaScript = ga ? ' https://www.googletagmanager.com' : '';
  const gaConnect = ga ? ' https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com' : '';
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}${gaScript}`,
    "style-src 'self' 'unsafe-inline'",
    // Media is served by the API (local driver) or an S3/CDN host (https).
    `img-src 'self' data: blob: ${api.origin} https:`,
    "font-src 'self'",
    `connect-src 'self' ${api.origin} ${ws}${gaConnect}`,
    'frame-src https://www.youtube-nocookie.com https://player.vimeo.com',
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
