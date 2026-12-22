/**
 * Studying (requirements: Study, Gestures, Scheduling; decisions 0059 and 0070): a tap turns the card either way, left
 * and right rate Missed it or Knew it from either face (decision 0096: Missed it rates from the front too),
 * up is Mastered, down and Hide card hide on both faces, Undo, the keyboard, the count, the cards that come
 * back and the end states; new cards at the learner's level (decision 0082).
 */
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { catalogFile, fixtureCatalogEnv } from '../../tools/catalog/catalog-file.mjs';
import { seedDemoHistory } from '../support/demo-history.ts';
import {
  accountRecords,
  addExpression,
  coverCatalog,
  askToHide,
  cardAtRest,
  comeBackAfter,
  finishSession,
  gradeCatalog,
  heroText,
  linesIn,
  localCount,
  offlineReady,
  openTab,
  planOnly,
  ROOT,
  runFromAfternoon,
  screenSettled,
  settingsSaved,
  settled,
  showMeaning,
  shownLines,
  signIn,
  swipeCard,
  tabLink,
  todaysPlan,
  turnOnTranslationAssistance,
  uniqueEmail,
  useInterface,
  wait,
  WHOLE_IPHONE_15,
  type Graded
} from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

/** The plan at the top (0426): what it says, as a screen reader reads it */
const plan = (page: Page) => page.locator('button.count');
/** Expects the plan to count `done` of `total` cards of today's plan */
const expectCount = (page: Page, done: number, total: number, message?: string) =>
  expect(plan(page), message).toHaveAccessibleName(
    done === total
      ? new RegExp(`^Today’s plan is done\\. ${done} cards today`)
      : new RegExp(`^Today’s plan: ${done} of ${total} cards`)
  );
/** How many missed cards come back today, as the plan says, or '' when none */
const comingBack = async (page: Page) =>
  /Coming back today: (\d+)/.exec((await plan(page).getAttribute('aria-label')) ?? '')?.[1] ?? '';
// Measure the rendered line, including its motion after a rating and Undo.
const filled = (page: Page) =>
  page
    .locator('.count .bar span')
    .evaluate((line) => line.getBoundingClientRect().width / line.parentElement!.getBoundingClientRect().width);
/** A new card ignores input for a moment after it arrives, so a rating never lands under a finger still moving */
const settle = () => wait(600);
const toast = (page: Page) => page.locator('.toast');

/** A rating as the phone saves it (apps/learner/src/lib/storage/db.ts) */
interface SavedReview {
  cardId: string;
  grade: number;
  early: boolean;
  before: unknown;
}

/** The grades saved on the phone, oldest first */
const savedGrades = async (page: Page) => (await accountRecords<SavedReview>(page, 'reviews')).map((r) => r.grade);

/** The expression on screen, or '' while no card is (All done), without waiting for one */
const termOnScreen = async (page: Page) =>
  (await page.locator('article.card .hero').allTextContents())[0]?.trim() ?? '';

/** Shows each card's meaning and rates it with a key, one card per key, each time waiting for what comes next */
async function rateWithKeys(page: Page, keys: string[]): Promise<void> {
  for (const key of keys) {
    const term = await heroText(page);
    await showMeaning(page);
    await page.keyboard.press(key);
    await expect.poll(() => termOnScreen(page)).not.toBe(term);
    await settle();
  }
}

/** Refuse only the tested write. Sync may open the same stores before the learner taps (R307). */
async function refuseWrites(
  page: Page,
  store: 'cards' | 'reviews',
  operation: 'add' | 'put' | 'delete',
  times?: number
) {
  await page.evaluate(
    ({ store, operation, times }) => {
      let left = times ?? Number.POSITIVE_INFINITY;
      const original = IDBObjectStore.prototype[operation];
      Object.defineProperty(IDBObjectStore.prototype, operation, {
        value(this: IDBObjectStore, ...args: unknown[]) {
          if (this.name === store && left > 0) {
            left--;
            throw new DOMException('Disk full', 'QuotaExceededError');
          }
          return Reflect.apply(original, this, args);
        }
      });
    },
    { store, operation, times }
  );
}

/** The app logs a refused write on purpose: those lines are not errors of the test */
const allowDiskFull = (consoleErrors: string[]) =>
  consoleErrors.splice(0, consoleErrors.length, ...consoleErrors.filter((e) => !e.includes('Disk full')));

/** Changes the daily limit the way a learner does: Settings, Study, New cards per day, choose, then the Study tab */
async function setNewCardsPerDay(page: Page, n: number): Promise<void> {
  await openTab(page, 'Settings');
  await page.locator('.row', { hasText: 'Study' }).first().click();
  await page.waitForURL('**/settings/study');
  await page.locator('.row', { hasText: 'New cards per day' }).click();
  await page.waitForURL('**/settings/new-cards');
  await page.getByRole('radio', { name: n === 0 ? '0 · Reviews only' : String(n), exact: true }).click();
  await expect(
    page.getByRole('radio', { name: n === 0 ? '0 · Reviews only' : String(n), exact: true })
  ).toHaveAttribute('aria-checked', 'true');
  await screenSettled(page);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.waitForURL('**/settings/study');
  await screenSettled(page);
  await openTab(page, 'Study');
  await page.waitForSelector('article.card');
}

/** Whether the expression's heading takes no room on screen: on the back only a screen reader reads it */
const heroOutOfSight = (page: Page) =>
  page.locator('article.card .hero').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return r.width <= 1 && r.height <= 1;
  });

/** A finger on the centre of `selector`, dragged in twelve steps (Chrome DevTools touch input) */
async function touchSwipe(page: Page, selector: string, dx: number, dy = 0, reduced = false): Promise<void> {
  const box = (await page.locator(selector).boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', step: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x: x + (dx * step) / 12, y: y + (dy * step) / 12 }]
    });
  await touch('touchStart', 0);
  for (let i = 1; i <= 12; i++) {
    await touch('touchMove', i);
    await wait(16);
  }
  // The card itself follows the finger, by its own transform. Nothing around it scrolls (R480).
  const held = () =>
    page.locator('article.card').evaluate((el) => {
      const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
      let scrolled = 0;
      for (let up = el.parentElement; up; up = up.parentElement) scrolled += Math.abs(up.scrollLeft);
      return { x: Math.round(m.m41), y: Math.round(m.m42), faded: Number(getComputedStyle(el).opacity) < 1, scrolled };
    });
  const expected = reduced ? { x: 0, y: 0, faded: true } : { x: dy ? 0 : dx, y: dy, faded: false };
  await expect.poll(held, 'the card is under the finger').toEqual({ ...expected, scrolled: 0 });
  await touch('touchEnd', 12);
}

