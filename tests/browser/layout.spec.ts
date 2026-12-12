/** Every screen fits a 320 pt phone and 130% text without sideways scrolling or cut-off controls. */
import type { Page } from '@playwright/test';
import { seedDemoHistory } from '../support/demo-history.ts';
import { signIn, uniqueEmail, wait } from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

const SCREENS = [
  '/',
  '/library',
  '/library/new',
  '/progress',
  '/settings',
  '/settings/pronunciation',
  '/settings/downloads',
  '/settings/account',
  '/settings/appearance',
  '/settings/explanations',
  '/settings/swipe-guide',
  '/settings/advanced'
];

/** Elements that reach past the screen edge, other than the swipe labels that wait off the card */
async function overflowing(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    if (document.scrollingElement!.scrollWidth > innerWidth + 1)
      out.push(`page scrolls sideways (${document.scrollingElement!.scrollWidth} > ${innerWidth})`);
    for (const el of document.querySelectorAll<HTMLElement>(
      '.screen button, .screen a, .screen input, .screen p, .screen h1, .screen h2, .screen .value, .screen .term'
    )) {
      if (el.closest('.label, .layer.under, [inert]')) continue;
      const r = el.getBoundingClientRect();
      if (r.width && (r.right > innerWidth + 1 || r.left < -1))
        out.push(
          `${el.tagName.toLowerCase()}.${[...el.classList].join('.')} "${el.textContent?.trim().slice(0, 30)}" ${Math.round(r.left)}..${Math.round(r.right)}`
        );
    }
    return out;
  });
}

for (const [label, width, zoom, regression] of [
  ['320 pt', 320, 1, ''],
  ['130% text', 390, 1.3, ' (R4)']
] as const) {
  test(`every screen fits at ${label}${regression}`, regression ? { tag: '@regression' } : {}, async ({ page }) => {
    await page.setViewportSize({ width, height: 640 });
    await signIn(page, uniqueEmail(`layout-${width}`));
    await seedDemoHistory(page);
    for (const path of SCREENS) {
      await page.goto(path);
      await page.waitForSelector('.screen');
      if (zoom !== 1) await page.evaluate((z) => (document.documentElement.style.zoom = String(z)), zoom);
      await wait(350);
      if (path === '/') {
        await page.click('button.show');
        await wait(300);
      }
      expect(await overflowing(page), path).toEqual([]);
    }
  });
}
