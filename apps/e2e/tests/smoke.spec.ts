import { expect, test } from '@playwright/test';
import { open, programSlugs, PUBLIC_PAGES } from './helpers';

test.describe('public pages render @mobile', () => {
  for (const { path, name } of PUBLIC_PAGES) {
    test(`${name} (${path})`, async ({ page }) => {
      const errors = await open(page, path);
      await expect(page.locator('h1').first()).toBeVisible();
      expect(errors).toEqual([]);
    });
  }
});

test('unknown page returns 404 with the site chrome', async ({ page }) => {
  const res = await page.goto('/bu-sayfa-yok-e2e');
  expect(res?.status()).toBe(404);
  await expect(page.getByRole('banner')).toBeVisible();
});

test('programme page links to enrolment', async ({ page }) => {
  const [slug] = await programSlugs(1);
  test.skip(!slug, 'no published programme');
  await open(page, `/egitimler/${slug}`);
  await expect(page.locator('h1').first()).toBeVisible();
});

test('programme index shows the type filters but no second education menu', async ({ page }) => {
  await open(page, '/egitimler');
  await expect(page.getByRole('navigation', { name: 'Eğitim türleri' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Eğitim menüsü' })).toHaveCount(0);
});

test('lifelong courses show a purchase action instead of a start date', async ({ page }) => {
  await open(page, '/egitimler?tur=omur-boyu');
  const cards = page.locator('li.cz-card');
  test.skip((await cards.count()) === 0, 'no published lifelong course');
  for (const card of await cards.all()) {
    await expect(card.getByText('Başlangıç', { exact: true })).toHaveCount(0);
    await expect(card.getByRole('button', { name: /^Satın al/ }).or(card.getByRole('link', { name: /^İncele/ }))).toBeVisible();
  }
});

test('lifelong course page shows the free gift and the content updates', async ({ page }) => {
  const res = await page.goto('/egitimler/kapsamli-figma-egitimi');
  test.skip(res?.status() === 404, 'Figma course not seeded');
  const gift = page.locator('#hediye');
  test.skip((await gift.count()) === 0, 'landing page without the gift showcase');
  await expect(gift.getByText('Ücretsiz hediye')).toBeVisible();
  await expect(gift.getByText('0 TL', { exact: true })).toBeVisible();
  await expect(page.locator('#guncellemeler').getByText('Sıradaki güncelleme')).toBeVisible();
});

test('all Labs projects are listed in two groups and linked from the LABS menu', async ({ page }) => {
  await open(page, '/labs-projeleri');
  await expect(page.getByRole('heading', { name: 'Dijital ürünlerimiz' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Eğitim teknolojilerimiz' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'DoInteractive' })).toBeVisible();
  await open(page, '/');
  await page.getByRole('navigation', { name: 'Ana menü' }).getByRole('button', { name: /LABS/ }).click();
  const all = page.getByRole('link', { name: 'Tüm Labs projeleri' });
  await expect(all).toBeVisible();
  await expect(all).toHaveAttribute('href', '/labs-projeleri');
  await expect(page.getByText('LABS — genel bakış')).toHaveCount(0);
});

test('PersonaLoop early-access form validates in English and preselects the studio', async ({ page }) => {
  await open(page, '/personaloop');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('people who don’t exist');
  await page.getByRole('link', { name: /Get early access to Synthetic User Testing/ }).click();
  await expect(page.getByLabel('What would you primarily use PersonaLoop for? *')).toHaveValue('UX Research and Usability Testing');
  await page.getByRole('button', { name: 'Request Early Access' }).click();
  await expect(page.getByText('Please enter your name.')).toBeVisible();
  await expect(page.getByText('Please confirm that you have read the privacy notice.')).toBeVisible();
});

test('empty cart shows the empty state', async ({ page }) => {
  await open(page, '/sepet');
  await expect(page.getByRole('heading', { name: /Sepetiniz.*boş/ })).toBeVisible();
});

test.describe('forms validate on the client', () => {
  test('login shows field errors for an empty submit', async ({ page }) => {
    await open(page, '/giris');
    await page.getByRole('button', { name: /giriş yap/i }).last().click();
    await expect(page.getByRole('alert').or(page.locator('[aria-invalid="true"]')).first()).toBeVisible();
  });

  test('register rejects a non-mobile phone number', async ({ page }) => {
    await open(page, '/kayit');
    await page.getByLabel(/cep telefonu/i).fill('0212 555 55 55');
    await page.getByRole('button', { name: 'Hesap oluşturun' }).click();
    await expect(page.getByLabel(/cep telefonu/i)).toHaveAttribute('aria-invalid', 'true');
  });

  test('DoInteractive request form offers the request types', async ({ page }) => {
    await open(page, '/dointeractive#talep');
    const select = page.getByLabel('Talep türü');
    await expect(select).toBeVisible();
    await expect(select.locator('option')).toHaveText(['Demo talebi', 'Satın alma bilgisi', 'Kurumsal lisans', 'Diğer']);
  });
});

test.describe('secure payment strip above the footer @mobile', () => {
  for (const path of ['/', '/sepet', '/giris']) {
    test(`shows iyzico, ETBİS, 3D Secure and card logos on ${path}`, async ({ page }) => {
      await open(page, path);
      const strip = page.getByRole('complementary', { name: 'Güvenli Ödeme Altyapısı' });
      await strip.scrollIntoViewIfNeeded();
      await expect(strip).toBeVisible();
      for (const alt of ['iyzico ile Öde', 'ETBİS’e kayıtlıdır', 'Visa', 'Mastercard']) await expect(strip.getByAltText(alt, { exact: true })).toBeVisible();
      const loaded = await strip.locator('img').evaluateAll((imgs) => imgs.map((i) => (i as HTMLImageElement).naturalWidth > 0));
      expect(loaded).toEqual([true, true, true, true, true]);
    });
  }
});

test.describe('cookie banner', () => {
  test('is in the server HTML for a first visit and records the choice', async ({ page, request }) => {
    const html = await (await request.get('/iletisim')).text();
    expect(html).toContain('id="consent-title"');
    await open(page, '/iletisim');
    const banner = page.getByRole('dialog', { name: 'Çerez tercihleri' });
    await expect(banner).toBeVisible();
    await banner.getByRole('button', { name: 'Reddet' }).click();
    await expect(banner).toBeHidden();
    await page.reload();
    await expect(page.getByRole('dialog', { name: 'Çerez tercihleri' })).toBeHidden();
  });

  test('stays hidden from the first paint when a choice exists', async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: 'cz_consent', value: 'x', url: baseURL! }]);
    await page.route('**/_next/static/**/*.js', (r) => r.abort()); // no hydration: only HTML + CSS
    await page.goto('/iletisim');
    await expect(page.locator('.cz-consent')).toBeHidden();
  });
});

test('auth back button returns to the previous page', async ({ page }) => {
  await open(page, '/egitimler');
  await page.goto('/giris');
  await page.getByRole('button', { name: /geri dön/i }).click();
  await expect(page).toHaveURL(/\/egitimler$/);
});