test.describe('faces', () => {
  test('Usage gives the tone of an expression offline and leaves the learner on the same answer', async ({
    learner: { page },
    context
  }) => {
    await turnOnTranslationAssistance(page);
    await offlineReady(page);
    await planOnly(page, 'en-d11e4750b6ffe034', 'en-6b9e4de636db3a98');
    await context.setOffline(true);
    await page.goto('/');
    await expect(page.locator('article.card .hero')).toHaveText('with the greatest respect');
    const usage = page.getByRole('button', { name: 'Usage', exact: true });
    await expect(usage).toHaveCount(0);
    await showMeaning(page);
    await usage.focus();
    await page.keyboard.press('Enter');
    const sheet = page.getByRole('dialog', { name: 'Usage' });
    await expect(sheet.getByText(/signals strong disagreement/)).toHaveAttribute('lang', 'en');
    await page.keyboard.press('2');
    await page.keyboard.press('h');
    await page.keyboard.press('t');
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(usage).toBeFocused();
    expect(await savedGrades(page)).toEqual([]);
    await expect(page.getByRole('button', { name: 'Translate', exact: true })).toBeVisible();
    await page.keyboard.press('t');
    const translation = page.locator('.in-translation .tr-example');
    await expect(translation).toBeVisible();
    await usage.tap();
    await sheet.getByRole('button', { name: 'Close' }).tap();
    await expect(sheet).toHaveCount(0);
    await expect(translation).toBeVisible();
    await page.keyboard.press('2');
    await expect(page.locator('article.card .hero')).toHaveText('be in the throes of');
    await showMeaning(page);
    await expect(usage).toHaveCount(0);
    expect(await savedGrades(page)).toEqual([3]);
  });

  test('a private note never appears as usage on a study card', async ({ learner: { page } }) => {
    await offlineReady(page);
    await page.context().setOffline(true);
    const note = 'Rehearse before the committee';
    await addExpression(page, 'bring the team in early', 'Involve the team at the start', { note });
    await expect(page.getByText(note)).toBeVisible();
    await page.goto('/');
    await expect(page.locator('article.card .hero')).toHaveText('bring the team in early');
    await showMeaning(page);
    await expect(page.getByRole('button', { name: 'Usage', exact: true })).toHaveCount(0);
    await expect(page.getByText(note)).toHaveCount(0);
    expect(await savedGrades(page)).toEqual([]);
  });

  test('the four actions are aligned: names of up and down on the card’s middle line, two equal buttons, equal space above and below them (decision 0130)', async ({
    learner: { page }
  }) => {
    await cardAtRest(page);
    await cardAtRest(page);
    for (const [width, height] of [
      [390, 844],
      [320, 568]
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto('/');
      await cardAtRest(page);
      const box = async (selector: string) => (await page.locator(`article.card ${selector}`).boundingBox())!;
      const card = await box('');
      const upName = await box('.slot-up .swipe-name');
      const downName = await box('.slot-down .swipe-name');
      const up = await box('.slot-up');
      const down = await box('.slot-down');
      const left = await box('.rating-left');
      const right = await box('.rating-right');
      const middle = card.x + card.width / 2;
      const where = `${width} pt`;
      expect(Math.abs(upName.x + upName.width / 2 - middle), `${where}: up on the middle line`).toBeLessThan(1);
      expect(Math.abs(downName.x + downName.width / 2 - middle), `${where}: down on the middle line`).toBeLessThan(1);
      expect(Math.abs(left.width - right.width), `${where}: equal buttons`).toBeLessThan(1);
      expect(Math.abs(left.y - right.y), `${where}: buttons on one row`).toBeLessThan(1);
      expect(
        Math.abs(left.x + left.width / 2 + (right.x + right.width / 2) - 2 * middle),
        `${where}: the buttons are centred on the card`
      ).toBeLessThan(1);
      const above = left.y - (up.y + up.height);
      const below = down.y - (left.y + left.height);
      expect(Math.abs(above - below), `${where}: equal space above and below the buttons`).toBeLessThan(1);
    }
  });

  test('the front shows the expression, its player, both ratings, Mastered, Hide card and the plan count @smoke', async ({
    learner: { page }
  }) => {
    await expect(page.locator('article.card')).toHaveAttribute('data-face', 'question');
    await expect(page.locator('article.card .hero')).not.toBeEmpty();
    expect(await heroOutOfSight(page)).toBe(false);
    await expect(page.getByRole('button', { name: 'Play pronunciation' })).toBeVisible();
    await expect(page.locator('article.card button.rating')).toHaveText(['Missed it', 'Knew it']);
    await expect(page.getByRole('button', { name: 'Mastered' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mastered' })).toHaveAttribute('aria-keyshortcuts', '3');
    await expect(page.getByRole('button', { name: 'Hide card' })).toBeVisible();
    // A tap on the card turns it; the keyboard and screen readers have a button that does the same
    await expect(page.getByRole('button', { name: 'Show meaning' })).toHaveCount(1);
    await expectCount(page, 0, 10);
    await expect(page.locator('article.card .meaning')).toHaveCount(0);
  });

  test('a tap turns the card to its back: meaning, example with the expression in bold and the same buttons, with no heading for the expression @smoke @C-STUDY-01', async ({
    learner: { page }
  }) => {
    const term = await heroText(page);
    await showMeaning(page);
    await expect(page.locator('article.card')).toHaveAttribute('data-face', 'answer');
    await expect(page.locator('article.card .example')).toBeVisible();
    await expect(page.locator('article.card .example strong')).not.toBeEmpty();
    await expect(page.getByRole('button', { name: 'Play meaning' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Play example' })).toBeVisible();
    // In English, Translate waits for Translation assistance (decision 0118)
    await expect(page.getByRole('button', { name: 'Translate' })).toHaveCount(0);
    await expect(page.locator('article.card button.rating')).toHaveText(['Missed it', 'Knew it']);
    await expect(page.locator('article.card button.rating-left')).toHaveAttribute('aria-keyshortcuts', '1');
    await expect(page.locator('article.card button.rating-right')).toHaveAttribute('aria-keyshortcuts', '2');
    await expect(page.getByRole('button', { name: 'Mastered' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Hide card' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Show expression' })).toHaveCount(1);
    await expect(page.getByRole('button', { name: /^Review/ })).toHaveCount(0);
    expect(await heroOutOfSight(page), 'the back leaves the expression to the front').toBe(true);
    expect(await heroText(page), 'a screen reader still hears which card it is').toBe(term);
    await expect(plan(page)).toHaveAttribute('aria-label', /^Today’s plan: 0 of \d+ cards/);
  });

  test(
    'Hide card shows its swipe as the other gestures do: the down arrow on its button, its drag label and what it did, in the type of Mastered, under it, in every language (R99)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await cardAtRest(page);
      // The arrow of each swipe, as the Swipe guide draws it: left, right, up, down
      await page.goto('/settings/swipe-guide');
      await expect(page.locator('.rows .arrow svg')).toHaveCount(4);
      const arrows = await page.locator('.rows .arrow svg').evaluateAll((svgs) => svgs.map((s) => s.innerHTML));
      const [up, down] = arrows.slice(2);
      expect(down, 'up and down have their own arrows').not.toBe(up);
      const svgOf = (selector: string) => page.locator(selector).locator('svg').first().innerHTML();
      const look = (selector: string) =>
        page.locator(selector).evaluate((el) => {
          const s = getComputedStyle(el);
          return { color: s.color, size: s.fontSize, weight: s.fontWeight };
        });
      for (const [language, code] of [
        ['Español', 'es'],
        ['Français', 'fr'],
        ['Português', 'pt-BR'],
        ['English', 'en']
      ] as const) {
        await useInterface(page, language, code);
        await page.goto('/');
        await cardAtRest(page);
        for (const face of ['front', 'back'] as const) {
          if (face === 'back') await showMeaning(page);
          const where = `${code}, ${face}`;
          expect(await svgOf('article.card button.slot-up'), `${where}: Mastered shows the up arrow`).toBe(up);
          expect(await svgOf('article.card button.slot-down'), `${where}: Hide card shows the down arrow`).toBe(down);
          const [upLook, downLook] = [
            await look('article.card button.slot-up'),
            await look('article.card button.slot-down')
          ];
          expect({ size: downLook.size, weight: downLook.weight }, `${where}: one size and weight for both`).toEqual({
            size: upLook.size,
            weight: upLook.weight
          });
          // They stand where their swipes go: up above the two buttons, down below them (decision 0130)
          const upBox = (await page.locator('article.card button.slot-up').boundingBox())!;
          const downBox = (await page.locator('article.card button.slot-down').boundingBox())!;
          const left = (await page.locator('article.card button.rating-left').boundingBox())!;
          expect(left.y, `${where}: Mastered above the buttons`).toBeGreaterThanOrEqual(upBox.y + upBox.height - 1);
          expect(downBox.y, `${where}: Hide card below the buttons`).toBeGreaterThanOrEqual(left.y + left.height - 1);
        }
      }
      // A drag down names Hide card with the down arrow, as a drag up names Mastered with the up arrow
      // Up and down belong to the text when it scrolls (0059). Use the installed phone as in R90.
      await page.setViewportSize(WHOLE_IPHONE_15);
      await page.goto('/');
      await cardAtRest(page);
      await expect(page.locator('article.card')).not.toHaveClass(/text-scrolls/);
      const box = (await page.locator('article.card').boundingBox())!;
      const x = box.x + box.width / 2;
      const y = box.y + box.height * 0.3;
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (let i = 1; i <= 12; i++) await page.mouse.move(x, y + i * 22);
      await expect(page.locator('article.card')).toHaveAttribute('data-swipe', 'down');
      expect(await svgOf('article.card .label-down'), 'the drag label shows the down arrow').toBe(down);
      expect(await svgOf('article.card .label-up'), 'the drag label up shows the up arrow').toBe(up);
      await page.mouse.up();
      await page.locator('dialog[open]').getByRole('button', { name: 'Hide card' }).click();
      // What it did rises from where the card went, with the arrow of its swipe, as a rating's does
      const result = page.locator('.results .result[data-action="hide"]');
      await expect(result).toHaveCount(1);
      expect(await result.locator('svg').innerHTML(), 'Card hidden shows the down arrow').toBe(down);
    }
  );

  test(
    'a three-line expression in a Safari tab gives a downward drag to the card when only padding would scroll (R412)',
    { tag: '@regression' },
    async ({ learner: { page }, browserName }) => {
      await cardAtRest(page);
      await planOnly(page, 'en-c2adb87967270496');
      // The visible page on a 393 pt iPhone with both Safari bars open.
      await page.setViewportSize({ width: 393, height: 663 });
      await page.goto('/');
      const card = page.locator('article.card');
      await expect(card.locator('.hero')).toHaveText('the law of diminishing returns');
      await cardAtRest(page);
      const area = card.locator('.reading');
      await expect
        .poll(() => area.evaluate((el) => el.scrollHeight - el.clientHeight), { timeout: 2000 })
        .toBeLessThanOrEqual(1);
      await expect(card).not.toHaveClass(/text-scrolls/);
      const play = (await card.locator('.audio').boundingBox())!;
      const actions = (await card.locator('.pad').boundingBox())!;
      expect(play.y + play.height).toBeLessThan(actions.y);
      if (browserName === 'chromium') await touchSwipe(page, 'article.card .hero', 0, 200);
      else await swipeCard(page, 0, 200);
      const sheet = page.locator('dialog[open]');
      await expect(sheet.getByRole('button', { name: 'Hide card' })).toBeVisible();
      await sheet.getByRole('button', { name: 'Cancel' }).click();
      expect(await savedGrades(page)).toEqual([]);
    }
  );

  test(
    'a long front keeps the downward drag for reading until it fits (R303)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await cardAtRest(page);
      await planOnly(page, 'en-94e8e0d63793da01');
      await page.setViewportSize({ width: 320, height: 568 });
      await page.goto('/');
      const card = page.locator('article.card');
      await expect(card.locator('.hero')).toHaveText('leave something to be desired');
      await expect(card).toHaveClass(/text-scrolls/);
      await swipeCard(page, 0, 220);
      await expect(page.locator('dialog[open]')).toHaveCount(0);
      await page.setViewportSize(WHOLE_IPHONE_15);
      await expect(card).not.toHaveClass(/text-scrolls/);
      await swipeCard(page, 0, 220);
      await expect(page.locator('dialog[open]').getByRole('button', { name: 'Hide card' })).toBeVisible();
    }
  );

  test('a tap on the back turns it back to the front, and another tap shows the meaning again, without rating @C-STUDY-01', async ({
    learner: { page }
  }) => {
    const term = await heroText(page);
    await showMeaning(page);
    await cardAtRest(page);
    await page.locator('article.card .meaning').click();
    await expect(page.locator('article.card')).toHaveAttribute('data-face', 'question');
    await expect(page.locator('article.card .meaning')).toHaveCount(0);
    expect(await heroOutOfSight(page)).toBe(false);
    await showMeaning(page);
    expect(await heroText(page)).toBe(term);
    await expect(toast(page)).toHaveCount(0);
    expect(await savedGrades(page)).toEqual([]);
  });

  for (const [from, to] of [
    ['front', 'back'],
    ['back', 'front']
  ] as const) {
    test(`a tap turns the card like a coin (0127) from its ${from} to its ${to}, then leaves one card at rest`, async ({
      learner: { page }
    }) => {
      if (from === 'back') await showMeaning(page);
      await cardAtRest(page);
      await page.locator(from === 'front' ? 'article.card .hero' : 'article.card .meaning').click();
      const turning = await page.locator('article.card').evaluate((el) =>
        el.getAnimations().some((a) => {
          const frames = (a.effect as KeyframeEffect).getKeyframes();
          return frames.some((f) => String(f.transform).includes('rotateY'));
        })
      );
      expect(turning).toBe(true);
      await expect(page.locator('.card-copy')).toHaveCount(1);
      await expect(page.locator('.card-copy')).toHaveAttribute('aria-hidden', 'true');
      await expect(page.locator('.card-copy')).toHaveCount(0);
      await expect(page.locator('article.card')).toHaveCount(1);
      await expect(page.locator('article.card')).toHaveAttribute('data-face', to === 'back' ? 'answer' : 'question');
      await expect
        .poll(() => page.locator('article.card').evaluate((el) => getComputedStyle(el).transform))
        .toBe('none');
    });
  }

  test('a rating key pressed mid-turn lands the turn and rates', async ({ learner: { page } }) => {
    const term = await heroText(page);
    await page.keyboard.press(' ');
    await page.keyboard.press('2');
    await expect(toast(page)).toContainText('Knew it');
    await expect(page.locator('.card-copy')).toHaveCount(0);
    expect(await heroText(page)).not.toBe(term);
  });

  test('a revealed card returns to its question after two minutes away', async ({ learner: { page } }) => {
    await showMeaning(page);
    await comeBackAfter(page, 121_000);
    await expect(page.locator('article.card')).toHaveAttribute('data-face', 'question');
    await expect(page.locator('article.card .meaning')).toHaveCount(0);
  });
});

test.describe('Translation assistance in English (decision 0118)', () => {
  /** Where Translate, Knew it and the card are, which showing a translation must not move */
  const places = async (page: Page) => {
    const place = async (selector: string) => {
      const box = (await page.locator(selector).boundingBox())!;
      return [box.x, box.y, box.height].map(Math.round);
    };
    return {
      translate: await place('article.card button.translate'),
      knewIt: await place('article.card button.rating-right'),
      card: await place('article.card')
    };
  };
  const translate = (page: Page) => page.getByRole('button', { name: 'Translate', exact: true });

  /** Translation assistance on in Portuguese, and the first card's back in sight */
  async function toBack(page: Page): Promise<void> {
    await turnOnTranslationAssistance(page);
    await page.goto('/');
    await cardAtRest(page);
    await showMeaning(page);
  }

  test('Translate shows the meaning and example in Portuguese in place of the English, and the English again, and nothing else on the card moves @smoke @C-STUDY-17', async ({
    learner: { page }
  }) => {
    await turnOnTranslationAssistance(page);
    await page.goto('/');
    await cardAtRest(page);
    const term = await heroText(page);
    await showMeaning(page);
    const english = await shownLines(page);
    expect(english).toEqual(linesIn('en'));
    await expect(page.getByRole('button', { name: 'Play example' })).toBeVisible();
    await translate(page).scrollIntoViewIfNeeded();
    const before = await places(page);

    await translate(page).click();
    await settled(page);
    expect(await shownLines(page)).toEqual(linesIn('pt-BR'));
    await expect(page.getByRole('button', { name: 'Hide translation' })).toBeVisible();
    // The play buttons play English, so they go with it
    await expect(page.getByRole('button', { name: 'Play example' })).toHaveCount(0);
    expect(await places(page), 'nothing on the card moved').toEqual(before);
    await expect(page.locator('article.card')).toHaveAttribute('data-face', 'answer');
    expect(await heroText(page), 'the expression stays in English').toBe(term);

    await page.getByRole('button', { name: 'Hide translation' }).click();
    await settled(page);
    expect(await shownLines(page)).toEqual(english);
    expect(await places(page)).toEqual(before);
    await expect(page.getByRole('button', { name: 'Play example' })).toBeVisible();
  });

  test('every card starts in English: the next card, and the card that Undo brings back @C-STUDY-17', async ({
    learner: { page }
  }) => {
    await turnOnTranslationAssistance(page);
    await page.goto('/');
    await cardAtRest(page);
    const term = await heroText(page);
    await showMeaning(page);
    const english = await shownLines(page);
    await translate(page).click();
    await settled(page);
    expect(await shownLines(page)).toEqual(linesIn('pt-BR'));
    await page.getByRole('button', { name: 'Knew it', exact: true }).click();
    await expect.poll(() => heroText(page)).not.toBe(term);
    await settle();
    await showMeaning(page);
    expect(await shownLines(page)).toEqual(linesIn('en'));
    await expect(translate(page)).toBeVisible();

    await page.keyboard.press('z');
    await expect.poll(() => heroText(page)).toBe(term);
    await cardAtRest(page);
    if ((await page.locator('article.card').getAttribute('data-face')) === 'question') await showMeaning(page);
    expect(await shownLines(page)).toEqual(english);
    await expect(translate(page)).toBeVisible();
  });

  test(
    'Translate responds to a tap or T and dragging from it rates only on release (R472)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await toBack(page);
      const card = page.locator('article.card');
      const term = await heroText(page);
      const button = card.locator('button.translate');
      await button.tap();
      await settled(page);
      await expect(button).toHaveText('Hide translation');
      await expect(card).toHaveAttribute('data-face', 'answer');
      expect(await savedGrades(page)).toEqual([]);

      // Both drags cross the threshold while the finger is still down (0464).
      async function dragFromTranslate() {
        const box = (await button.boundingBox())!;
        const x = box.x + 12;
        const y = box.y + box.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 160, y, { steps: 12 });
        await expect(card).toHaveAttribute('data-swipe', 'right');
        await expect(card).toHaveAttribute('data-armed', 'true');
        await expect(button).toHaveText('Hide translation');
        await expect(card).toHaveAttribute('data-face', 'answer');
        expect(await savedGrades(page)).toEqual([]);
        return { x, y };
      }

      // Returning to Translate before release cancels both the swipe and the tap.
      const { x, y } = await dragFromTranslate();
      await page.mouse.move(x, y, { steps: 12 });
      await page.mouse.up();
      await cardAtRest(page);
      expect(await heroText(page)).toBe(term);
      await expect(card).toHaveAttribute('data-face', 'answer');
      await expect(toast(page)).toHaveCount(0);
      await expect(plan(page)).toHaveAttribute('aria-label', /\b0 of \d+ cards/);
      expect(await savedGrades(page)).toEqual([]);
      await expect(button).toHaveText('Hide translation');
      // The keyboard
      await expect(button).toHaveAttribute('aria-keyshortcuts', 'T');
      await page.keyboard.press('t');
      await expect(button).toHaveText('Translate');
      await page.keyboard.press('T');
      await expect(button).toHaveText('Hide translation');
      await settled(page);

      // Releasing beyond the threshold rates once. Undo restores the same expression in English.
      await dragFromTranslate();
      await page.mouse.up();
      await expect(toast(page)).toContainText('Knew it');
      await expect.poll(() => savedGrades(page)).toEqual([3]);
      await cardAtRest(page);
      expect(await heroText(page)).not.toBe(term);
      await page.keyboard.press('z');
      await expect(card.locator('.hero')).toHaveText(term);
      await cardAtRest(page);
      await expect(card).toHaveAttribute('data-face', 'answer');
      await expect(button).toHaveText('Translate');
      await expect.poll(() => savedGrades(page)).toEqual([]);
    }
  );

  test('a meaning already in the Translate language stays, and only the example changes', async ({
    learner: { page }
  }) => {
    await page.goto('/settings/explanations');
    await page.getByRole('radiogroup', { name: 'Meaning language' }).getByRole('radio', { name: 'Português' }).click();
    await settingsSaved(page, { explanations: 'pt-BR' });
    await toBack(page);
    const [meaning, example] = await shownLines(page);
    expect(meaning).toMatch(/^pt-BR: \S/);
    expect(example).toMatch(/^en: \S/);
    await translate(page).click();
    await settled(page);
    expect(await shownLines(page)).toEqual([meaning, expect.stringMatching(/^pt-BR: \S/)]);
    // The meaning has no recording in Portuguese; the English example's goes with the English
    await expect(page.getByRole('button', { name: /^Play/ })).toHaveCount(0);
  });

  test('Translate works with no network @C-STUDY-17', async ({ learner: { page }, context }) => {
    await turnOnTranslationAssistance(page, 'es');
    await page.goto('/');
    await offlineReady(page);
    await context.setOffline(true);
    await page.reload();
    await page.waitForSelector('article.card .hero', { timeout: 15_000 });
    await cardAtRest(page);
    await showMeaning(page);
    await translate(page).click();
    await settled(page);
    expect(await shownLines(page)).toEqual(linesIn('es'));
    await context.setOffline(false);
  });

  test(
    'Translate always leaves exactly one set of words readable in both directions (R507)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await toBack(page);
      await settled(page);
      const card = page.locator('article.card');
      for (const language of ['pt-BR', 'en'] as const) {
        // Sample the actual CSS transitions, even on a runner that skips a paint in the middle.
        const samples = await card.evaluate(async (node) => {
          const lines = node.querySelector('.lines')!;
          const motions = () =>
            document
              .getAnimations()
              .filter((a) => a instanceof CSSTransition && lines.contains((a.effect as KeyframeEffect).target));
          const started = new Promise<Animation[]>((resolve) => {
            const watch = new MutationObserver(() => {
              watch.disconnect();
              resolve(motions());
            });
            watch.observe(lines, { attributeFilter: ['class'] });
          });
          node.querySelector<HTMLButtonElement>('button.translate')!.click();
          const changes = await started;
          const groups = [...lines.querySelectorAll(':scope > div')].map((group) => [
            ...group.querySelectorAll('.line:not(.kept)')
          ]);
          const scores: number[][] = [];
          for (const change of changes) change.pause();
          for (let ms = 0; ms <= 400; ms += 8) {
            for (const change of changes) change.currentTime = ms;
            scores.push(
              groups.map((group) =>
                Math.min(
                  ...group.map((line) => {
                    const style = getComputedStyle(line);
                    return style.visibility === 'visible' ? Number(style.opacity) : 0;
                  })
                )
              )
            );
          }
          for (const change of changes) change.finish();
          return scores;
        });
        for (const [i, pair] of samples.entries()) {
          expect(
            pair.filter((opacity) => opacity >= 0.8),
            language + ' at ' + i * 8 + ' ms'
          ).toHaveLength(1);
          expect(Math.min(...pair)).toBe(0);
        }
        await settled(page);
        expect(await shownLines(page)).toEqual(linesIn(language));
      }
    }
  );

  test(
    'the translation changes by opacity and transform alone within 400 ms and at once with Reduce Motion (R417)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await toBack(page);
      const lines = page.locator('article.card .lines');
      // The outgoing line finishes in 140 ms, sometimes before the click returns to the test runner.
      const transitions = await lines.evaluateHandle((element) => {
        const captured: { property: string; end: number }[] = [];
        new MutationObserver(() => {
          for (const motion of document.getAnimations()) {
            if (!(motion instanceof CSSTransition) || !element.contains((motion.effect as KeyframeEffect).target))
              continue;
            const timing = motion.effect!.getComputedTiming();
            captured.push({ property: motion.transitionProperty, end: Number(timing.delay) + Number(timing.duration) });
          }
        }).observe(element, { attributeFilter: ['class'] });
        return captured;
      });
      const read = () => transitions.evaluate((items) => items.splice(0));
      await translate(page).click();
      await expect(lines).toHaveClass(/translated/);
      const running = await read();
      expect(new Set(running.map((m) => m.property))).toEqual(new Set(['opacity', 'transform', 'visibility']));
      expect(Math.max(...running.map((m) => m.end))).toBeLessThanOrEqual(400);
      await settled(page);

      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.getByRole('button', { name: 'Hide translation' }).click();
      await expect(lines).not.toHaveClass(/translated/);
      for (const motion of await read()) expect(motion.end, 'no motion with Reduce Motion').toBeLessThanOrEqual(2);
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      expect(await shownLines(page), 'the English two frames later').toEqual(linesIn('en'));
    }
  );

  async function checkFirstMeaning(page: Page) {
    await cardAtRest(page);
    await page.goto('/settings/explanations');
    await page.getByRole('radiogroup', { name: 'Meaning language' }).getByRole('radio', { name: 'Português' }).click();
    await settingsSaved(page, { explanations: 'pt-BR' });
    // Portuguese takes a second to load, as on a slow phone, and the page notes every meaning the back shows
    await page.addInitScript(() => {
      const w = window as unknown as { portugueseLoaded: boolean; meaningsShown: string[] };
      w.portugueseLoaded = false;
      w.meaningsShown = [];
      const load = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        const url = input instanceof Request ? input.url : String(input);
        if (!/\/content\/pt-BR\.[^/]*\.json/.test(url)) return load(input, init);
        await new Promise((r) => setTimeout(r, 1000));
        const response = await load(input, init);
        w.portugueseLoaded = true;
        return response;
      };
      new MutationObserver(() => {
        const meaning = document.querySelector('article.card .meaning');
        if (meaning) w.meaningsShown.push(`${meaning.getAttribute('lang')}: ${meaning.textContent?.trim()}`);
      }).observe(document, { childList: true, subtree: true, characterData: true });
    });
    await page.goto('/');
    // The learner reads the front for a while, long enough for the Portuguese of the back to load if it is asked for
    const loaded = () => (window as unknown as { portugueseLoaded: boolean }).portugueseLoaded;
    await page.waitForFunction(loaded, null, { timeout: 5_000 }).catch(() => undefined);
    await showMeaning(page);
    await page.waitForFunction(loaded);
    await wait(300);
    const shown = await page.evaluate(() => (window as unknown as { meaningsShown: string[] }).meaningsShown);
    expect(shown.length).toBeGreaterThan(0);
    expect([...new Set(shown)]).toEqual([expect.stringMatching(/^pt-BR: \S/)]);
  }

  test(
    'the back shows its meaning in the Meaning language from the first moment, never in English first (R124)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await checkFirstMeaning(page);
    }
  );

  test(
    'a compound in the meaning keeps its spelling from the first update (R203)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await seedDemoHistory(page, { starTerm: 'flare up' });
      await checkFirstMeaning(page);
      await expect(page.locator('article.card .meaning')).toContainText('agravar‑se');
    }
  );
});

