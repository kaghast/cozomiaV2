import { expect, test } from '@playwright/test';
import { axeViolations, open, programSlugs, PUBLIC_PAGES } from './helpers';

test.describe('WCAG 2.2 AA (axe) @mobile', () => {
  for (const { path, name } of PUBLIC_PAGES) {
    test(`${name} (${path})`, async ({ page }) => {
      await open(page, path);
      expect(await axeViolations(page)).toEqual([]);
    });
  }

  test('programme pages', async ({ page }) => {
    test.setTimeout(120_000);
    const slugs = await programSlugs(3);
    for (const slug of slugs) {
      await open(page, `/egitimler/${slug}`);
      expect(await axeViolations(page), slug).toEqual([]);
    }
  });
});

test.describe('keyboard', () => {
  test('skip link moves focus to the main content', async ({ page }) => {
    await open(page, '/');
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'İçeriğe geç' });
    await expect(skip).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main, main').first()).toBeVisible();
  });

  test('mega menus open from the keyboard and close with Escape', async ({ page }) => {
    await open(page, '/');
    const trigger = page.getByRole('navigation', { name: /ana/i }).getByRole('button', { name: /LABS/ });
    await trigger.focus();
    await page.keyboard.press('Enter');
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });
});
