import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end and accessibility checks against a running stack (API + web production build).
 * E2E_BASE_URL defaults to the local web server; E2E_BROWSER_CHANNEL lets a developer use an
 * installed browser (e.g. "msedge") instead of Playwright's downloaded Chromium.
 */
const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
const channel = process.env.E2E_BROWSER_CHANNEL || undefined;

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  // Every worker runs a full browser against one local stack; more than this starves the servers.
  workers: process.env.CI ? 2 : 6,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: { baseURL, locale: 'tr-TR', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel } },
    { name: 'mobile', use: { ...devices['Pixel 7'], channel }, grep: /@mobile/ },
  ],
});