test.describe('rating', () => {
  test(
    'the saved next card appears under the departing one, without a blank stage (R411)',
    { tag: ['@regression', '@C-STUDY-07', '@frames'] },
    async ({ learner: { page }, context }) => {
      await offlineReady(page);
      await context.setOffline(true);
      await cardAtRest(page);
      const term = await heroText(page);
      // Stop at the same point in the outgoing slide on both engines. Wait for the real offline write.
      await page.evaluate(() => {
        const animate = Element.prototype.animate;
        Element.prototype.animate = function (this: Element, ...args: Parameters<Element['animate']>) {
          const motion = animate.apply(this, args);
          if (
            this.matches('.stage .card') &&
            Array.isArray(args[0]) &&
            String(args[0][0]?.transform).startsWith('translate3d')
          ) {
            Element.prototype.animate = animate;
            motion.pause();
            motion.currentTime = Number(motion.effect!.getTiming().duration) * 0.65;
          }
          return motion;
        };
      });
      await page.keyboard.press('2');
      await expect.poll(() => savedGrades(page)).toEqual([3]);
      await expect.poll(() => heroText(page), { timeout: 2000 }).not.toBe(term);
      const departing = page.locator('.stage .card-copy');
      await expect(departing).toHaveAttribute('aria-hidden', 'true');
      expect(await departing.evaluate((el: HTMLElement) => el.inert)).toBe(true);
      await expect(departing.locator('.hero')).toHaveText(term);
      await expect(page.getByRole('button', { name: 'Knew it', exact: true })).toHaveCount(1);
      await departing.evaluate((el) => el.getAnimations().forEach((a) => a.finish()));
      await cardAtRest(page);
      await page.keyboard.press('z');
      await expect(page.locator('article.card .hero')).toHaveText(term);
      await expect.poll(() => savedGrades(page)).toEqual([]);
    }
  );

  // Every rating counts in the plan; Missed it brings the card back once the round is over (decision 0070).
  for (const [dx, label, grade, faces] of [
    [-260, 'Missed it', 1, ['back', 'front turned and back'] as const],
    [260, 'Knew it', 3, ['front', 'back'] as const]
  ] as const) {
    for (const face of faces) {
      test(`a ${label} swipe on the ${face} rates the card, moves on and offers Undo @C-STUDY-02`, async ({
        learner: { page }
      }) => {
        await runFromAfternoon(page); // a learning step started near midnight would be due tomorrow
        await page.waitForSelector('article.card');
        const term = await heroText(page);
        if (face !== 'front') await showMeaning(page);
        if (face === 'front turned and back') await page.locator('article.card .meaning').click();
        if (face === 'front turned and back')
          await expect(page.locator('article.card')).toHaveAttribute('data-face', 'question');
        await swipeCard(page, dx, 0);
        await expect(toast(page)).toContainText(label);
        await expect(toast(page).getByRole('button', { name: 'Undo' })).toBeVisible();
        expect(await heroText(page)).not.toBe(term);
        await expectCount(page, 1, 10);
        expect(await savedGrades(page), 'one saved rating, with the FSRS grade of the one chosen').toEqual([grade]);
      });
    }
  }

  test('Missed it rates from the front at once, by swipe, button or key, as Knew it does; the card leaves without turning (0096) @C-STUDY-02', async ({
    learner: { page }
  }) => {
    await runFromAfternoon(page);
    await page.waitForSelector('article.card');
    for (const how of ['swipe', 'button', 'key', 'key after turning back'] as const) {
      const term = await heroText(page);
      await cardAtRest(page);
      if (how === 'key after turning back') {
        // The click on Missed it left focus there, and Space presses a focused button as it does anywhere: start from
        // the page, where Space turns the card
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await page.keyboard.press('Space');
        await expect(page.locator('article.card .meaning')).toBeVisible();
        await cardAtRest(page);
        await page.keyboard.press('Space');
        await cardAtRest(page);
      }
      await expect(page.locator('article.card'), `${how}: on the front`).toHaveAttribute('data-face', 'question');
      if (how === 'swipe') await swipeCard(page, -260, 0);
      else if (how === 'button') await page.locator('article.card button.rating-left').click();
      else await page.keyboard.press('1');
      await expect(toast(page), `${how}: rated at once`).toContainText('Missed it');
      await expect.poll(() => heroText(page)).not.toBe(term);
      await settle();
    }
    expect(await savedGrades(page), 'one rating per card, each given from the front').toEqual([1, 1, 1, 1]);
    await expect.poll(() => localCount(page, 'swipe.left')).toBe(1);
    expect(await localCount(page, 'reveal.swipe'), 'no swipe turned a card').toBe(0);
    expect(await localCount(page, 'reveal.button'), 'no button turned a card').toBe(0);
    // Counters reach the phone's database in batches, so wait for the Space that turned the card before turning back
    await expect.poll(() => localCount(page, 'reveal.key'), 'only the Space before turning back').toBe(1);
  });

  test(
    'Knew it on a new card finishes it for today, so the count and line go up at once (R56)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await runFromAfternoon(page); // a learning step started near midnight would be due tomorrow
      await expectCount(page, 0, 10);
      expect(await filled(page), 'the track starts empty').toBe(0);
      await rateWithKeys(page, ['2']);
      await expectCount(page, 1, 10);
      await expect.poll(() => filled(page)).toBeCloseTo(0.1, 2);
      await rateWithKeys(page, ['2', '2']);
      await expectCount(page, 3, 10);
      await expect.poll(() => filled(page)).toBeCloseTo(0.3, 2);
      expect(await comingBack(page), 'nothing missed, nothing comes back').toBe('');
    }
  );

  test(
    'the count and line go up with every answer, Missed it too, and the plan says how many come back (R69)',
    { tag: ['@regression', '@C-STUDY-14'] },
    async ({ learner: { page } }) => {
      await runFromAfternoon(page); // a learning step started near midnight would be due tomorrow
      await rateWithKeys(page, ['1']);
      await expectCount(page, 1, 10, 'a missed card is answered: it counts');
      await expect.poll(() => filled(page)).toBeCloseTo(0.1, 2);
      expect(await comingBack(page)).toBe('1');
      await expect(plan(page)).toHaveAttribute('aria-label', 'Today’s plan: 1 of 10 cards. Coming back today: 1');
      await rateWithKeys(page, ['1', '2']);
      await expectCount(page, 3, 10);
      await expect.poll(() => filled(page)).toBeCloseTo(0.3, 2);
      expect(await comingBack(page)).toBe('2');
    }
  );

  test('the buttons rate on either face: Missed it on the left, Knew it on the right, Mastered below @C-STUDY-02', async ({
    learner: { page }
  }) => {
    for (const [face, button, label] of [
      ['back', 'button.rating-left', 'Missed it'],
      ['front', 'button.rating-right', 'Knew it'],
      ['front', 'button.slot-up', 'Mastered'],
      ['back', 'button.slot-up', 'Mastered']
    ] as const) {
      const term = await heroText(page);
      if (face === 'back') await showMeaning(page);
      await cardAtRest(page);
      await page.locator(`article.card ${button}`).click();
      await expect(toast(page)).toContainText(label);
      await expect.poll(() => heroText(page)).not.toBe(term);
      await settle();
    }
    expect(await savedGrades(page), 'Mastered is the FSRS grade Easy').toEqual([1, 3, 4, 4]);
  });

  test('the second tap of a double tap that turned the card neither rates it nor turns it back (decision 0186) @C-STUDY-01', async ({
    learner: { page }
  }) => {
    // Since 0186 only a tap at the place of the one that turned the card is ignored; a tap elsewhere is a new intent
    // and counts at once (R146)
    const term = await heroText(page);
    await cardAtRest(page);
    const box = (await page.locator('article.card .hero').boundingBox())!;
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await page.mouse.click(at.x, at.y);
    await page.mouse.click(at.x, at.y);
    await wait(600);
    expect(await heroText(page)).toBe(term);
    await expect(page.locator('article.card .meaning')).toBeVisible();
    await expect(toast(page)).toHaveCount(0);
    await expect(plan(page)).toHaveAttribute('aria-label', /^Today’s plan: 0 of \d+ cards/);
  });

  test('Undo brings the card back on the face it was rated from and takes the rating back @smoke @C-STUDY-04', async ({
    learner: { page }
  }) => {
    for (const [face, dx, label] of [
      ['question', 260, 'Knew it'],
      ['answer', -260, 'Missed it']
    ] as const) {
      const term = await heroText(page);
      if (face === 'answer') await showMeaning(page);
      await swipeCard(page, dx, 0);
      await expect(toast(page)).toContainText(label);
      await toast(page).getByRole('button', { name: 'Undo' }).click();
      await expect(page.locator('article.card .hero')).toHaveText(term);
      await expect(page.locator('article.card')).toHaveAttribute('data-face', face);
      await expect(page.locator('article.card .meaning')).toHaveCount(face === 'answer' ? 1 : 0);
      await expectCount(page, 0, 10);
      expect(await savedGrades(page)).toEqual([]);
      await settle();
    }
  });

  test('a short or reversed drag returns to rest and records nothing @C-STUDY-05', async ({ learner: { page } }) => {
    const term = await heroText(page);
    await showMeaning(page);
    await swipeCard(page, 40, 0);
    expect(await heroText(page)).toBe(term);
    // Out past the commit distance and back again before letting go
    const box = (await page.locator('article.card').boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height * 0.3;
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(x + i * 26, y);
    for (let i = 9; i >= 0; i--) await page.mouse.move(x + i * 26, y);
    await page.mouse.up();
    await wait(700);
    expect(await heroText(page)).toBe(term);
    await expect(plan(page)).toHaveAttribute('aria-label', /^Today’s plan: 0 of \d+ cards/);
  });

  test(
    'a short flick held still before letting go returns to rest and records nothing (R10)',
    { tag: ['@regression', '@C-STUDY-05'] },
    async ({ learner: { page } }) => {
      const term = await heroText(page);
      await showMeaning(page);
      await page.waitForFunction(() => !document.querySelector('.card-copy'));
      await wait(300);
      const box = (await page.locator('article.card').boundingBox())!;
      const x = box.x + box.width / 2;
      const y = box.y + box.height * 0.3;
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (let i = 1; i <= 6; i++) {
        await page.mouse.move(x - i * 11.5, y);
        await wait(10);
      }
      await wait(700);
      await page.mouse.up();
      await wait(800);
      expect(await heroText(page)).toBe(term);
      await expect(plan(page)).toHaveAttribute('aria-label', /^Today’s plan: 0 of \d+ cards/);
      await expect(toast(page)).toHaveCount(0);
    }
  );

  test.describe('on a whole iPhone screen, where the back fits', () => {
    test.use({ viewport: WHOLE_IPHONE_15 });

    test(
      'a swipe up rates Mastered from either face, while the text fits (R90)',
      { tag: ['@regression', '@C-STUDY-02'] },
      async ({ learner: { page } }) => {
        await cardAtRest(page);
        for (const face of ['front', 'back'] as const) {
          const term = await heroText(page);
          if (face === 'back') await showMeaning(page);
          await expect(page.locator('article.card.text-scrolls'), 'the text fits, so up is the card’s').toHaveCount(0);
          await swipeCard(page, 0, -220);
          await expect(toast(page)).toContainText('Mastered');
          await expect.poll(() => heroText(page)).not.toBe(term);
          await settle();
        }
        expect(await savedGrades(page), 'Mastered is the FSRS grade Easy').toEqual([4, 4]);
      }
    );

    test('a swipe down hides the card from either face, asking first as Hide card does; Cancel keeps it', async ({
      learner: { page }
    }) => {
      await cardAtRest(page);
      const term = await heroText(page);
      await cardAtRest(page);
      const box = (await page.locator('article.card').boundingBox())!;
      const x = box.x + box.width / 2;
      const y = box.y + box.height * 0.3;
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (let i = 1; i <= 12; i++) await page.mouse.move(x, y + i * 22);
      await expect(page.locator('article.card')).toHaveAttribute('data-swipe', 'down');
      await expect(page.locator('article.card .label-down')).toContainText('Hide card');
      await expect(page.locator('article.card .label-down')).toContainText('Release to hide');
      await page.mouse.up();
      const sheet = page.locator('dialog[open]');
      await expect(sheet.getByText(`Hide “${term}”?`)).toBeVisible();
      await sheet.getByRole('button', { name: 'Cancel' }).click();
      await expect(sheet).toHaveCount(0);
      await cardAtRest(page);
      expect(await heroText(page), 'Cancel brings the card back').toBe(term);
      await showMeaning(page);
      await expect(page.locator('article.card.text-scrolls'), 'the text fits, so down is the card’s').toHaveCount(0);
      await swipeCard(page, 0, 260);
      await page.locator('dialog[open] .btn-primary').click();
      await expect(toast(page)).toContainText('Card hidden');
      await expect.poll(() => heroText(page)).not.toBe(term);
      await expectCount(page, 0, 9);
      expect(await savedGrades(page), 'hiding is not a rating').toEqual([]);
      await expect.poll(() => localCount(page, 'swipe.down')).toBe(1);
      await toast(page).getByRole('button', { name: 'Undo' }).click();
      await expect(page.locator('article.card .hero')).toHaveText(term);
    });
  });

  test('while the back has more text than fits, up and down are the text’s, and the button still rates', async ({
    learner: { page }
  }) => {
    await page.setViewportSize({ width: 320, height: 480 });
    const term = await heroText(page);
    await showMeaning(page);
    await expect(page.locator('article.card.text-scrolls')).toHaveCount(1);
    await swipeCard(page, 0, -220);
    await swipeCard(page, 0, 220);
    expect(await heroText(page)).toBe(term);
    await expect(page.locator('dialog[open]'), 'down did not ask to hide').toHaveCount(0);
    await expect(toast(page)).toHaveCount(0);
    expect(await savedGrades(page)).toEqual([]);
    await page.getByRole('button', { name: 'Mastered' }).click();
    await expect(toast(page)).toContainText('Mastered');
    expect(await savedGrades(page)).toEqual([4]);
  });

  test(
    'a tap on a rating right after the meaning shows rates the card at once, with or without Reduce Motion (R146)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      for (const motion of ['no-preference', 'reduce'] as const) {
        await page.emulateMedia({ reducedMotion: motion });
        const term = await heroText(page);
        await cardAtRest(page);
        await page.locator('article.card .hero').click();
        await expect(page.locator('article.card .meaning')).toBeVisible();
        // Sooner than the turn's end: a learner who already knows taps early (the audit saw taps at 145 to 270 ms lost)
        await wait(150);
        await page.locator('article.card button.rating-right').click();
        await expect(toast(page), motion).toContainText('Knew it');
        await expect.poll(() => heroText(page), motion).not.toBe(term);
        await wait(600);
      }
      expect(await savedGrades(page)).toEqual([3, 3]);
    }
  );

  test('the counter opens Today’s plan, which says in words what the plan and the counts mean', async ({
    learner: { page }
  }) => {
    await showMeaning(page);
    await page.locator('article.card button.rating-right').click();
    await expect(toast(page)).toContainText('Knew it');
    await page.getByRole('button', { name: /^Today’s plan: 1 of \d+ cards/ }).click();
    const sheet = page.locator('dialog[open]');
    await expect(sheet.getByRole('heading', { name: 'Today’s plan' })).toBeVisible();
    await expect(sheet).toContainText(/1 of \d+ cards/);
    await expect(sheet.locator('.answers .row')).toHaveText([
      /Missed it\s*0/,
      /Mastered\s*0/,
      /Knew it\s*1/,
      /Hidden\s*0/
    ]);
    await sheet.getByRole('button', { name: 'Got it' }).click();
    await expect(sheet).toHaveCount(0);
  });

  test('a double tap on the card never rates it', async ({ learner: { page } }) => {
    const term = await heroText(page);
    await cardAtRest(page);
    await page.locator('article.card .hero').dblclick();
    await wait(600);
    expect(await heroText(page)).toBe(term);
    await expect(toast(page)).toHaveCount(0);
    await expect(plan(page)).toHaveAttribute('aria-label', /^Today’s plan: 0 of \d+ cards/);
    expect(await savedGrades(page)).toEqual([]);
  });

  test(
    'a sideways swipe on the front moves the card with the finger and rates it, so a swipe never does nothing (R9)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      const term = await heroText(page);
      await cardAtRest(page);
      const box = (await page.locator('article.card').boundingBox())!;
      const x = box.x + box.width / 2;
      const y = box.y + box.height * 0.3;
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (let i = 1; i <= 12; i++) {
        await page.mouse.move(x + i * 22, y);
        await wait(16);
      }
      // The card moves with the finger (decision 0072). It is painted on the next animation frame, which a busy
      // browser can run late.
      const moved = () =>
        page.locator('article.card').evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m41);
      await expect.poll(moved).toBeGreaterThan(200);
      await expect(page.locator('article.card')).toHaveAttribute('data-swipe', 'right');
      await page.mouse.up();
      await expect(toast(page)).toContainText('Knew it');
      await expect.poll(() => heroText(page)).not.toBe(term);
      expect(await savedGrades(page)).toEqual([3]);
    }
  );

  test('the live card stays centred on resize and a touch turns it once without a second set of controls', async ({
    learner: { page }
  }) => {
    const card = page.locator('article.card');
    await cardAtRest(page);
    for (const width of [320, 440, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await expect
        .poll(async () => {
          const box = (await card.boundingBox())!;
          return Math.abs(box.x * 2 + box.width - width);
        })
        .toBeLessThan(1);
    }
    await card.locator('.hero').tap();
    await expect(card.locator('.meaning')).toBeVisible();
    await cardAtRest(page);
    await expect(page.getByRole('button', { name: 'Show expression', exact: true })).toHaveCount(1);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await card.locator('.meaning').tap();
    await expect(card.locator('.meaning')).toHaveCount(0);
    await cardAtRest(page);
    expect(await savedGrades(page)).toEqual([]);
  });

  test(
    'a touch drag carries the card itself under the finger, and it leaves from where the finger let go (R480)',
    { tag: ['@regression', '@C-STUDY-06', '@frames'] },
    async ({ learner: { page }, browserName }) => {
      test.skip(browserName !== 'chromium', 'real touch input needs the Chrome DevTools protocol (checked 2026-12-22)');
      await cardAtRest(page);
      const term = await heroText(page);
      await page.evaluate(() => {
        const animate = Element.prototype.animate;
        Element.prototype.animate = function (this: Element, ...args: Parameters<Element['animate']>) {
          const first = Array.isArray(args[0]) ? String(args[0][0]?.transform ?? '') : '';
          if (this.matches('.stage .card') && first.startsWith('translate3d')) document.body.dataset.flight ??= first;
          return animate.apply(this, args);
        };
      });
      await touchSwipe(page, 'article.card .hero', 200);
      await expect(toast(page)).toContainText('Knew it');
      expect(await heroText(page)).not.toBe(term);
      const flight = await page.evaluate(() => document.body.dataset.flight ?? '');
      expect(Number(/translate3d\((-?[\d.]+)px/.exec(flight)?.[1]), 'the flight starts under the finger').toBeCloseTo(
        200,
        0
      );
    }
  );

  test('a sideways touch swipe that starts on the expression rates the card', async ({
    learner: { page },
    browserName
  }) => {
    test.skip(browserName !== 'chromium', 'real touch input needs the Chrome DevTools protocol (checked 2026-12-22)');
    await cardAtRest(page);
    const term = await heroText(page);
    await touchSwipe(page, 'article.card .hero', 240);
    await expect(toast(page)).toContainText('Knew it');
    expect(await heroText(page)).not.toBe(term);
    await expect(page.locator('article.card .meaning')).toHaveCount(0);
    await cardAtRest(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await touchSwipe(page, 'article.card .hero', -180, 0, true);
    await expect.poll(async () => (await savedGrades(page)).sort()).toEqual([1, 3]);
  });

  test('a sideways touch swipe that starts on the meaning rates the card', async ({
    learner: { page },
    browserName
  }) => {
    test.skip(browserName !== 'chromium', 'real touch input needs the Chrome DevTools protocol (checked 2026-12-22)');
    await showMeaning(page);
    await settle();
    const term = await heroText(page);
    await touchSwipe(page, 'article.card .meaning', -240);
    await expect(toast(page)).toContainText('Missed it');
    expect(await heroText(page)).not.toBe(term);
  });

  test('the keyboard: Space turns the card either way, 1, 2 and 3 rate from either face, H hides, Z undoes @smoke @C-STUDY-01 @C-STUDY-02', async ({
    learner: { page }
  }) => {
    const before = await heroText(page);
    await page.keyboard.press('Space');
    await expect(page.locator('article.card .meaning')).toBeVisible();
    await cardAtRest(page);
    await page.keyboard.press('Space');
    await expect(page.locator('article.card')).toHaveAttribute('data-face', 'question');
    await expect(page.locator('article.card .meaning')).toHaveCount(0);
    await page.keyboard.press('4');
    await wait(400);
    expect(await heroText(page)).toBe(before);
    await expect(toast(page)).toHaveCount(0);
    for (const [key, label, face] of [
      ['1', 'Missed it', 'answer'],
      ['2', 'Knew it', 'question'],
      ['3', 'Mastered', 'question'],
      ['3', 'Mastered', 'answer']
    ] as const) {
      const term = await heroText(page);
      await cardAtRest(page);
      if (face === 'answer') {
        await page.keyboard.press('Space');
        await expect(page.locator('article.card .meaning')).toBeVisible();
      }
      await page.keyboard.press(key);
      await expect(toast(page)).toContainText(label);
      await expect.poll(() => heroText(page)).not.toBe(term);
      await settle();
    }
    const term = await heroText(page);
    await page.keyboard.press('h');
    await page.locator('dialog[open] .btn-primary').click();
    await expect(toast(page)).toContainText('Card hidden');
    await page.keyboard.press('z');
    await expect(page.locator('article.card .hero')).toHaveText(term);
    expect(await savedGrades(page), '4 saved nothing; hiding is not a rating').toEqual([1, 3, 4, 4]);
  });

  test('a save that fails keeps the card on screen and says so @C-STUDY-03', async ({
    learner: { page },
    consoleErrors
  }) => {
    const term = await heroText(page);
    await showMeaning(page);
    await refuseWrites(page, 'reviews', 'add');
    await swipeCard(page, -260, 0);
    await expect(toast(page)).toContainText('Couldn’t save that review. Try again.');
    expect(await heroText(page)).toBe(term);
    await expect(plan(page)).toHaveAttribute('aria-label', /^Today’s plan: 0 of \d+ cards/);
    allowDiskFull(consoleErrors);
  });

  test('a rating that could not be saved can be given again, and pressed twice it is saved once @C-STUDY-03', async ({
    learner: { page },
    consoleErrors
  }) => {
    const term = await heroText(page);
    await showMeaning(page);
    await refuseWrites(page, 'reviews', 'add', 1);
    await page.keyboard.press('1');
    await expect(toast(page)).toContainText('Couldn’t save that review. Try again.');
    expect(await heroText(page)).toBe(term);
    await expect(page.locator('article.card .meaning')).toBeVisible();
    expect(await savedGrades(page)).toEqual([]);
    await settle();
    // Again, twice in a row while the first is being saved
    await page.keyboard.press('1');
    await page.keyboard.press('1');
    await expect(toast(page)).toContainText('Missed it');
    await expect.poll(() => heroText(page)).not.toBe(term);
    await settle();
    expect(await savedGrades(page)).toEqual([1]);
    allowDiskFull(consoleErrors);
  });

  test('a drag cut short when the app loses focus returns to rest and records nothing @C-STUDY-05', async ({
    learner: { page }
  }) => {
    const term = await heroText(page);
    await showMeaning(page);
    await settle();
    const box = (await page.locator('article.card').boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height * 0.3;
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(x + i * 26, y);
    // A call or the app switcher, with the card past the commit distance
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await page.mouse.up();
    await wait(700);
    expect(await heroText(page)).toBe(term);
    await expect(page.locator('article.card'), 'no swipe label left behind').not.toHaveAttribute('data-swipe', /./);
    await expect(toast(page)).toHaveCount(0);
    expect(await savedGrades(page)).toEqual([]);
  });

  test('a touch the phone cancels mid-swipe returns the card to rest and records nothing', async ({
    learner: { page },
    browserName
  }) => {
    test.skip(browserName !== 'chromium', 'real touch input needs the Chrome DevTools protocol (checked 2026-12-22)');
    const term = await heroText(page);
    await showMeaning(page);
    await settle();
    const box = (await page.locator('article.card .meaning').boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 12; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - i * 22, y }] });
      await wait(16);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    await wait(700);
    expect(await heroText(page)).toBe(term);
    await expect(page.locator('article.card'), 'no swipe label left behind').not.toHaveAttribute('data-swipe', /./);
    await expect(toast(page)).toHaveCount(0);
    expect(await savedGrades(page)).toEqual([]);
  });

  test('a long press on either face neither turns the card nor rates it', async ({ learner: { page } }) => {
    const term = await heroText(page);
    /** A finger held still on `selector` for 800 ms, then lifted */
    async function hold(selector: string): Promise<void> {
      const box = (await page.locator(selector).boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await wait(800);
      await page.mouse.up();
      await wait(500);
    }
    await cardAtRest(page);
    await hold('article.card .hero');
    await expect(page.locator('article.card .meaning'), 'a long press is not a tap').toHaveCount(0);
    await showMeaning(page);
    await settle();
    await hold('article.card .meaning');
    expect(await heroText(page)).toBe(term);
    await expect(toast(page)).toHaveCount(0);
    expect(await savedGrades(page)).toEqual([]);
  });
});

