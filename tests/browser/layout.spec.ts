/** Every screen fits a 320 pt phone and 130% text without sideways scrolling or cut-off controls. */
import type { Page } from '@playwright/test';
import { seedDemoHistory } from '../support/demo-history.ts';
import { settingsSaved, signIn, uniqueEmail, wait } from '../support/fluent.ts';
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

/** Whether a tap at the centre and near both ends of the control lands on it, inside the visible screen */
async function tappable(page: Page, selector: string): Promise<boolean> {
  return page.evaluate((sel) => {
    const el = document.querySelector<HTMLElement>(sel);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    if (r.bottom > innerHeight || r.top < 0) return false;
    const y = r.top + r.height / 2;
    return [r.left + 6, r.left + r.width / 2, r.right - 6].every((x) => el.contains(document.elementFromPoint(x, y)));
  }, selector);
}

test(
  'a long expression on a short phone keeps Show meaning, the meaning, both ratings and Hide card within reach (R14)',
  { tag: '@regression' },
  async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await signIn(page, uniqueEmail('layout-long'));
    await page.goto('/library/new');
    await page.fill('#term', 'you can lead a horse to water but you can’t make it drink');
    await page.getByText('Add a meaning').click();
    await page
      .locator('textarea')
      .first()
      .fill('You can give someone an opportunity, but you cannot force them to take it, however good it is for them.');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.waitForURL(/\/library\/u-/);
    await page.goto('/');
    await expect(page.locator('article.card .hero')).toContainText('lead a horse');
    for (const control of ['button.show', 'button.hide']) expect(await tappable(page, control), control).toBe(true);
    await page.click('button.show');
    await expect(page.locator('article.card .meaning')).toBeAttached();
    await page.waitForFunction(() => !document.querySelector('.front-copy'));
    for (const control of ['button.rating-left', 'button.rating-right', 'button.hide'])
      expect(await tappable(page, control), control).toBe(true);
    // The meaning can be brought into view inside the card, above the ratings
    await page.locator('article.card .meaning').scrollIntoViewIfNeeded();
    const meaning = (await page.locator('article.card .meaning').boundingBox())!;
    const foot = (await page.locator('article.card .foot').boundingBox())!;
    expect(meaning.y).toBeLessThan(foot.y);
    expect(meaning.y).toBeGreaterThanOrEqual(0);
  }
);

for (const width of [320, 390])
  test(`at ${width} pt both ratings keep their names on one line in every language`, async ({ learner: { page } }) => {
    await page.setViewportSize({ width, height: 700 });
    for (const [name, code] of [
      ['English', 'en'],
      ['Português', 'pt-BR'],
      ['Español', 'es'],
      ['Français', 'fr']
    ] as const) {
      await page.goto('/settings/interface');
      await page.getByRole('radio', { name, exact: true }).click();
      await settingsSaved(page, { interface: code });
      await page.goto('/');
      await page.click('button.show');
      await page.waitForFunction(() => !document.querySelector('.front-copy'));
      const names = await page.locator('.rating .rating-name').evaluateAll((els) =>
        els.map((el) => {
          const lineHeight = parseFloat(getComputedStyle(el).lineHeight);
          return {
            text: el.textContent,
            whole: el.scrollWidth <= el.clientWidth,
            oneLine: el.getBoundingClientRect().height < lineHeight * 1.5,
            sizePx: parseFloat(getComputedStyle(el).fontSize)
          };
        })
      );
      expect(names, code).toHaveLength(2);
      for (const n of names) {
        expect(n.whole && n.oneLine, `${code} "${n.text}"`).toBe(true);
        // Never smaller than 80% of the 20 px names, so they stay easy to read
        expect(n.sizePx, `${code} "${n.text}"`).toBeGreaterThanOrEqual(16);
      }
      // Both names share one size
      expect(new Set(names.map((n) => n.sizePx)).size, code).toBe(1);
    }
  });
