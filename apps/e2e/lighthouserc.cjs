/**
 * Performance budget (Phase 6B, ADR-045). Runs Lighthouse (mobile emulation, 3 runs per URL,
 * median) against a running production build. LHCI_BASE_URL defaults to the local web server.
 */
const base = process.env.LHCI_BASE_URL ?? 'http://localhost:3000';

module.exports = {
  ci: {
    collect: {
      url: ['/', '/egitimler', '/dointeractive', '/iletisim', '/giris'].map((p) => base + p),
      numberOfRuns: 3,
      settings: { chromeFlags: '--headless=new --no-sandbox', locale: 'tr' },
    },
    assert: {
      assertions: {
        'categories:performance': ['error', { minScore: 0.85 }],
        'categories:accessibility': ['error', { minScore: 0.95 }],
        'categories:best-practices': ['error', { minScore: 0.9 }],
        // SEO per audit: non-production builds send `Disallow: /` and auth pages are noindex on purpose,
        // so the category score (is-crawlable) is not meaningful outside production.
        'document-title': 'error',
        'meta-description': 'error',
        'http-status-code': 'error',
        'link-text': 'error',
        'crawlable-anchors': 'error',
        'image-alt': 'error',
        'errors-in-console': 'error',
        'inspector-issues': 'error',
        'largest-contentful-paint': ['error', { maxNumericValue: 2500 }],
        'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }],
        'total-blocking-time': ['error', { maxNumericValue: 400 }],
        'resource-summary:script:size': ['warn', { maxNumericValue: 450000 }],
      },
    },
    upload: { target: 'filesystem', outputDir: './lhci-report' },
  },
};