test.describe('keyboard and Undo', () => {
  test(
    'Enter on a focused control does what the control says, not Show meaning (R16)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await tabLink(page, 'Library').focus();
      await page.keyboard.press('Enter');
      await page.waitForURL('**/library');
      await page.goto('/');
      await page.waitForSelector('article.card');
      await page.getByRole('button', { name: 'More actions' }).focus();
      await page.keyboard.press(' ');
      await expect(page.locator('dialog[open]')).toBeVisible();
      await expect(page.locator('article.card .meaning')).toHaveCount(0);
    }
  );

  test(
    'after a swipe, Z still undoes and takes that rating’s toast away (R21)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await showMeaning(page);
      await swipeCard(page, -260, 0);
      await expect(toast(page)).toContainText('Missed it');
      await page.keyboard.press('z');
      await expect(plan(page)).toHaveAttribute('aria-label', /^Today’s plan: 0 of \d+ cards/);
      await expect(toast(page)).toHaveCount(0);
    }
  );

  test(
    'a failed hide on an expression’s page says so instead of “Card hidden” (R18)',
    { tag: '@regression' },
    async ({ learner: { page }, consoleErrors }) => {
      await page.goto('/library');
      await page.locator('.entry').first().click();
      await page.waitForURL(/\/library\/en-/);
      await refuseWrites(page, 'cards', 'put');
      await page.getByRole('button', { name: 'More actions' }).click();
      await page.locator('dialog[open]').getByText('Hide from study').click();
      await expect(toast(page)).toContainText('Couldn’t save that change');
      await expect(page.getByText('Hidden from study')).toHaveCount(0);
      allowDiskFull(consoleErrors);
    }
  );

  test(
    'More actions › Undo on the last card, after its toast has gone, restores it as it was, early review included (R35)',
    { tag: ['@regression', '@C-STUDY-04'] },
    async ({ learner: { page } }) => {
      await runFromAfternoon(page); // a learning step started near midnight would be due tomorrow
      await setNewCardsPerDay(page, 5);
      // The first new card missed and the other four known: once the round is over, the missed card's learning step
      // comes at once when asked (0370), early
      const missed = await heroText(page);
      await rateWithKeys(page, ['1', '2', '2', '2', '2']);
      await page.getByRole('button', { name: 'Review the one you missed' }).click();
      await expect(page.locator('article.card .meaning'), 'back on its front').toHaveCount(0);
      await expect(page.locator('article.card .hero')).toHaveText(missed);
      await settle();
      await showMeaning(page);
      await page.keyboard.press('2');
      await expect(page.getByText('All done for today')).toBeVisible();
      await expectCount(page, 5, 5);
      const last = (await accountRecords<SavedReview>(page, 'reviews')).at(-1)!;
      expect(last.early, 'the last rating was an early review').toBe(true);
      await page.clock.fastForward(6000);
      await expect(toast(page), 'the five seconds of the toast are over').toHaveCount(0);
      await page.getByRole('button', { name: 'More actions' }).click();
      await page.locator('dialog[open]').getByRole('button', { name: 'Undo' }).click();
      await expect(page.locator('article.card .meaning'), 'back on its answer').toBeVisible();
      await expectCount(page, 5, 5, 'answered once today, it still counts');
      expect(await comingBack(page), 'and it comes back again').toBe('1');
      const card = (await accountRecords(page, 'cards')).find((c) => c.id === last.cardId);
      expect(card?.memory, 'the memory it had before').toEqual(last.before);
      expect(await savedGrades(page)).toHaveLength(5);
      await settle();
      await page.keyboard.press('2');
      await expect(page.getByText('All done for today')).toBeVisible();
      const again = (await accountRecords<SavedReview>(page, 'reviews')).at(-1)!;
      expect(
        { cardId: again.cardId, grade: again.grade, early: again.early },
        'given again, it is the same card and still the early review it was'
      ).toEqual({ cardId: last.cardId, grade: 3, early: true });
    }
  );

  test(
    'Undo tapped on the last toast while the next card is still leaving brings that card back (R89)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await rateWithKeys(page, ['3']); // its toast, with Undo, stays for 5 s
      const before = await savedGrades(page);
      const term = await heroText(page);
      await showMeaning(page);
      await page.keyboard.press('3');
      // The tap lands as the card starts to leave, on the toast of the rating before
      await toast(page).getByRole('button', { name: 'Undo' }).dispatchEvent('click');
      await expect.poll(() => savedGrades(page), 'the rating just given is taken back').toEqual(before);
      await expect(page.locator('article.card .hero')).toHaveText(term);
      await expect(page.locator('article.card .meaning')).toBeVisible();
    }
  );

  test('holding Z down undoes once', async ({ learner: { page } }) => {
    await rateWithKeys(page, ['1', '2']);
    // A held key repeats
    await page.keyboard.down('z');
    await page.keyboard.down('z');
    await page.keyboard.down('z');
    await page.keyboard.up('z');
    await expect(page.locator('article.card .meaning')).toBeVisible();
    await wait(500);
    expect(await savedGrades(page)).toEqual([1]);
  });

  test(
    'after sync reads the rating, a failed Undo keeps it, says so and can be tried again (R307)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      const term = await heroText(page);
      await rateWithKeys(page, ['1']);
      await refuseWrites(page, 'reviews', 'delete', 1);
      // A progress merge can open these stores between the rating and Undo. It must leave the refusal for Undo.
      await page.evaluate(async () => {
        const account = (await indexedDB.databases()).find((db) => db.name?.startsWith('fluent-user-'))!;
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const open = indexedDB.open(account.name!);
          open.onsuccess = () => resolve(open.result);
          open.onerror = () => reject(open.error);
        });
        try {
          const tx = db.transaction(['cards', 'reviews', 'meta'], 'readwrite');
          tx.objectStore('reviews').count();
          await new Promise<void>((resolve, reject) => {
            tx.oncomplete = () => resolve();
            tx.onabort = () => reject(tx.error);
          });
        } finally {
          db.close();
        }
      });
      await toast(page).getByRole('button', { name: 'Undo' }).click();
      await expect(toast(page)).toContainText('Couldn’t undo that. Try again.');
      expect(await heroText(page)).not.toBe(term);
      expect(await savedGrades(page)).toEqual([1]);
      await toast(page).getByRole('button', { name: 'Undo' }).click();
      await expect(page.locator('article.card .hero')).toHaveText(term);
      await expect(page.locator('article.card .meaning')).toBeVisible();
      expect(await savedGrades(page)).toEqual([]);
    }
  );

  test(
    'a sheet that is sliding away takes no more taps: a double tap on More actions › Undo takes back one rating (R37)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await rateWithKeys(page, ['1', '2']);
      await page.getByRole('button', { name: 'More actions' }).click();
      const undo = page.locator('dialog[open] button.row', { hasText: 'Undo' });
      await expect(undo).toBeVisible();
      await settled(page);
      // As on a busy phone, the sheet slides away slowly, so the second tap lands on the row it is taking away. At
      // full speed the row under the finger is another one, such as Library.
      await page.addStyleTag({ content: 'dialog .panel { transition-duration: 20s !important; }' });
      const box = (await undo.boundingBox())!;
      const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await page.mouse.click(at.x, at.y);
      await wait(120);
      await page.mouse.click(at.x, at.y);
      await expect(page.locator('dialog[open]')).toHaveCount(0);
      await wait(300);
      expect(await savedGrades(page), 'only the latest rating is taken back').toEqual([1]);
      expect(new URL(page.url()).pathname).toBe('/');
    }
  );

  test(
    'tests wait for a motion that starts a frame after the tap, as a sheet sliding in does (R100)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      // Just after a frame, as after a tap on More actions: the motion starts on the next frame, and settled() is
      // asked before then
      await page.evaluate(
        () =>
          new Promise<void>((done) =>
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                (window as unknown as { r100: Animation }).r100 = document.body.animate(
                  [{ opacity: 1 }, { opacity: 0.99 }],
                  400
                );
              });
              done();
            })
          )
      );
      await settled(page);
      expect(await page.evaluate(() => (window as unknown as { r100?: Animation }).r100?.playState)).toBe('finished');
    }
  );

  test(
    'a double tap on Undo brings a card hidden from its front back on its front, not turned over (R38)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      const term = await heroText(page);
      await page.getByRole('button', { name: 'Hide card' }).click();
      await page.locator('dialog[open] .btn-primary').click();
      await expect(toast(page)).toContainText('Card hidden');
      const box = (await toast(page).getByRole('button', { name: 'Undo' }).boundingBox())!;
      const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await page.mouse.click(at.x, at.y);
      await wait(100);
      // The toast has gone, so the second tap lands on the card it brought back
      await page.mouse.click(at.x, at.y);
      await wait(600);
      await expect(page.locator('article.card .hero')).toHaveText(term);
      await expect(page.locator('article.card .meaning'), 'still asking, not showing the answer').toHaveCount(0);
    }
  );
  test(
    'a card brought back by Undo stays until it is rated, even when another card’s learning step comes due (R36)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await runFromAfternoon(page); // a learning step started near midnight would be due tomorrow
      await setNewCardsPerDay(page, 5);
      // Missed it starts a 10-minute learning step for each card; once the round is over, the first comes back early
      await rateWithKeys(page, ['1', '1', '1', '1', '1']);
      await page.keyboard.press('z');
      await expect(page.locator('article.card .meaning')).toBeVisible();
      const term = await heroText(page);
      await page.clock.fastForward('11:00');
      await wait(600);
      expect(await heroText(page), 'the first card’s step came due, but the card on screen stays').toBe(term);
      await expect(page.locator('article.card .meaning')).toBeVisible();
      await settle();
      await page.keyboard.press('1');
      await expect.poll(() => termOnScreen(page), 'rated, it makes way for the card that came due').not.toBe(term);
      await expect(page.locator('article.card .meaning')).toHaveCount(0);
    }
  );
});

