/** The phone sizes every screen has to fit, and the check that it does */
import { expect, type Page } from '@playwright/test';

export const PHONES = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 440, height: 956 }
];

/** The page wears this look and nothing makes it wider than the phone */
export async function checkScreen(page: Page, scheme: string): Promise<void> {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const result = await page.evaluate(() => ({
    theme: getComputedStyle(document.documentElement).colorScheme,
    overflow: document.documentElement.scrollWidth > innerWidth
  }));
  expect(result).toEqual({ theme: scheme, overflow: false });
}

/** One section of the admin, at normal and at double type */
export async function checkAdminSection(page: Page, scheme: string): Promise<void> {
  await checkScreen(page, scheme);
  await expect(page.locator('.main .page-title')).toBeVisible();
  await page.evaluate(async () => {
    document.documentElement.style.fontSize = '32px';
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
  });
  await checkScreen(page, scheme);
  await expect(page.getByRole('navigation', { name: 'Sections' }).locator('[aria-current]')).toBeInViewport({
    ratio: 1
  });
  await page.evaluate(() => document.documentElement.style.removeProperty('font-size'));
}
