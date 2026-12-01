import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

export const API_URL = process.env.E2E_API_URL ?? 'http://localhost:4000';

/** Public pages every build must render without errors and without WCAG 2.2 AA violations. */
export const PUBLIC_PAGES = [
  { path: '/', name: 'Ana sayfa' },
  { path: '/egitimler', name: 'Eğitimler' },
  { path: '/hakkimizda', name: 'Hakkımızda' },
  { path: '/iletisim', name: 'İletişim' },
  { path: '/labs', name: 'Labs' },
  { path: '/labs-projeleri', name: 'Tüm Labs projeleri' },
  { path: '/personaloop', name: 'PersonaLoop' },
  { path: '/dointeractive', name: 'DoInteractive' },
  { path: '/beyaztahta', name: 'BeyazTahta' },
  { path: '/kurumsal-katalog', name: 'Kurumsal katalog' },
  { path: '/kvkk-aydinlatma-metni', name: 'KVKK aydınlatma metni' },
  { path: '/sepet', name: 'Sepet' },
  { path: '/giris', name: 'Giriş' },
  { path: '/kayit', name: 'Kayıt' },
  { path: '/sifremi-unuttum', name: 'Şifremi unuttum' },
];

/** First published programme slugs from the public API (landing pages included). */
export async function programSlugs(limit = 4): Promise<string[]> {
  const res = await fetch(`${API_URL}/api/v1/public/programs?limit=${limit}`);
  if (!res.ok) return [];
  const body = (await res.json()) as { data: { slug: string }[] };
  return body.data.map((p) => p.slug);
}

/** Opens a page, waits for it to settle and fails on console errors raised by the page itself. */
export async function open(page: Page, path: string): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  const res = await page.goto(path, { waitUntil: 'networkidle' });
  expect(res?.status(), `${path} HTTP status`).toBeLessThan(400);
  return errors;
}

/**
 * axe-core scan with the WCAG 2.0/2.1/2.2 A and AA rule sets. Returns compact violation lines so a
 * failing test shows what to fix.
 */
export async function axeViolations(page: Page): Promise<string[]> {
  // Scroll once so reveal-on-scroll sections reach their final (visible) state before the scan.
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 600) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(400);
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();

  // axe cannot measure text contrast over gradients, pseudo-element washes and backdrop blur (it
  // reports those as “incomplete”). Re-check colour contrast with the decorative layers switched off,
  // so the text is measured against the solid surface colour underneath.
  const style = await page.addStyleTag({
    content: '*,*::before,*::after{background-image:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important}*::before,*::after{opacity:0!important}',
  });
  const contrast = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
  await style.evaluate((el) => (el as HTMLElement).remove());

  return [...result.violations, ...contrast.violations].flatMap((v) =>
    v.nodes.slice(0, 5).map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')} — ${n.failureSummary?.split('\n')[1]?.trim() ?? v.help}`),
  );
}