test.describe('hiding', () => {
  test(
    'Hide card asks first on either face; Cancel keeps the card, and hiding gives no rating (R222)',
    { tag: ['@regression', '@C-STUDY-10'] },
    async ({ learner: { page } }) => {
      const term = await heroText(page);
      const sheet = await askToHide(page, term);
      await expect(sheet).toContainText('You can restore it in Library › Hidden.');
      await sheet.getByRole('button', { name: 'Cancel' }).click();
      await expect(sheet).toHaveCount(0);
      expect(await heroText(page)).toBe(term);
      await showMeaning(page);
      const backSheet = await askToHide(page, term);
      await backSheet.locator('.btn-primary').click();
      await expect(toast(page)).toContainText('Card hidden');
      expect(await heroText(page)).not.toBe(term);
      await expectCount(page, 0, 9);
      expect(await accountRecords(page, 'reviews'), 'hiding never records a rating').toEqual([]);
    }
  );

  test('Undo after hiding brings the card back on the face it was hidden from @C-STUDY-04', async ({
    learner: { page }
  }) => {
    for (const face of ['question', 'answer'] as const) {
      const term = await heroText(page);
      if (face === 'answer') await showMeaning(page);
      await page.getByRole('button', { name: 'Hide card' }).click();
      await page.locator('dialog[open] .btn-primary').click();
      await expect(toast(page)).toContainText('Card hidden');
      await toast(page).getByRole('button', { name: 'Undo' }).click();
      await expect(page.locator('article.card .hero')).toHaveText(term);
      await expect(page.locator('article.card .meaning')).toHaveCount(face === 'answer' ? 1 : 0);
      await settle();
    }
  });

  test('“Don’t ask me again” hides straight away from then on, and Undo restores', async ({ learner: { page } }) => {
    await page.getByRole('button', { name: 'Hide card' }).click();
    await page.locator('dialog[open]').getByRole('switch', { name: 'Don’t ask me again' }).click();
    await page.locator('dialog[open] .btn-primary').click();
    await expect(toast(page)).toContainText('Card hidden');
    await settle();
    const term = await heroText(page);
    await page.getByRole('button', { name: 'Hide card' }).click();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await expect(toast(page)).toContainText('Card hidden');
    await toast(page).getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('article.card .hero')).toHaveText(term);
    await page.goto('/settings/study');
    await expect(page.getByRole('switch', { name: 'Confirm before hiding' })).toHaveAttribute('aria-checked', 'false');
  });
  test('More actions › Undo still brings a hidden card back after its toast has gone, on the face it left from', async ({
    learner: { page }
  }) => {
    await runFromAfternoon(page);
    await page.waitForSelector('article.card');
    const term = await heroText(page);
    await showMeaning(page);
    await page.getByRole('button', { name: 'Hide card' }).click();
    await page.locator('dialog[open] .btn-primary').click();
    await expect(toast(page)).toContainText('Card hidden');
    await page.clock.fastForward(6000);
    await expect(toast(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('article.card .hero')).toHaveText(term);
    await expect(page.locator('article.card .meaning')).toBeVisible();
    await expectCount(page, 0, 10);
    expect(await accountRecords(page, 'cards'), 'nothing hidden, nothing rated').toEqual([]);
  });

  test('a studied card hidden and restored in the Library keeps its memory, and no rating is added @C-STUDY-10', async ({
    learner: { page }
  }) => {
    await rateWithKeys(page, ['1']);
    const [studied] = await accountRecords(page, 'cards');
    await page.goto(`/library/${studied.id}`);
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.locator('dialog[open]').getByText('Hide from study').click();
    await expect(page.getByText('Hidden from study')).toBeVisible();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await page.getByRole('button', { name: 'Restore to study' }).click();
    await expect(page.getByText('Hidden from study')).toHaveCount(0);
    const [restored] = await accountRecords(page, 'cards');
    expect(restored.hidden).toBe(false);
    expect(restored.memory, 'the same memory as before it was hidden').toEqual(studied.memory);
    expect(await savedGrades(page)).toEqual([1]);
  });
});

