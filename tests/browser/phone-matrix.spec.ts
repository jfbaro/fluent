import { SECTIONS, sectionTitle } from '../../apps/admin/src/lib/sections.ts';
import { offlineReady, cardAtRest, screenSettled, useInterface, TAB_PATHS, LANGUAGES } from '../support/fluent.ts';
import { screenLoaded } from '../support/screen-loaded.ts';
import { test, expect } from './fixtures.ts';
import type { Page } from '@playwright/test';

const PHONES = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 440, height: 956 }
];

async function checkScreen(page: Page, scheme: string) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const result = await page.evaluate(() => ({
    theme: getComputedStyle(document.documentElement).colorScheme,
    overflow: document.documentElement.scrollWidth > innerWidth
  }));
  expect(result).toEqual({ theme: scheme, overflow: false });
}

for (const scheme of ['light', 'dark'] as const) {
  for (const [name, lang] of LANGUAGES) {
    test(`offline tabs in ${lang}, ${scheme}, at all phone widths`, async ({ learner: { page } }) => {
      await cardAtRest(page);
      await page.emulateMedia({ colorScheme: scheme });
      if (lang !== 'en') await useInterface(page, name, lang);
      await offlineReady(page);
      await page.context().setOffline(true);
      await page.goto('/');
      await expect(page.locator('article.card')).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      for (const size of PHONES) {
        await page.setViewportSize(size);
        for (const path of Object.values(TAB_PATHS)) {
          await test.step(`${size.width} pt · ${path}`, async () => {
            const tab = page.locator(`nav.tabs a[href="${path}"]`);
            await tab.click();
            await expect(tab).toHaveAttribute('aria-current', 'page');
            await screenSettled(page);
            await expect(page.locator('html')).toHaveAttribute('lang', lang);
            await expect(page.locator('.screen').last()).toBeVisible();
            await screenLoaded(page);
            await expect(tab).toHaveAccessibleName(/\S/);
            await checkScreen(page, scheme);
            const small = await page
              .locator('nav.tabs a')
              .evaluateAll((links) =>
                links.filter((a) => a.clientWidth < 44 || a.clientHeight < 44).map((a) => a.textContent)
              );
            expect(small).toEqual([]);
          });
        }
      }
    });
  }
  test(`all Admin sections, ${scheme}, at all phone widths`, async ({ admin: { page } }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.reload();
    const navigation = page.getByRole('navigation', { name: 'Sections' });
    for (const { id, label } of SECTIONS) {
      await navigation.getByRole('button', { name: label, exact: true }).click();
      await expect(page).toHaveTitle(sectionTitle(id));
      await screenLoaded(page);
      for (const size of PHONES) {
        await page.setViewportSize(size);
        await test.step(`${size.width} pt · ${label}`, async () => {
          await checkScreen(page, scheme);
          await expect(page.locator('.main .page-title')).toBeVisible();
          await page.evaluate(async () => {
            document.documentElement.style.fontSize = '32px';
            for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
          });
          await checkScreen(page, scheme);
          await expect(navigation.locator('[aria-current]')).toBeInViewport({ ratio: 1 });
          await page.evaluate(() => document.documentElement.style.removeProperty('font-size'));
        });
      }
    }
  });
}