test(
  'the daily goal stays checked through extra cards and offline reload, and Undo can take it back (R414)',
  { tag: ['@regression', '@C-STUDY-14'] },
  async ({ learner: { page } }) => {
    await offlineReady(page);
    await planOnly(page, 'en-25a21b87055a2684', 'en-c2adb87967270496');
    await page.reload();
    const header = page.locator('button.count');
    await expect(header).toHaveText('0 of 2 cards');
    await page.context().setOffline(true);
    await rateWithKeys(page, ['2', '2']);
    await expect(header).toHaveText('2 cards today');
    await expect(header.locator('svg')).toBeVisible();
    await expect(header).toHaveAccessibleName(/^Today’s plan is done/);
    await page.keyboard.press('z');
    await expect(header).toHaveText('1 of 2 cards');
    await expect.poll(() => filled(page)).toBeCloseTo(0.5, 2);
    await expect(header.locator('svg')).toHaveCount(0);
    // Undo restores the face that was rated.
    await cardAtRest(page);
    await expect(page.locator('article.card')).toHaveAttribute('data-face', 'answer');
    await page.keyboard.press('2');
    await page.getByRole('button', { name: 'Learn 10 more' }).click();
    await rateWithKeys(page, ['2']);
    await expect(header).toHaveText('3 cards today');
    await page.reload();
    await expect(header).toHaveText('3 cards today');
    await expect.poll(() => filled(page)).toBeCloseTo(1, 2);
    await expect(header.locator('svg')).toBeVisible();
    await expect(header).toHaveAccessibleName(/^Today’s plan is done/);
  }
);

test.describe('the daily plan at the top (0426)', () => {
  const tally = (page: Page) => page.locator('.count .tally');

  test('the plan keeps all four gesture totals one tap away, including Undo and a reload @smoke', async ({
    learner: { page }
  }) => {
    const totals = async (counts: string[]) => {
      await page.locator('button.count').click();
      const sheet = page.getByRole('dialog', { name: 'Today’s plan' });
      const rows = sheet.locator('.answers li');
      await expect(rows.locator('.answer-name')).toHaveText(['Missed it', 'Mastered', 'Knew it', 'Hidden']);
      expect(await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-kind')))).toEqual([
        'missed',
        'known',
        'knew',
        'hide'
      ]);
      await expect(rows.locator('.answer-count')).toHaveText(counts);
      await sheet.getByRole('button', { name: 'Got it' }).click();
      await expect(sheet).toHaveCount(0);
    };
    await cardAtRest(page);
    await totals(['0', '0', '0', '0']);
    await rateWithKeys(page, ['1']);
    await totals(['1', '0', '0', '0']);
    await rateWithKeys(page, ['2']);
    await totals(['1', '0', '1', '0']);
    await rateWithKeys(page, ['3']);
    await totals(['1', '1', '1', '0']);
    await page.getByRole('button', { name: 'Hide card' }).click();
    await page.locator('dialog[open] .btn-primary').click();
    await expectCount(page, 3, 9);
    await totals(['1', '1', '1', '1']);
    await toast(page).getByRole('button', { name: 'Undo' }).click();
    await expectCount(page, 3, 10);
    await totals(['1', '1', '1', '0']);
    await page.reload();
    await page.waitForSelector('article.card .hero');
    await totals(['1', '1', '1', '0']);
  });

  test(
    'one swipe changes its count once on arrival and Undo changes it back once (R171)',
    { tag: ['@regression', '@C-STUDY-14'] },
    async ({ learner: { page } }) => {
      await cardAtRest(page);
      await settle();
      const count = tally(page);
      await count.evaluate((el) => {
        const numbers: string[] = [];
        new MutationObserver(() => {
          numbers.push(el.textContent!.trim());
          el.setAttribute('data-changes', numbers.join(','));
        }).observe(el, { characterData: true, childList: true, subtree: true });
      });
      await swipeCard(page, 260, 0, { settle: 0 });
      await expect(page.locator('.result.flies')).toHaveCount(1);
      await expect(page.locator('.result.flies')).toHaveCount(0);
      await expect(count).toHaveText('1');
      expect(await count.getAttribute('data-changes')).toBe('1');
      await page.keyboard.press('z');
      await expect(count).toHaveText('0');
      expect(await count.getAttribute('data-changes')).toBe('1,0');
    }
  );

  test('what a swipe did flies into its count, which goes up as it lands; with Reduce Motion it fades where it is', async ({
    learner: { page }
  }) => {
    await cardAtRest(page);
    // Records the script animations of the result label and the counts
    await page.evaluate(() => {
      const seen: { kind: string; to: string }[] = [];
      (window as unknown as { seen: typeof seen }).seen = seen;
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (frames, options) {
        const el = this as HTMLElement;
        const list = Array.isArray(frames) ? (frames as Keyframe[]) : [];
        const kind = el.classList.contains('result') ? 'result' : el.classList.contains('tally') ? 'tally' : '';
        if (kind) seen.push({ kind, to: String(list.at(-1)?.transform ?? '') });
        return animate.call(this, frames, options);
      };
    });
    const seen = () => page.evaluate(() => (window as unknown as { seen: { kind: string; to: string }[] }).seen);
    await settle();
    await page.keyboard.press('2');
    await expect(page.locator('.result.flies')).toHaveCount(1);
    await expect(tally(page), 'not counted until it lands').toHaveText('0');
    await expect(tally(page)).toHaveText('1');
    const flights = await seen();
    const flight = flights.find((a) => a.kind === 'result')!;
    const [, dy] = /translate3d\((-?[\d.]+)px, (-?[\d.]+)px/.exec(flight.to)!.slice(1).map(Number);
    expect(dy, 'up to the counter').toBeLessThan(-100);
    expect(
      flights.some((a) => a.kind === 'tally'),
      'the count bumps as it lands'
    ).toBe(true);
    await expect(page.locator('.result')).toHaveCount(0);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await settle();
    await page.keyboard.press('2');
    await expect(tally(page), 'counted at once').toHaveText('2');
    await expect(page.locator('.result.flies')).toHaveCount(0);
  });
});

test.describe('end of a session', () => {
  test(
    'at the end of the round a summary waits: a missed card comes back only when the learner asks, then All done links to Progress (R380)',
    { tag: ['@regression', '@smoke', '@C-STUDY-13'] },
    async ({ learner: { page } }) => {
      await runFromAfternoon(page);
      await setNewCardsPerDay(page, 5);
      const missed = await heroText(page);
      await rateWithKeys(page, ['1', '2', '2', '3']);
      await showMeaning(page);
      await page.keyboard.press('2');
      // The round is over: no card comes back on its own, the summary says what happened instead
      await expect(page.getByRole('heading', { name: 'Round complete' })).toBeVisible();
      await expect(page.locator('article.card .hero')).toHaveCount(0);
      const summary = page.locator('.state .answers');
      await expect(summary.locator('[data-kind="missed"] .answer-count')).toHaveText('1');
      await expect(summary.locator('[data-kind="knew"] .answer-count')).toHaveText('3');
      await expect(summary.locator('[data-kind="known"] .answer-count')).toHaveText('1');
      await expect(page.getByRole('button', { name: 'Learn 10 more' })).toBeVisible();
      await page.getByRole('button', { name: 'Review the one you missed' }).click();
      await expect(page.locator('article.card .hero')).toHaveText(missed);
      await showMeaning(page);
      await page.keyboard.press('2');
      await expect(page.getByRole('heading', { name: 'All done for today' })).toBeVisible();
      await expect(page.getByRole('button', { name: /^Review the/ })).toHaveCount(0);
      await expect(summary.locator('[data-kind="knew"] .answer-count')).toHaveText('4');
      await page.getByRole('button', { name: 'See your progress' }).click();
      await page.waitForURL('**/progress');
    }
  );

  test(
    'studying never stops to wait: after the new ones the missed card is one tap away, then the plan says All done (R55)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await runFromAfternoon(page); // a learning step started near midnight would be due tomorrow
      await setNewCardsPerDay(page, 5);
      await expectCount(page, 0, 5);
      const missed = await heroText(page);
      await rateWithKeys(page, ['1']);
      const seen = [missed];
      for (let done = 2; done <= 5; done++) {
        const term = await heroText(page);
        expect(seen, 'the next new card, not one already seen').not.toContain(term);
        seen.push(term);
        await rateWithKeys(page, ['2']);
        await expectCount(page, done, 5);
      }
      // Its 10-minute step is not due yet, but the round is over, so the missed card comes at once when asked (0370)
      await page.getByRole('button', { name: 'Review the one you missed' }).click();
      await expect(page.locator('article.card .hero')).toHaveText(missed);
      await expect(page.locator('article.card[data-face="question"] .hero')).toBeVisible();
      await showMeaning(page);
      await page.keyboard.press('2');
      await expect(page.getByText('All done for today')).toBeVisible();
      await expectCount(page, 5, 5);
    }
  );

  test(
    'a missed card comes back only after the other cards, never twice in a row, and at most three times a day (R68)',
    { tag: ['@regression', '@C-STUDY-13'] },
    async ({ learner: { page } }) => {
      await runFromAfternoon(page); // a learning step started near midnight would be due tomorrow
      await setNewCardsPerDay(page, 5);
      const allDone = page.getByText('All done for today');
      const review = page.getByRole('button', { name: /^Review the/ });
      // Jean's session: every card missed, again and again, asking each time for the missed ones (0370)
      const shown: string[] = [];
      while (shown.length < 20) {
        await expect(
          page.locator('article.card[data-face="question"] .hero').or(allDone).or(review).first()
        ).toBeVisible();
        if (await allDone.isVisible()) break;
        if (await review.isVisible()) {
          await review.click();
          continue;
        }
        shown.push(await heroText(page));
        await rateWithKeys(page, ['1']);
      }
      expect(shown, 'five cards, three times each, then All done').toHaveLength(15);
      shown.forEach((term, n) => {
        const before = shown.slice(0, n).lastIndexOf(term);
        if (before < 0) return;
        expect(n - before, `${term} never twice in a row`).toBeGreaterThan(1);
        // While all five can come back, each waits for the four others
        if (n < 10) expect(n - before, `${term} came back after the four others`).toBe(5);
      });
      for (const term of new Set(shown)) expect(shown.filter((t) => t === term)).toHaveLength(3);
      await expectCount(page, 5, 5);
      expect(await comingBack(page)).toBe('');
    }
  );

  test('the last card of a session, missed, waits on the summary instead of coming straight back, even on a later visit', async ({
    learner: { page }
  }) => {
    await runFromAfternoon(page);
    await setNewCardsPerDay(page, 5);
    await rateWithKeys(page, ['2', '2', '2', '2']);
    const last = await heroText(page);
    await rateWithKeys(page, ['1']);
    await expect(page.getByRole('heading', { name: 'Round complete' })).toBeVisible();
    await expectCount(page, 5, 5);
    await comeBackAfter(page, 11 * 60_000);
    await expect(page.getByRole('heading', { name: 'Round complete' })).toBeVisible();
    await page.getByRole('button', { name: 'Review the one you missed' }).click();
    await expect(page.locator('article.card .hero')).toHaveText(last);
  });

  test('All done offers Keep going: rounds of new cards then come on their own, the plan stays done and the count goes on (decision 0110) @C-STUDY-15', async ({
    learner: { page }
  }) => {
    await finishSession(page, 5);
    await expect(plan(page)).toHaveAttribute('aria-label', /^Today’s plan is done\. 5 cards today/);
    await expect(page.locator('.completion')).toHaveText('5 of 5 cards');
    await expect(page.getByRole('button', { name: 'Learn 10 more' })).toBeInViewport({ ratio: 1 });
    await expect(plan(page).locator('svg')).toBeVisible();
    await expect.poll(() => filled(page)).toBeCloseTo(1, 2);
    await page.getByRole('button', { name: 'Learn 10 more' }).click();
    await expect(page.locator('article.card[data-face="question"] .hero')).toBeVisible();
    await expect(plan(page)).toHaveText('5 cards today');
    expect(await todaysPlan(page)).toHaveLength(15);
    await expect(plan(page), 'the plan stays done').toHaveAttribute('aria-label', /^Today’s plan is done/);
    // The whole round, then the next one comes without stopping at All done
    await rateWithKeys(page, Array<string>(10).fill('2'));
    await expect(page.locator('article.card[data-face="question"] .hero')).toBeVisible();
    await expect(page.getByText('All done for today')).toHaveCount(0);
    await expect(plan(page)).toHaveText('15 cards today');
    await expect.poll(() => filled(page)).toBeCloseTo(1, 2);
    expect(await todaysPlan(page)).toHaveLength(25);
    await page.reload();
    await page.waitForSelector('article.card .hero');
    await expect(plan(page)).toHaveText('15 cards today');
    expect(await todaysPlan(page), 'the rounds are kept on the phone').toHaveLength(25);
    await expect.poll(() => localCount(page, 'study.more')).toBe(1);
    await expect.poll(() => localCount(page, 'study.round')).toBe(1);
  });

  test(
    'after restoring today’s ratings without a plan, even a busy week allows another round offline (R170)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await finishSession(page, 5);
      await expect(page.getByRole('button', { name: 'Learn 10 more' })).toBeVisible();
      // 95 cards studied earlier, all due tomorrow: a round of 10 would take tomorrow past 100. They are cards of the
      // catalog: a card this release has no words for never comes up, so it does not weigh on the days ahead (0114).
      const inPlan = new Set(await todaysPlan(page));
      const earlier = [
        ...readFileSync(catalogFile(ROOT, fixtureCatalogEnv(ROOT)), 'utf8').matchAll(/^(en-[0-9a-f]+),/gm)
      ]
        .map((m) => m[1]!)
        .filter((id) => !inPlan.has(id))
        .slice(0, 95);
      expect(earlier).toHaveLength(95);
      await page.evaluate(async (ids) => {
        const shell = await new Promise<IDBDatabase>((resolve, reject) => {
          const r = indexedDB.open('fluent-shell');
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        });
        const account = await new Promise<{ id: string }>((resolve) => {
          const r = shell.transaction('kv').objectStore('kv').get('account');
          r.onsuccess = () => resolve(r.result);
        });
        shell.close();
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const r = indexedDB.open(`fluent-user-${account.id}`);
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        });
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        tomorrow.setHours(12, 0, 0, 0);
        const before = new Date(Date.now() - 3 * 86_400_000);
        const tx = db.transaction(['cards', 'meta'], 'readwrite');
        tx.objectStore('meta').delete('plan');
        for (const id of ids)
          tx.objectStore('cards').put({
            id,
            memory: {
              state: 2,
              dueAt: tomorrow,
              lastReviewAt: before,
              stability: 3,
              difficulty: 5,
              reps: 1,
              lapses: 0
            },
            hidden: false,
            updatedAt: before.getTime()
          });
        await new Promise((resolve) => (tx.oncomplete = resolve));
        db.close();
      }, earlier);
      await offlineReady(page);
      await page.context().setOffline(true);
      await page.reload();
      await page.getByRole('button', { name: 'Learn 10 more' }).click({ timeout: 5000 });
      await expect(page.locator('article.card .hero')).toBeVisible();
      // Restoring keeps today's five answers (0179). Only the ten new IDs belong to the extra round.
      const plan = await todaysPlan(page);
      expect(inPlan.size).toBe(5);
      expect(plan).toEqual(expect.arrayContaining([...inPlan]));
      expect(new Set(plan).size).toBe(plan.length);
      const added = plan.filter((id) => !inPlan.has(id));
      expect(added).toHaveLength(10);
      expect(added.filter((id) => earlier.includes(id))).toEqual([]);
    }
  );

  test(
    'raising the daily limit after studying keeps the finished cards in the count (R57)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await finishSession(page, 5);
      await expectCount(page, 5, 5);
      await setNewCardsPerDay(page, 10);
      await expectCount(page, 5, 10);
      await expect(page.locator('article.card[data-face="question"] .hero')).toBeVisible();
    }
  );

  test('zero daily new cards still allows a voluntary round @C-STUDY-15', async ({ learner: { page } }) => {
    await setNewCardsPerDay(page, 0);
    await page.getByRole('button', { name: 'Learn 10 more' }).click();
    await expect(plan(page)).toHaveText('0 cards today');
    await expect(plan(page).locator('svg')).toHaveCount(0);
    await rateWithKeys(page, ['2']);
    await expect(plan(page)).toHaveText('1 card today');
    await expect(plan(page).locator('svg')).toHaveCount(0);
    await expect(page.locator('article.card .hero')).toBeVisible();
  });

  test('reviews still come due with zero daily new cards @C-STUDY-12', async ({ learner: { page } }) => {
    await runFromAfternoon(page);
    const first = await heroText(page);
    await rateWithKeys(page, ['1']);
    await setNewCardsPerDay(page, 0);
    await expect(page.getByRole('button', { name: 'Learn 10 more' })).toBeVisible();
    await comeBackAfter(page, 11 * 60_000);
    await page.getByRole('button', { name: 'Review the one you missed' }).click();
    await expect(page.locator('article.card .hero')).toHaveText(first);
  });

  test('raising the daily limit adds new cards to today’s plan @C-STUDY-12', async ({ learner: { page } }) => {
    await setNewCardsPerDay(page, 15);
    await expectCount(page, 0, 15);
  });
});

test.describe('new cards at the learner’s level (decision 0082)', () => {
  // The catalog is graded on its way to the page, which Safari allows only without the service worker
  test.use({ serviceWorkers: 'block' });

  /** The learner's level as saved on the phone */
  const savedLevel = async (page: Page) =>
    (await accountRecords<{ cardsRated?: number; rating?: number }>(page, 'meta')).find((m) => 'cardsRated' in m);
  const levelRow = (page: Page) => page.locator('.metric', { hasText: 'New card difficulty' });

  test('the first 10 new cards are general ones that find the level, Undo takes an answer back, and then every topic comes @smoke @C-STUDY-16', async ({
    page,
    context
  }) => {
    const graded = new Map<string, Graded>();
    await gradeCatalog(context, graded);
    await signIn(page, uniqueEmail('level'));
    await page.goto('/progress');
    // Before the first rating, Progress says what it will show (decision 0090)
    await expect(page.getByRole('heading', { name: 'Your progress starts here' })).toBeVisible();
    await expect(levelRow(page)).toHaveCount(0);

    await page.goto('/');
    await showMeaning(page);
    await page.keyboard.press('2');
    await expectCount(page, 1, 10);
    await showMeaning(page);
    await page.keyboard.press('1');
    await expectCount(page, 2, 10);
    await expect.poll(async () => (await savedLevel(page))?.cardsRated).toBe(2);
    await cardAtRest(page);
    await page.keyboard.press('z');
    await expectCount(page, 1, 10);
    await expect.poll(async () => (await savedLevel(page))?.cardsRated, 'Undo puts the level back').toBe(1);
    // Undo brings the card back on its back, where it was rated
    await expect(page.locator('article.card .meaning')).toBeVisible();
    await page.keyboard.press('2');
    await expectCount(page, 2, 10);
    await page.goto('/progress');
    await expect(levelRow(page)).toContainText('Adjusting to your answers: 2 of 10 new cards');
    await page.goto('/');
    await expectCount(page, 2, 10);

    const allDone = page.getByText('All done for today');
    for (let n = 0; n < 8; n++) {
      await showMeaning(page);
      await wait(400);
      await page.keyboard.press('2');
      await wait(400);
    }
    await expect(allDone).toBeVisible();
    const firstAnswers = (await accountRecords<{ cardId: string; before: unknown }>(page, 'reviews')).filter(
      (r) => !r.before
    );
    expect(firstAnswers).toHaveLength(10);
    expect(
      firstAnswers.map((r) => graded.get(r.cardId)?.k ?? 'general'),
      'placement shows general cards only'
    ).toEqual(Array(10).fill('general'));
    expect((await savedLevel(page))?.rating, 'knowing every card keeps the top level').toBeGreaterThan(1625);

    await page.getByRole('button', { name: 'Learn 10 more' }).click();
    await expect(page.locator('article.card[data-face="question"] .hero')).toBeVisible();
    const answered = new Set(firstAnswers.map((r) => r.cardId));
    const next = (await todaysPlan(page)).filter((id) => !answered.has(id));
    expect(next).toHaveLength(10);
    expect(
      next.some((id) => graded.get(id)?.k),
      'after placement, new cards come from every topic'
    ).toBe(true);

    await page.goto('/progress');
    await expect(levelRow(page)).toContainText('Adjusted by your first answer to each new card');
    await expect(levelRow(page).locator('.m-value')).toHaveText('Very difficult');
  });
});

test(
  'Undo leaves the next meaning and its play button clear after a quick turn (R342)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await cardAtRest(page);
    await offlineReady(page);
    await turnOnTranslationAssistance(page);
    // Offline keeps the next new card fixed after the first answer changes the learner’s level (0082).
    await planOnly(page, 'en-94e8e0d63793da01', 'en-72b159c96e2505ed');
    await page.goto('/');
    await cardAtRest(page);
    await page.context().setOffline(true);
    const term = await heroText(page);
    await page.keyboard.press('2');
    const notice = toast(page);
    await expect(notice).toContainText('Knew it');
    await expect(page.locator('article.card .hero')).toHaveText('kludge');
    await showMeaning(page);
    await expect(notice).toBeVisible();
    const undo = (await notice.boundingBox())!;
    const meaning = page.locator('article.card .meaning');
    const line = await meaning.evaluate((el) => {
      const words = document.createRange();
      words.selectNodeContents(el);
      return words.getClientRects()[0]!.top;
    });
    expect.soft(undo.y + undo.height, 'read from the first word').toBeLessThanOrEqual(line);
    const play = (await page.locator('article.card .original .mini').first().boundingBox())!;
    expect.soft(undo.y + undo.height, 'space for Play').toBeLessThanOrEqual(play.y);
    await notice.getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('article.card .hero')).toHaveText(term);
  }
);

test('Study keeps the expression and voice together, gives the meaning priority and leaves the actions in place', async ({
  learner: { page }
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedDemoHistory(page);
  await useInterface(page, 'Português', 'pt-BR');
  await page.goto('/');
  await cardAtRest(page);
  const card = page.locator('article.card');
  const rect = async (selector: string) => (await card.locator(selector).boundingBox())!;
  const hero = await rect('.hero');
  const voice = await rect('.audio');
  const actions = await rect('.pad');
  const reading = await rect('.reading');
  const above = hero.y - reading.y;
  const below = reading.y + reading.height - voice.y - voice.height;
  expect(Math.abs(above - below)).toBeLessThanOrEqual(32);
  expect(voice.x).toBe(hero.x);
  expect(voice.width).toBe(hero.width);
  await showMeaning(page);
  await expect(card.locator('.translate')).toBeVisible();
  expect(await rect('.pad')).toEqual(actions);
  const meaning = await rect('.meaning');
  const example = await rect('.example');
  expect(meaning.x).toBe(hero.x);
  expect(example.x).toBe(hero.x);
  const size = async (selector: string) =>
    card.locator(selector).evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(await size('.meaning')).toBeGreaterThan(await size('.example'));
  expect(example.y - meaning.y - meaning.height).toBeGreaterThanOrEqual(28);
  const translate = await rect('.translate');
  expect(translate.y + translate.height).toBeLessThan(actions.y);
  await expect(card).not.toHaveClass(/text-scrolls/);
});

test(
  'after the last new card, Study shows the next review offline without offering a nonexistent restore (R358)',
  { tag: '@regression' },
  async ({ learner: { page }, context }) => {
    await offlineReady(page);
    await runFromAfternoon(page);
    await coverCatalog(page, 'due tomorrow');
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'No new cards left' })).toBeVisible();
    const state = page.locator('article .state');
    await expect.soft(state).not.toContainText(/hidden|restore/i);
    await expect.soft(state).toContainText('Your next review is tomorrow.');
    await expect(state.getByRole('button')).toHaveCount(0);
  }
);

test(
  'when every card is hidden offline, Study offers the way back without claiming a completed plan (R359)',
  { tag: '@regression' },
  async ({ learner: { page }, context }) => {
    await offlineReady(page);
    await coverCatalog(page, 'hidden');
    await context.setOffline(true);
    await page.reload();
    const state = page.locator('article .state');
    await expect(state).toBeVisible();
    await expect.soft(state.getByRole('heading')).toHaveText('No new cards left');
    await expect(state.locator('.completion')).toHaveCount(0);
    await expect(state.getByRole('button', { name: 'Learn 10 more' })).toHaveCount(0);
    await state.getByRole('button', { name: 'See hidden cards' }).click({ timeout: 5000 });
    await expect(page.getByRole('radio', { name: 'Hidden', exact: true })).toBeChecked();
    await expect(page.locator('.entry').first()).toBeVisible();
  }
);
