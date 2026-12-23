/**
 * Gestures (decisions 0030, 0059 and 0290): a gesture demonstration on the first card instead of a tour, the swipe layout, edge swipe back,
 * haptics, and what each rating did (decision 0020).
 */
import { DEMO_HOLD_MS } from '../../apps/learner/src/lib/study/gesture-demo.ts';
import type { Page } from '@playwright/test';
import {
  addExpression,
  coverCatalog,
  offlineReady,
  cardAtRest,
  heroText,
  openTab,
  planOnly,
  screenSettled,
  settingsSaved,
  showGestureDemo,
  showMeaning,
  startRound,
  swipeCard,
  useInterface,
  wait,
  WHOLE_IPHONE_15
} from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';

/** A new card ignores input for a moment after it arrives */
const settle = () => wait(600);

/**
 * Records, in order, each swipe whose name the card shows during the gesture demonstration (its label fades in and
 * out) with the face the card is on then, and every motion of the card itself, from the next page load on
 */
async function watchDemo(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen = window as unknown as { demoNames: string[]; demoFaces: (string | null)[]; demoCard: string[] };
    seen.demoNames = [];
    seen.demoFaces = [];
    seen.demoCard = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (this: Element, ...args: Parameters<Element['animate']>) {
      const frames = (Array.isArray(args[0]) ? args[0] : []) as Keyframe[];
      const way = /\blabel-(left|right|up|down)\b/.exec(this.getAttribute('class') ?? '')?.[1];
      if (way && this.closest('article.card') && frames.some((f) => f.opacity === 1)) {
        seen.demoNames.push(way);
        seen.demoFaces.push(this.closest('article.card')!.getAttribute('data-face'));
      }
      if (this.matches('.stage .card')) seen.demoCard.push(frames.map((f) => f.transform ?? 'fade').join(' > '));
      return animate.apply(this, args);
    };
  });
}

const demoNames = (page: Page) => page.evaluate(() => (window as unknown as { demoNames: string[] }).demoNames);
const demoFaces = (page: Page) =>
  page.evaluate(() => (window as unknown as { demoFaces: (string | null)[] }).demoFaces);
const prompts = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('fluent.prompts') ?? '{}') as Record<string, unknown>);
const catcher = (page: Page) => page.locator('.catcher');
const skip = (page: Page) => page.getByRole('button', { name: 'Skip the gesture demonstration' });
/** The whole demonstration takes about ten seconds */
const DEMO_TIMEOUT = 20_000;

test.describe('the gesture demonstration on a phone’s first card', () => {
  test.use({ viewport: WHOLE_IPHONE_15 });

  test('a hand shows each swipe’s name in order on the front, then turns the card and back, and acts on nothing @C-STUDY-20', async ({
    learner: { page }
  }) => {
    await expect(page.locator('dialog[open]'), 'no tour to close first').toHaveCount(0);
    await addExpression(page, 'step up', 'Take responsibility');
    await watchDemo(page);
    await showGestureDemo(page);
    const card = page.locator('article.card');
    await expect(catcher(page), 'it starts by itself').toBeAttached();
    await expect(skip(page), 'Skip stands where More actions was').toBeVisible();
    await expect(page.getByRole('button', { name: 'More actions' })).toHaveCount(0);
    await expect(card, 'it shows the four swipes first, before the card is turned').toHaveAttribute(
      'data-face',
      'question'
    );
    await expect(card, 'then the hand turns the card to its back').toHaveAttribute('data-face', 'answer', {
      timeout: DEMO_TIMEOUT
    });
    await expect(catcher(page), 'then it ends by itself').toHaveCount(0, { timeout: DEMO_TIMEOUT });
    expect(await demoNames(page), 'Knew it, Missed it, Mastered, Hide card, where the layout puts them').toEqual([
      'right',
      'left',
      'up',
      'down'
    ]);
    expect(await demoFaces(page), 'every name shows on the front, which can already be swiped').toEqual([
      'question',
      'question',
      'question',
      'question'
    ]);
    await expect(card, 'and it leaves the card on its front').toHaveAttribute('data-face', 'question');
    expect(await heroText(page)).toBe('step up');
    await expect(page.locator('.toast'), 'nothing rated or hidden').toHaveCount(0);
    await expect(page.getByRole('button', { name: 'More actions' })).toBeVisible();
    expect(await prompts(page)).toMatchObject({ gestureDemoShown: true });
    await page.reload();
    await cardAtRest(page);
    await wait(1500);
    await expect(catcher(page), 'once on a phone').toHaveCount(0);
  });

  test('a touch, a key or Skip stops it at once and leaves the card as it was @C-STUDY-20', async ({
    learner: { page }
  }) => {
    await addExpression(page, 'step up', 'Take responsibility');
    await showGestureDemo(page);
    const card = page.locator('article.card');
    await expect(catcher(page)).toBeAttached();
    // A drag across the card, started while the hand plays, only stops it
    const box = (await card.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 160, box.y + box.height / 3, { steps: 8 });
    await page.mouse.up();
    await expect(catcher(page)).toHaveCount(0);
    await expect(card, 'still on its front').toHaveAttribute('data-face', 'question');
    await cardAtRest(page);
    expect(await card.evaluate((el) => getComputedStyle(el).transform)).toBe('none');
    await expect(page.locator('.toast'), 'nothing rated or hidden').toHaveCount(0);
    expect(await prompts(page)).toMatchObject({ gestureDemoShown: true });

    // Show the gestures plays it again; a key stops it and does nothing else (2 would be Knew it)
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.locator('dialog[open]').getByText('Show the gestures').click();
    await expect(catcher(page)).toBeAttached();
    await page.keyboard.press('2');
    await expect(catcher(page)).toHaveCount(0);
    await expect(card).toHaveAttribute('data-face', 'question');

    await page.getByRole('button', { name: 'More actions' }).click();
    await page.locator('dialog[open]').getByText('Show the gestures').click();
    await skip(page).click();
    await expect(catcher(page)).toHaveCount(0);
    await expect(card).toHaveAttribute('data-face', 'question');
    expect(await heroText(page)).toBe('step up');
    await expect(page.locator('.toast'), 'nothing rated or hidden').toHaveCount(0);
  });

  test(
    'a tap on the card while the hand plays stops it and turns the card, so the first touch is not spent (R518)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await addExpression(page, 'step up', 'Take responsibility');
      await showGestureDemo(page);
      const card = page.locator('article.card');
      await expect(catcher(page)).toBeAttached();
      await expect(card).toHaveAttribute('data-face', 'question');
      const box = (await card.boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 3);
      await expect(catcher(page)).toHaveCount(0);
      await expect(card, 'the same tap turned it over').toHaveAttribute('data-face', 'answer');
      await expect(card.getByText('Take responsibility')).toBeVisible();
      await expect(page.locator('.toast'), 'nothing rated or hidden').toHaveCount(0);
      await expect(page.getByRole('button', { name: 'More actions' })).toBeVisible();
    }
  );

  test('a tap on a rating button while the hand plays only stops it: nothing is rated @C-STUDY-20', async ({
    learner: { page }
  }) => {
    await addExpression(page, 'step up', 'Take responsibility');
    await showGestureDemo(page);
    const card = page.locator('article.card');
    await expect(catcher(page)).toBeAttached();
    const box = (await page
      .getByRole('button', { name: /Knew it/ })
      .first()
      .boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(catcher(page)).toHaveCount(0);
    await wait(600);
    await cardAtRest(page);
    await expect(card, 'still on its front').toHaveAttribute('data-face', 'question');
    await expect(page.locator('.toast'), 'nothing rated or hidden').toHaveCount(0);
    expect(await heroText(page)).toBe('step up');
  });

  test('Show the gestures in the Swipe guide plays it in the learner’s own layout', async ({ learner: { page } }) => {
    await page.goto('/settings/swipe-guide');
    await page.locator('button.row', { hasText: 'Swipe left' }).click();
    await page.locator('dialog[open] button[role=radio]', { hasText: 'Knew it' }).click();
    await settingsSaved(page, { gestures: { left: 'knew', right: 'missed' } });
    await watchDemo(page);
    await page.reload();
    await page.getByRole('button', { name: 'Show the gestures' }).click();
    await page.waitForURL((url) => url.pathname === '/');
    await expect(catcher(page)).toBeAttached();
    await expect(catcher(page)).toHaveCount(0, { timeout: DEMO_TIMEOUT });
    expect(await demoNames(page)).toEqual(['left', 'right', 'up', 'down']);
  });

  test('with Reduce Motion nothing travels: the names fade in and out where they are', async ({
    learner: { page }
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await addExpression(page, 'step up', 'Take responsibility');
    await watchDemo(page);
    await showGestureDemo(page);
    await expect(catcher(page)).toBeAttached();
    await expect(catcher(page)).toHaveCount(0, { timeout: DEMO_TIMEOUT });
    expect(await demoNames(page)).toEqual(['right', 'left', 'up', 'down']);
    const moves = await page.evaluate(() => (window as unknown as { demoCard: string[] }).demoCard);
    expect(moves.join('\n'), 'the card never slides, tilts or turns edge-on').not.toMatch(/translate|rotate/);
  });
});

test.describe('the first card', () => {
  test(
    'at 320 pt and 130% text two lines of the meaning stay in sight, and the four answers stay on the card (R145)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      const term = 'read between the lines of a contract';
      await addExpression(page, term, 'Find what is meant but not said, in a contract or in a negotiation');
      await useInterface(page, 'Português', 'pt-BR');
      // The audit's phone: 320 × 568 with the browser's zoom at 130%
      await page.setViewportSize({ width: 320, height: 568 });
      await page.goto('/');
      await page.evaluate(() => (document.documentElement.style.zoom = '1.3'));
      await cardAtRest(page);
      expect(await heroText(page)).toBe(term);
      await showMeaning(page);
      const seen = await page.evaluate(() => {
        const reading = document.querySelector<HTMLElement>('article.card .reading')!;
        const area = reading.getBoundingClientRect();
        const bottom =
          Math.min(area.bottom, document.querySelector('article.card')!.getBoundingClientRect().bottom) -
          (reading.classList.contains('scrolls') ? 22 : 0);
        const range = document.createRange();
        range.selectNodeContents(document.querySelector('article.card .meaning')!);
        const rects = [...range.getClientRects()];
        const tops = [...new Set(rects.map((r) => Math.round(r.top)))];
        const lines = tops.map((top) => rects.find((r) => Math.round(r.top) === top)!);
        const card = document.querySelector('article.card')!.getBoundingClientRect();
        const buttons = [...document.querySelectorAll('article.card .pad button')].map((b) =>
          b.getBoundingClientRect()
        );
        return {
          lines: lines.length,
          inSight: lines.filter((r) => r.top >= area.top - 1 && r.bottom <= bottom + 1).length,
          buttonsInCard:
            buttons.length === 4 && buttons.every((b) => b.left >= card.left - 1 && b.right <= card.right + 1)
        };
      });
      expect(seen.inSight, 'lines of the meaning in sight').toBeGreaterThanOrEqual(Math.min(2, seen.lines));
      expect(seen.buttonsInCard, 'the four answers stay on the card').toBe(true);
      // With whole-card scrolling (0163), each of the four buttons must be reachable.
      for (const action of await page.locator('article.card .pad button').all()) {
        await action.scrollIntoViewIfNeeded();
        await expect(action).toBeInViewport({ ratio: 0.99 });
      }
    }
  );

  test(
    'on the smallest phone the front, scrolled to its end, stays clear of the fade at the card’s foot (R91)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await page.setViewportSize({ width: 320, height: 480 });
      await useInterface(page, 'Português', 'pt-BR');
      await page.goto('/');
      await cardAtRest(page);
      const reading = page.locator('article.card .reading');
      await reading.evaluate((el) => el.scrollTo(0, el.scrollHeight));
      const scrolls = await reading.evaluate((el) => el.classList.contains('scrolls'));
      const area = (await reading.boundingBox())!;
      const end = area.y + area.height - (scrolls ? 22 : 0); // the reading area's mask (Study.svelte, .reading.scrolls)
      for (const part of ['.hero', '.play']) {
        const shown = page.locator(`article.card ${part}`);
        if (!(await shown.isVisible())) continue;
        const box = (await shown.boundingBox())!;
        expect(box.y + box.height, `${part} above the fade`).toBeLessThanOrEqual(end + 1);
      }
    }
  );

  test(
    'on a short phone the first card opens with its expression in sight, readable to its end and covered by nothing (R94)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      // A personal expression with a meaning leads the plan: a long one, as about one card in six is
      const term = 'read between the lines of a contract';
      await addExpression(page, term, 'Find what is meant but not said');
      await useInterface(page, 'Português', 'pt-BR');
      const box = async (selector: string) => (await page.locator(`article.card ${selector}`).boundingBox())!;
      for (const [where, size, zoom] of [
        ['an installed iPhone SE', { width: 375, height: 667 }, 1],
        ['an iPhone SE in Safari, under its bars', { width: 375, height: 553 }, 1],
        ['an iPhone 16 Pro in Safari, under its bars', { width: 402, height: 720 }, 1],
        ['the smallest phone', { width: 320, height: 480 }, 1],
        ['130% text', { width: 390, height: 640 }, 1.3]
      ] as const) {
        await page.setViewportSize(size);
        await page.goto('/');
        if (zoom !== 1) await page.evaluate((z) => (document.documentElement.style.zoom = String(z)), zoom);
        await cardAtRest(page);
        expect(await heroText(page)).toBe(term);
        const reading = page.locator('article.card .reading');
        const area = await box('.reading');
        expect((await box('.hero')).y, `${where}: the expression opens in sight`).toBeGreaterThanOrEqual(area.y - 1);
        await page.locator('article.card .hero').click({ trial: true }); // nothing covers it: a tap turns the card
        await reading.evaluate((el) => el.scrollTo(0, el.scrollHeight));
        const scrolls = await reading.evaluate((el) => el.classList.contains('scrolls'));
        const end = area.y + area.height - (scrolls ? 22 : 0); // a reading area that scrolls fades out its last 22 px
        const hero = await box('.hero');
        expect(hero.y + hero.height, `${where}: its end clear of the fade`).toBeLessThanOrEqual(end + 1);
      }
    }
  );

  test(
    'the front’s first frame is the one it settles on, so the first card never opens one way and then jumps (R103)',
    { tag: ['@regression', '@C-STUDY-07', '@frames'] },
    async ({ learner: { page } }) => {
      const term = 'read between the lines of a contract';
      await addExpression(page, term, 'Find what is meant but not said');
      await useInterface(page, 'Português', 'pt-BR');
      // An iPhone SE in Safari, under its bars (R94)
      await page.setViewportSize({ width: 375, height: 553 });
      // A callback for the next frame, set as the front appears, runs before that frame is laid out and its size
      // observers report: what it sees is what the first frame with the card shows
      await page.addInitScript(() => {
        const seen = window as unknown as { firstFrame?: { over: number; fades: boolean } };
        new MutationObserver((_, observer) => {
          const reading = document.querySelector<HTMLElement>('article.card .reading');
          if (!reading?.querySelector('.hero')) return;
          observer.disconnect();
          requestAnimationFrame(() => {
            seen.firstFrame = {
              over: reading.scrollHeight - reading.clientHeight,
              fades: reading.classList.contains('scrolls')
            };
          });
        }).observe(document, { childList: true, subtree: true });
      });
      await page.goto('/');
      await cardAtRest(page);
      await wait(500);
      expect(await heroText(page)).toBe(term);
      const { first, settled } = await page.evaluate(() => {
        const reading = document.querySelector<HTMLElement>('article.card .reading')!;
        return {
          first: (window as unknown as { firstFrame?: { over: number; fades: boolean } }).firstFrame,
          settled: { over: reading.scrollHeight - reading.clientHeight, fades: reading.classList.contains('scrolls') }
        };
      });
      expect(first, 'the first frame with the card was seen').toBeDefined();
      expect(first!.fades, 'the fade is there, or not, from the first frame').toBe(settled.fades);
      expect(Math.abs(first!.over - settled.over), 'the text does not move after the first frame').toBeLessThanOrEqual(
        1
      );
    }
  );
});

test.describe('swipe layout', () => {
  test('the Swipe guide shows the four swipes; choosing the other rating swaps the sides, and study follows', async ({
    learner: { page }
  }) => {
    await page.goto('/settings/study');
    await page.getByText('Swipe guide').click();
    await page.waitForURL('**/settings/swipe-guide');
    await expect(
      page.getByText('Tap the card to turn it over, and again to turn it back.', { exact: false })
    ).toBeVisible();
    await expect(page.locator('.rows .value')).toHaveText(['Missed it', 'Knew it', 'Mastered', 'Hide card']);
    await expect(page.locator('button.row', { hasText: 'Swipe up' }), 'up is a choice too').toContainText('Mastered');
    await expect(page.locator('button.row', { hasText: 'Swipe down' }), 'and so is down').toContainText('Hide card');
    await expect(page.getByText('Reset to the default layout')).toHaveCount(0);
    await page.locator('button.row', { hasText: 'Swipe left' }).click();
    await page.locator('dialog[open] button[role=radio]', { hasText: 'Knew it' }).click();
    await expect(page.locator('.rows .value')).toHaveText(['Knew it', 'Missed it', 'Mastered', 'Hide card']);
    await settingsSaved(page, { gestures: { left: 'knew', right: 'missed', up: 'known', down: 'hide' } });
    await page.goto('/');
    await page.waitForSelector('article.card');
    await showMeaning(page);
    await expect(page.locator('article.card button.rating'), 'the buttons sit on the side of their swipe').toHaveText([
      'Knew it',
      'Missed it'
    ]);
    await swipeCard(page, -260, 0);
    await expect(page.locator('.toast')).toContainText('Knew it');
    await settle();
    // Keys belong to ratings, wherever they live: 1 is Missed it
    await showMeaning(page);
    await page.keyboard.press('1');
    await expect(page.locator('.toast')).toContainText('Missed it');
  });

  test('any swipe can carry any action: the swipe that had it takes the one it leaves, and every action keeps a swipe @C-STUDY-09', async ({
    learner: { page }
  }) => {
    await page.goto('/settings/swipe-guide');
    await page.locator('button.row', { hasText: 'Swipe left' }).click();
    const choices = page.locator('dialog[open] button[role=radio]');
    await expect(choices, 'the four actions are offered').toHaveText([/Missed it/, /Knew it/, /Mastered/, /Hide card/]);
    await expect(choices.nth(0)).toHaveAttribute('aria-checked', 'true');
    await expect(choices.nth(3), 'an action says where it is now').toContainText('Swipe down');
    await choices.nth(3).click();
    // Hide card moves to the left, and Missed it takes the swipe down that Hide card left
    await expect(page.locator('.rows .value')).toHaveText(['Hide card', 'Knew it', 'Mastered', 'Missed it']);
    await settingsSaved(page, { gestures: { left: 'hide', right: 'knew', up: 'known', down: 'missed' } });
    await page.locator('button.row', { hasText: 'Swipe up' }).click();
    await page.locator('dialog[open] button[role=radio]', { hasText: 'Knew it' }).click();
    await expect(page.locator('.rows .value')).toHaveText(['Hide card', 'Mastered', 'Knew it', 'Missed it']);
    await settingsSaved(page, { gestures: { left: 'hide', right: 'known', up: 'knew', down: 'missed' } });
  });

  test(
    'study follows a layout of the learner’s own: swipes, buttons and keys do what their swipe carries (R220)',
    { tag: ['@regression', '@C-STUDY-09'] },
    async ({ learner: { page } }) => {
      await page.goto('/settings/swipe-guide');
      await page.locator('button.row', { hasText: 'Swipe left' }).click();
      await page.locator('dialog[open] button[role=radio]', { hasText: 'Hide card' }).click();
      await settingsSaved(page, { gestures: { left: 'hide', right: 'knew', up: 'known', down: 'missed' } });
      // A scrolling answer reserves vertical drags for reading. Exercise that case in the next test.
      await addExpression(page, 'take stock', 'Assess a situation.');
      await page.goto('/');
      await page.waitForSelector('article.card');
      await cardAtRest(page);
      await expect(page.locator('article.card .hero')).toHaveText('take stock');
      await showMeaning(page);
      await expect(page.locator('article.card button.rating')).toHaveText(['Hide card', 'Knew it']);
      await expect(page.locator('article.card button.slot')).toHaveText(['Mastered', 'Missed it']);
      await expect(page.locator('article.card button.rating-left')).toHaveAttribute('aria-keyshortcuts', 'H');
      await expect(page.locator('article.card button.slot-down')).toHaveAttribute('aria-keyshortcuts', '1');
      // A drag left now names Hide card and asks first, as Hide card does
      const term = await heroText(page);
      await swipeCard(page, -260, 0);
      const sheet = page.locator('dialog[open]');
      await expect(sheet.getByRole('heading', { name: /^Hide “.+”\?$/ })).toBeVisible();
      await sheet.getByRole('button', { name: 'Cancel' }).click();
      await expect(sheet).toHaveCount(0);
      await cardAtRest(page);
      expect(await heroText(page), 'Cancel keeps the card').toBe(term);
      // A swipe down is Missed it: it rates, and does not ask
      await expect(page.locator('article.card')).not.toHaveClass(/text-scrolls/);
      await swipeCard(page, 0, 260);
      await expect(page.locator('.toast')).toContainText('Missed it');
      await settle();
      // Keys belong to actions: 3 is Mastered, H hides, wherever they live
      await showMeaning(page);
      await page.keyboard.press('3');
      await expect(page.locator('.toast')).toContainText('Mastered');
      await settle();
      await page.keyboard.press('H');
      await page.locator('dialog[open] .btn-primary').click();
      await expect(page.locator('.toast')).toContainText('Card hidden');
    }
  );

  test('while the text scrolls, up and down are the text’s whatever they carry, and the buttons still act', async ({
    learner: { page }
  }) => {
    await page.goto('/settings/swipe-guide');
    await page.locator('button.row', { hasText: 'Swipe up' }).click();
    await page.locator('dialog[open] button[role=radio]', { hasText: 'Missed it' }).click();
    await settingsSaved(page, { gestures: { left: 'known', right: 'knew', up: 'missed', down: 'hide' } });
    await page.setViewportSize({ width: 320, height: 480 });
    await page.goto('/');
    await page.waitForSelector('article.card');
    await cardAtRest(page);
    const term = await heroText(page);
    await showMeaning(page);
    await expect(page.locator('article.card.text-scrolls')).toHaveCount(1);
    await swipeCard(page, 0, -220);
    expect(await heroText(page), 'a swipe up scrolled the text and did not rate').toBe(term);
    await expect(page.locator('.toast')).toHaveCount(0);
    await page.getByRole('button', { name: 'Missed it' }).click();
    await expect(page.locator('.toast')).toContainText('Missed it');
  });

  test('a layout saved with two sides keeps them, with Mastered up and Hide card down as before', async ({
    learner: { page }
  }) => {
    await page.evaluate(() =>
      indexedDB.databases().then((dbs) => {
        const name = dbs.map((d) => d.name ?? '').find((n) => n.startsWith('fluent-user-'))!;
        localStorage.setItem(
          `fluent.prefs.pending.${name}`,
          JSON.stringify({ gestures: { left: 'knew', right: 'missed' }, swipeGuideSeen: true })
        );
      })
    );
    await page.reload();
    await page.waitForSelector('article.card');
    await expect(page.locator('dialog[open]'), 'nothing to tell: nothing changed for them').toHaveCount(0);
    await showMeaning(page);
    await expect(page.locator('article.card button.rating')).toHaveText(['Knew it', 'Missed it']);
    await expect(page.locator('article.card button.slot')).toHaveText(['Mastered', 'Hide card']);
  });

  test('Reset restores the default layout', async ({ learner: { page } }) => {
    await page.goto('/settings/swipe-guide');
    await page.locator('button.row', { hasText: 'Swipe right' }).click();
    await page.locator('dialog[open] button[role=radio]', { hasText: 'Missed it' }).click();
    await expect(page.locator('.rows .value')).toHaveText(['Knew it', 'Missed it', 'Mastered', 'Hide card']);
    await page.getByText('Reset to the default layout').click();
    await expect(page.locator('.rows .value')).toHaveText(['Missed it', 'Knew it', 'Mastered', 'Hide card']);
    await expect(page.getByText('Reset to the default layout')).toHaveCount(0);
  });
});

test.describe('installed iPhone app', () => {
  test.use({ userAgent: IPHONE_UA });

  test.beforeEach(async ({ context }) => {
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'standalone', { get: () => true });
      delete (Navigator.prototype as { vibrate?: unknown }).vibrate;
    });
  });

  async function edgeDrag(page: Page, to: number, { release = true, y = 420 } = {}): Promise<void> {
    await page.mouse.move(6, y);
    await page.mouse.down();
    for (let i = 1; i <= 14; i++) {
      await page.mouse.move(6 + ((to - 6) * i) / 14, y + i);
      await wait(16);
    }
    if (release) {
      await page.mouse.up();
      await wait(650);
    }
  }

  test('a drag from the left edge pulls the screen back like a native app', async ({ learner: { page } }) => {
    await openTab(page, 'Settings');
    await page.locator('.row', { hasText: 'Study' }).first().click();
    await page.waitForURL('**/settings/study');
    await page.getByText('Swipe guide').click();
    await page.waitForURL('**/settings/swipe-guide');
    await screenSettled(page);

    await edgeDrag(page, 70);
    expect(page.url()).toMatch(/\/settings\/swipe-guide$/);
    await expect(page.locator('.layer.under')).toHaveCount(0);

    // Count geometry reads on the animated stack itself, not unrelated screen layout: one when the drag starts,
    // none while it follows the finger or at release, and one more only if the viewport changes mid-drag.
    await page.locator('.stack').evaluate((stack) => {
      let reads = 0;
      const counted = () => stack.setAttribute('data-test-width-reads', String(++reads));
      for (const name of ['clientWidth', 'offsetWidth'] as const) {
        const proto = name === 'clientWidth' ? Element.prototype : HTMLElement.prototype;
        const getter = Object.getOwnPropertyDescriptor(proto, name)!.get!;
        Object.defineProperty(stack, name, {
          configurable: true,
          get() {
            counted();
            return getter.call(stack);
          }
        });
      }
      const rect = stack.getBoundingClientRect.bind(stack);
      stack.getBoundingClientRect = () => {
        counted();
        return rect();
      };
    });
    await edgeDrag(page, 250, { release: false });
    await expect(page.locator('.layer.under')).toHaveCount(1);
    await expect(page.locator('.stack')).toHaveAttribute('data-test-width-reads', '1');
    await page.mouse.up();
    await page.waitForURL(/\/settings\/study$/);
    await expect(page.locator('.layer')).toHaveCount(1);
    await expect(page.locator('.stack')).toHaveAttribute('data-test-width-reads', '1');

    await expect(page.getByRole('button', { name: 'Swipe guide' })).toBeFocused();
    // The phone turns, or Safari's bars move, while the finger is down: the width is read again and the drag still
    // finishes cleanly.
    await page.getByText('Swipe guide').click();
    await page.waitForURL('**/settings/swipe-guide');
    await screenSettled(page);
    const size = page.viewportSize()!;
    await edgeDrag(page, 250, { release: false });
    await page.setViewportSize({ width: size.width - 20, height: size.height });
    const reads = () => page.locator('.stack').getAttribute('data-test-width-reads').then(Number);
    await expect.poll(reads).toBeGreaterThanOrEqual(3);
    await expect(page.locator('.layer.under')).toHaveCount(1);
    await page.mouse.up();
    await page.waitForURL(/\/settings\/study$/);
    await expect(page.locator('.layer')).toHaveCount(1);
    await page.setViewportSize(size);
    await page.getByRole('button', { name: 'Back' }).click();
    await page.waitForURL(/\/settings$/);

    // A tab's first screen has no Back, so the drag leaves it where it is (decision 0084). It starts on a group's
    // title, so a mouse that goes up over a row does not tap it.
    await screenSettled(page);
    const title = (await page.locator('.group-title').first().boundingBox())!;
    await edgeDrag(page, 260, { y: Math.round(title.y + title.height / 2) - 7 });
    expect(new URL(page.url()).pathname).toBe('/settings');
    await expect(page.locator('.layer')).toHaveCount(1);
    await openTab(page, 'Study');
    await edgeDrag(page, 260);
    expect(new URL(page.url()).pathname).toBe('/');
    await expect(page.locator('.layer')).toHaveCount(1);
  });

  test('crossing the commit distance ticks the iPhone haptic switch', async ({ learner: { page } }) => {
    await showMeaning(page);
    await swipeCard(page, 260, 0);
    await expect(page.locator('input[switch]')).toHaveCount(1);
  });
});

test.describe('Android', () => {
  test.beforeEach(({ browserName }) =>
    test.skip(browserName !== 'chromium', 'Android phones run Chrome (checked 2026-12-22)')
  );

  test('a light vibration marks the commit point, and there is no edge swipe (Android has its own back)', async ({
    learner: { page }
  }) => {
    await page.evaluate(() => {
      (window as unknown as { __buzz: number[] }).__buzz = [];
      navigator.vibrate = ((p: number) => (
        (window as unknown as { __buzz: number[] }).__buzz.push(p),
        true
      )) as Navigator['vibrate'];
    });
    await showMeaning(page);
    await swipeCard(page, 260, 0);
    expect(await page.evaluate(() => (window as unknown as { __buzz: number[] }).__buzz.length)).toBeGreaterThanOrEqual(
      1
    );
    await page.goto('/settings');
    await page.mouse.move(6, 420);
    await page.mouse.down();
    for (let i = 1; i <= 14; i++) await page.mouse.move(6 + i * 18, 420);
    await page.mouse.up();
    await wait(600);
    expect(new URL(page.url()).pathname).toBe('/settings');
  });
});

test.describe('what each swipe did (decision 0020)', () => {
  const results = (page: Page) => page.locator('.results .result');

  /** The computed colour of a design token, as getComputedStyle reports colours */
  async function tone(page: Page, token: string): Promise<string> {
    return page.evaluate((name) => {
      const probe = document.createElement('span');
      probe.style.color = `var(${name})`;
      document.body.append(probe);
      const colour = getComputedStyle(probe).color;
      probe.remove();
      return colour;
    }, token);
  }

  test('the action pops in on the side of the swipe, in its own colour, then flies into its count (0111)', async ({
    learner: { page }
  }) => {
    await showMeaning(page);
    await swipeCard(page, 260, 0, { settle: 0 });
    const result = results(page);
    await expect(result).toHaveCount(1);
    await expect(result).toHaveText('Knew it');
    await expect(result).toHaveAttribute('data-exit', 'right');
    const box = (await result.boundingBox())!;
    const card = (await page.locator('article.card').boundingBox())!;
    expect(box.x + box.width / 2, 'starts on the right of the card').toBeGreaterThan(card.x + card.width / 2);
    expect(await result.evaluate((el) => getComputedStyle(el).color)).toBe(await tone(page, '--act-knew'));
    // Not the rise and fade of 0020 any more: one flight to the counter at the top, which counts it as it lands
    await expect(result).toHaveClass(/\bflies\b/);
    expect(await result.evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
    expect(await result.evaluate((el) => el.getAnimations().length)).toBe(1);
    await expect(result, 'gone after about a second').toHaveCount(0, { timeout: 3000 });
    await expect(page.locator('.count .tally')).toHaveText('1');

    await wait(500);
    await showMeaning(page);
    await swipeCard(page, -260, 0, { settle: 0 });
    await expect(results(page)).toHaveText('Missed it');
    await expect(results(page)).toHaveAttribute('data-exit', 'left');
    expect(await results(page).evaluate((el) => getComputedStyle(el).color)).toBe(await tone(page, '--act-missed'));
  });

  // Up is the card's only while its text fits (0095). Safari's test screen is short enough for the text to scroll, and
  // resizing an open page is not enough there, so this swipe opens on a whole iPhone screen like the others.
  test.describe(() => {
    test.use({ viewport: WHOLE_IPHONE_15 });
    test('a swipe up rises from the middle as Mastered, in the tone of a rating you knew', async ({
      learner: { page }
    }) => {
      await cardAtRest(page);
      await expect(page.locator('article.card.text-scrolls'), 'the text fits').toHaveCount(0);
      await swipeCard(page, 0, -240, { settle: 0 });
      await expect(results(page)).toHaveText('Mastered');
      await expect(results(page)).toHaveAttribute('data-exit', 'up');
      expect(await results(page).evaluate((el) => getComputedStyle(el).color)).toBe(await tone(page, '--act-knew'));
      await expect(page.locator('.toast')).toContainText('Mastered');
    });
  });

  test('it follows the swipe layout, for the buttons and the keyboard too', async ({ learner: { page } }) => {
    await page.goto('/settings/swipe-guide');
    await page.locator('button.row', { hasText: 'Swipe right' }).click();
    await page.locator('dialog[open] button[role=radio]', { hasText: 'Missed it' }).click();
    await expect(page.locator('.rows .value')).toHaveText(['Knew it', 'Missed it', 'Mastered', 'Hide card']);
    await settingsSaved(page, { gestures: { left: 'knew', right: 'missed' } });
    await page.goto('/');
    await page.waitForSelector('article.card');

    await showMeaning(page);
    await swipeCard(page, 260, 0, { settle: 0 });
    await expect(results(page)).toHaveText('Missed it');
    await expect(results(page)).toHaveAttribute('data-exit', 'right');
    await expect(results(page)).toHaveCount(0, { timeout: 3000 });

    await wait(500);
    await showMeaning(page);
    await page.keyboard.press('2');
    await expect(results(page), 'Knew it now lives on the left').toHaveAttribute('data-exit', 'left');
    await expect(results(page)).toHaveText('Knew it');
    await expect(results(page)).toHaveCount(0, { timeout: 3000 });

    await wait(500);
    await showMeaning(page);
    await page.locator('article.card button.rating-right').click();
    await expect(results(page)).toHaveAttribute('data-exit', 'right');
    await expect(results(page)).toHaveText('Missed it');
  });

  test('Settings turns it off, and the choice is kept', async ({ learner: { page } }) => {
    await page.goto('/settings/study');
    const toggle = page.getByRole('switch', { name: 'Show what each swipe did' });
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await settingsSaved(page, { swipeFeedback: false });
    await page.reload();
    await expect(page.getByRole('switch', { name: 'Show what each swipe did' })).toHaveAttribute(
      'aria-checked',
      'false'
    );
    await openTab(page, 'Study');
    await page.waitForSelector('article.card');
    await wait(500);
    await showMeaning(page);
    await swipeCard(page, 260, 0, { settle: 0 });
    await expect(page.locator('.toast')).toContainText('Knew it');
    await wait(300);
    await expect(results(page)).toHaveCount(0);
  });

  test('with reduced motion it fades where it appears, without moving @C-STUDY-08 @frames', async ({
    learner: { page }
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await showMeaning(page);
    await swipeCard(page, 260, 0, { settle: 0 });
    await expect(results(page)).toHaveText('Knew it');
    expect(await results(page).evaluate((el) => getComputedStyle(el).animationName)).toMatch(/result-fade$/);
  });
});

test.describe('the last card of a round (decisions 0020 and 0111)', () => {
  /** A round of five, four of them rated with swipes: the last card is on screen and at rest */
  async function toLastCard(page: Page): Promise<void> {
    await startRound(page, 5);
    for (let rated = 0; rated < 4; rated++) await swipeCard(page, 260, 0);
    await cardAtRest(page);
  }

  test(
    'the summary comes with its count, and no label lands on its buttons (R519)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await toLastCard(page);
      await swipeCard(page, 260, 0, { settle: 0 });
      await expect(page.locator('.completion')).toHaveText('5 of 5 cards');
      // The header counts what the summary counts, at once, not a second later when a label has flown up to it
      expect(await page.locator('.count .tally').textContent()).toBe('5');
      await expect(page.locator('.results .result'), 'no label over the summary').toHaveCount(0);
      await wait(600);
      await expect(page.locator('.results .result'), 'none comes later either').toHaveCount(0);
      // With no label to say it, the toast names what the swipe did
      await expect(page.locator('.toast')).toContainText('Knew it');
      await expect(page.locator('.toast')).not.toHaveClass(/\bcompact\b/);
    }
  );

  test(
    'no blank card lies where the summary will come up while the last card leaves (R520)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await toLastCard(page);
      type Frame = { summary: boolean; beneath: number };
      await page.evaluate(() => {
        const frames: Frame[] = ((window as unknown as { frames: Frame[] }).frames = []);
        const record = () => {
          const under = document.querySelector('.under-card');
          frames.push({
            summary: !!document.querySelector('.state'),
            beneath: under ? Number(getComputedStyle(under).opacity) : 0
          });
          requestAnimationFrame(record);
        };
        requestAnimationFrame(record);
      });
      await swipeCard(page, 260, 0, { settle: 0 });
      await expect(page.locator('.completion')).toBeVisible();
      const leaving = (await page.evaluate(() => (window as unknown as { frames: Frame[] }).frames)).filter(
        (frame) => !frame.summary
      );
      expect(leaving.length, 'frames were seen while the card left').toBeGreaterThan(3);
      // The card beneath is for the next card. Nothing follows the last one, so it is gone before the summary comes.
      expect(leaving.at(-1)!.beneath).toBe(0);
    }
  );
});

test.describe('card motion: a coin turn between the faces, a slide for every rating (decisions 0072 and 0127)', () => {
  /**
   * Records the keyframes of every motion of the study card and its turning copy, as `transform` or `fade` per frame,
   * so a release too fast to sample is still seen.
   */
  async function watchCard(page: Page): Promise<() => Promise<string>> {
    await page.evaluate(() => {
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (this: Element, ...args: Parameters<Element['animate']>) {
        if (this.matches('.stage .card')) {
          const frames = args[0] as Keyframe[];
          const log = document.body.dataset.turns ?? '';
          document.body.dataset.turns = log + frames.map((f) => f.transform ?? 'fade').join(' > ') + '\n';
        }
        return animate.apply(this, args);
      };
    });
    return () =>
      page.evaluate(() => {
        const log = document.body.dataset.turns ?? '';
        delete document.body.dataset.turns;
        return log;
      });
  }

  /** Every distance a recorded motion moves the card along `axis`, in px */
  const moves = (frames: string, axis: 'x' | 'y') =>
    [...frames.matchAll(axis === 'x' ? /translate3d\((-?[\d.]+)px, 0/g : /translate3d\(0(?:px)?, (-?[\d.]+)px/g)].map(
      (m) => Number(m[1])
    );

  // Missed it is swiped here from the back; from the front, below (decision 0096).
  // Down hides, after the same question Hide card asks.
  for (const [action, dx, dy, face] of [
    ['Knew it', 160, 0, 'question'],
    ['Missed it', -160, 0, 'answer'],
    ['Mastered', 0, -200, 'question'],
    ['Card hidden', 0, 200, 'answer']
  ] as const) {
    // Up and down move the card only while its text fits (decision 0059). Safari's test screen is short enough for a
    // long back to scroll, so the vertical swipes open on a whole iPhone screen, as in study.spec.ts (resizing the
    // page once it is open is not enough in Safari)
    test.describe(() => {
      if (dy) test.use({ viewport: WHOLE_IPHONE_15 });
      test(
        `a swipe for ${action} slides the card away with the finger, the next card rises in, and Undo slides it back from that side; none of it turns like a coin (R70)`,
        { tag: ['@regression', '@C-STUDY-06', '@frames'] },
        async ({ learner: { page } }) => {
          await cardAtRest(page);
          const term = await heroText(page);
          const card = page.locator('article.card');
          if (face === 'answer') await showMeaning(page);
          await cardAtRest(page);
          if (dy) await expect(page.locator('article.card.text-scrolls'), 'the text fits').toHaveCount(0);
          const read = await watchCard(page);
          const box = (await card.boundingBox())!;
          const x = box.x + box.width / 2;
          const y = box.y + box.height / 3;
          await page.mouse.move(x, y);
          await page.mouse.down();
          await page.mouse.move(x + dx, y + dy, { steps: 8 });
          const held = () =>
            card.evaluate((el) => {
              const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
              return { x: Math.round(m.m41), y: Math.round(m.m42), flat: m.is2D };
            });
          // Sideways and down the card is where the finger is; up it slows near the top, so its label stays in sight
          const toward = (moved: number, finger: number) =>
            finger > 0
              ? moved === finger
              : finger < 0
                ? moved < 0 && Math.abs(moved) >= Math.abs(finger) / 4
                : moved === 0;
          await expect
            .poll(async () => {
              const at = await held();
              return { sideways: dx ? at.x === dx : at.x === 0, vertical: toward(at.y, dy), flat: at.flat };
            }, 'the card moves with the finger, flat on the screen')
            .toEqual({ sideways: true, vertical: true, flat: true });
          if (dy < 0) {
            const label = (await card.locator('.label-up').boundingBox())!;
            expect(label.y, 'the label of a swipe up stays on the screen').toBeGreaterThanOrEqual(0);
          }
          await page.mouse.up();
          if (action === 'Card hidden') await page.locator('dialog[open] .btn-primary').click();
          await expect(page.locator('.toast')).toContainText(action);
          const axis = dx ? 'x' : 'y';
          const away = dx || dy;
          const screen = axis === 'x' ? page.viewportSize()!.width : page.viewportSize()!.height;
          const frames = await read();
          expect(frames, 'no coin turn').not.toMatch(/rotate[XY]|perspective/);
          expect(
            moves(frames, axis).some((d) => Math.sign(d) === Math.sign(away) && Math.abs(d) >= screen),
            'it slides off the screen the way the finger went'
          ).toBe(true);
          expect(frames, 'the next card rises in from beneath').toContain('scale(');
          await cardAtRest(page);
          await page.keyboard.press('z');
          await expect(card.locator('.hero')).toHaveText(term);
          await expect(card).toHaveAttribute('data-face', face);
          const back = await read();
          expect(back, 'no coin turn').not.toMatch(/rotate[XY]|perspective/);
          expect(
            moves(back, axis).some((d) => Math.sign(d) === Math.sign(away) && Math.abs(d) >= screen),
            'Undo brings it back from the side it left by'
          ).toBe(true);
          await expect(page.locator('.card-copy')).toHaveCount(0);
        }
      );
    });
  }

  // Decision 0096: Missed it rates from the front as the other ratings do, in every language, and the card never turns
  for (const [language, code, missed, release] of [
    ['English', 'en', 'Missed it', 'Release to rate'],
    ['Português', 'pt-BR', 'Não lembrei', 'Solte para avaliar'],
    ['Español', 'es', 'No lo recordé', 'Suelta para evaluar'],
    ['Français', 'fr', 'Oublié', 'Relâchez pour évaluer']
  ] as const) {
    test(`in ${language}, Missed it swiped on the front says ${release}, rates and slides the card away to the left without turning it, and Undo brings it back on its front`, async ({
      learner: { page }
    }) => {
      await cardAtRest(page);
      if (code !== 'en') {
        await useInterface(page, language, code);
        await page.goto('/');
      }
      const term = await heroText(page);
      const card = page.locator('article.card');
      await cardAtRest(page);
      await expect(card).toHaveAttribute('data-face', 'question');
      const read = await watchCard(page);
      const box = (await card.boundingBox())!;
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 3;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x - 200, y, { steps: 10 });
      await expect(card).toHaveAttribute('data-armed', 'true');
      await expect(card.locator('.label-left .label-armed')).toHaveText(release);
      await page.mouse.up();
      await expect(page.locator('.toast')).toContainText(missed);
      await expect.poll(() => heroText(page), 'the next card').not.toBe(term);
      const frames = await read();
      expect(frames, 'no coin turn').not.toMatch(/rotate[XY]|perspective/);
      expect(
        moves(frames, 'x').some((d) => d < 0 && Math.abs(d) >= page.viewportSize()!.width),
        'it slides off the screen to the left'
      ).toBe(true);
      await cardAtRest(page);
      await page.keyboard.press('z');
      await expect(card.locator('.hero')).toHaveText(term);
      await expect(card, 'back on the face it was rated from').toHaveAttribute('data-face', 'question');
      await expect(page.locator('.card-copy')).toHaveCount(0);
    });
  }

  test('with Reduce Motion, Missed it on the front fades the card out and rates it, with no turn and no slide (0096)', async ({
    learner: { page }
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await cardAtRest(page);
    const term = await heroText(page);
    const card = page.locator('article.card');
    await cardAtRest(page);
    const read = await watchCard(page);
    await swipeCard(page, -260, 0);
    await expect(page.locator('.toast')).toContainText('Missed it');
    await expect.poll(() => heroText(page)).not.toBe(term);
    const frames = await read();
    expect(frames, 'no coin turn').not.toMatch(/rotate[XY]|perspective/);
    // Every motion the card made is a fade: no translate, scale or rotate in any of its keyframes
    expect(frames, 'it fades').toContain('fade');
    expect(frames, 'nothing slides, rises or turns').toMatch(/^(fade( > fade)*\n)+$/);
    await cardAtRest(page);
    await page.keyboard.press('z');
    await expect(card.locator('.hero')).toHaveText(term);
    await expect(card, 'Undo brings it back on its front: it was rated there, not turned first').toHaveAttribute(
      'data-face',
      'question'
    );
  });

  test('Reduce Motion fades every motion of the card: the turn, the slide away and Undo (0127) @C-STUDY-08 @frames', async ({
    learner: { page }
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await cardAtRest(page);
    const term = await heroText(page);
    const read = await watchCard(page);
    await showMeaning(page);
    await swipeCard(page, 210, 0);
    await expect(page.locator('.toast')).toContainText('Knew it');
    await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('article.card .hero')).toHaveText(term);
    await expect(page.locator('article.card .meaning')).toBeVisible();
    const frames = await read();
    expect(frames, 'the turn moved too').toMatch(/^fade > fade\n/);
    expect(frames, 'opacity only').toMatch(/^(fade( > fade)*\n)+$/);
  });

  test('after scrolling a long answer, the next card and Undo start at the top', async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 320, height: 480 });
    await showMeaning(page);
    // The whole face scrolls when two lines no longer fit above the ratings (0163).
    const reading = page.locator('article.card.together, article.card:not(.together) .reading');
    await reading.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    const top = () => reading.evaluate((el) => el.scrollTop);
    await expect.poll(top).toBeGreaterThan(0);
    await page.keyboard.press('2');
    await expect(page.locator('article.card')).toHaveAttribute('data-face', 'question');
    await expect.poll(top).toBe(0);
    await page.keyboard.press('z');
    await expect(page.locator('article.card .meaning')).toBeVisible();
    await expect(page.locator('.card-copy')).toHaveCount(0);
    await expect.poll(top).toBe(0);
  });
});

test(
  'the card only suggests swipes that can act on the current face (R204)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.goto('/settings/swipe-guide');
    await page.locator('button.row', { hasText: 'Swipe down' }).click();
    await page.locator('dialog[open] button[role=radio]', { hasText: 'Missed it' }).click();
    await settingsSaved(page, { gestures: { left: 'hide', right: 'knew', up: 'known', down: 'missed' } });
    // A personal answer leaves the next expression in the plan (0082). Both faces must really need to scroll.
    await addExpression(page, 'in plain terms', 'Use simple words to explain something that is hard to understand.');
    await planOnly(page, new URL(page.url()).pathname.split('/').at(-1)!, 'en-c2adb87967270496');
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/');
    const card = page.locator('article.card');
    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
    await showMeaning(page);
    await expect(card).toHaveClass(/text-scrolls/);
    await expect.soft(card.locator('.slot-up svg')).toBeHidden();
    await expect.soft(card.locator('.slot-down svg')).toBeHidden();
    await expect(card.locator('.rating-right svg')).toBeVisible();
    await card.locator('.rating-right').click();
    await expect(card.locator('.hero')).toHaveText('the law of diminishing returns');
    await expect(card).toHaveClass(/text-scrolls/);
    await expect(card.locator('.slot-up svg')).toBeHidden();
    await expect(card.locator('.slot-down svg')).toBeHidden();
    await page.setViewportSize(WHOLE_IPHONE_15);
    await page.evaluate(() => document.documentElement.style.removeProperty('font-size'));
    await expect(card).not.toHaveClass(/text-scrolls/);
    await expect(card.locator('.slot-up svg')).toBeVisible();
    await expect(card.locator('.slot-down svg')).toBeVisible();
    await expect(card.locator('.slot-down')).toHaveAccessibleName('Missed it');
  }
);
test(
  'the card and release label keep their own stacking contexts through a drag (R297)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    const card = page.locator('article.card');
    const label = card.locator('.label-left .label-armed');
    await cardAtRest(page);
    const stable = async () => {
      for (const el of [card, label, page.locator('.under-card')])
        expect(await el.evaluate((node) => getComputedStyle(node).isolation)).toBe('isolate');
    };
    await stable();
    const box = (await card.boundingBox())!;
    const x = box.x + box.width / 2,
      y = box.y + box.height / 3;
    await page.mouse.move(x, y);
    await page.mouse.down();
    try {
      for (const armed of [false, true, false]) {
        await page.mouse.move(x - box.width * (armed ? 0.4 : 0.15), y, { steps: 6 });
        await expect(label).toHaveCSS('opacity', armed ? '1' : '0');
        await stable();
      }
    } finally {
      await page.mouse.up();
    }
  }
);

test('the still copy of a card that leaves is not measured again by the word fitter (0560)', async ({
  learner: { page }
}) => {
  await cardAtRest(page);
  // The fitter marks each block it measures with data-measure-words for a moment
  await page.evaluate(() => {
    const seen = window as unknown as { measuredCopy: number };
    seen.measuredCopy = 0;
    new MutationObserver((changes) => {
      for (const change of changes) if ((change.target as Element).closest('.card-copy')) seen.measuredCopy++;
    }).observe(document.querySelector('.stage')!, {
      attributes: true,
      attributeFilter: ['data-measure-words'],
      subtree: true
    });
  });
  await swipeCard(page, 200, 0);
  await expect(page.locator('.toast')).toContainText('Knew it');
  await cardAtRest(page);
  expect(await page.evaluate(() => (window as unknown as { measuredCopy: number }).measuredCopy)).toBe(0);
});

/**
 * Records how each next card comes up (any live card motion that starts scaled) and how each copy of the card looks
 * as it is laid down
 */
async function watchArrival(page: Page): Promise<() => Promise<{ arrivals: string[]; copies: string[] }>> {
  await page.evaluate(() => {
    const w = window as unknown as { arrivals: string[]; copies: string[] };
    w.arrivals = [];
    w.copies = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (this: Element, ...args: Parameters<Element['animate']>) {
      const frames = Array.isArray(args[0]) ? (args[0] as Keyframe[]) : [];
      if (this.matches('article.card') && String(frames[0]?.transform ?? '').includes('scale')) {
        const stack = document.querySelector('.under-card');
        const plate = stack ? getComputedStyle(stack).transform : 'none';
        const from = new DOMMatrixReadOnly(String(frames[0]!.transform));
        const lay = plate === 'none' ? null : new DOMMatrixReadOnly(plate);
        const opaque = !frames.some((f) => 'opacity' in f);
        w.arrivals.push(
          JSON.stringify({
            opaque,
            stacked: plate !== 'none',
            fromStack:
              !!lay &&
              Math.abs(from.a - lay.a) < 1e-3 &&
              Math.abs(from.d - lay.d) < 1e-3 &&
              Math.abs(from.f - lay.f) < 0.05
          })
        );
      }
      return animate.apply(this, args);
    };
    new MutationObserver((changes) => {
      for (const change of changes)
        for (const node of change.addedNodes)
          if (node instanceof HTMLElement && node.classList.contains('card-copy')) {
            const card = document.querySelector('article.card') as HTMLElement;
            w.copies.push(
              JSON.stringify({
                swipe: node.dataset.swipe ?? '',
                armed: node.dataset.armed ?? '',
                shadow: getComputedStyle(node).boxShadow === getComputedStyle(card).boxShadow
              })
            );
          }
    }).observe(document.querySelector('.stage')!, { childList: true, subtree: true });
  });
  return () =>
    page.evaluate(() => {
      const { arrivals, copies } = window as unknown as { arrivals: string[]; copies: string[] };
      return { arrivals, copies };
    });
}

test(
  'the next card comes up from the stack fully opaque, from exactly where the card beneath it lay (R481)',
  { tag: ['@regression', '@C-STUDY-07', '@frames'] },
  async ({ learner: { page } }) => {
    await cardAtRest(page);
    const read = await watchArrival(page);
    // Held until the card beneath lies still, lifted: its place is then one number, whichever clock reads it
    await swipeCard(page, 200, 0, { held: true });
    await expect(page.locator('.toast')).toContainText('Knew it');
    await cardAtRest(page);
    await page.keyboard.press('1');
    await expect(page.locator('.toast')).toContainText('Missed it');
    await cardAtRest(page);
    const { arrivals } = await read();
    expect(arrivals).toHaveLength(2);
    // Opaque: nothing shows through it. Stacked: the card beneath lies smaller and lower. From the stack: it starts there.
    for (const arrival of arrivals)
      expect(JSON.parse(arrival)).toEqual({ opaque: true, stacked: true, fromStack: true });
  }
);

test(
  'the next card starts where the card beneath lies, also when its lift ends as the answer is saved (R583)',
  { tag: ['@regression', '@C-STUDY-07', '@frames'] },
  async ({ learner: { page } }) => {
    await cardAtRest(page);
    // A lift slow enough to be under way at the release. Then the page is kept busy past its end in the same moment the
    // rating is saved, so no frame is drawn in between: a slow phone at the wrong time.
    await page.addStyleTag({ content: '.under-card { transition-duration: 1.2s !important; }' });
    const read = await watchArrival(page);
    await page.evaluate(() => {
      const seen = window as unknown as { liftEnded: boolean };
      seen.liftEnded = false;
      let lifted = 0;
      document.querySelector('.under-card')!.addEventListener('transitionrun', () => (lifted ||= performance.now()));
      const open = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function (this: IDBDatabase, ...args: Parameters<typeof open>) {
        const saving = open.apply(this, args);
        saving.addEventListener('complete', () => {
          if (args[1] !== 'readwrite' || !lifted || seen.liftEnded) return;
          // By the page's clock: asking the lift itself would stop its own for the rest of this turn
          seen.liftEnded = performance.now() < lifted + 1200;
          while (performance.now() < lifted + 1300);
        });
        return saving;
      };
    });
    await swipeCard(page, 200, 0, { settle: 0 });
    await expect(page.locator('.toast')).toContainText('Knew it');
    await cardAtRest(page);
    expect(await page.evaluate(() => (window as unknown as { liftEnded: boolean }).liftEnded)).toBe(true);
    const { arrivals } = await read();
    expect(arrivals.map((a) => JSON.parse(a))).toEqual([{ opaque: true, stacked: true, fromStack: true }]);
  }
);

test(
  'a card let go past the threshold flies off still showing its label and its shadow (R482)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await cardAtRest(page);
    const read = await watchArrival(page);
    await swipeCard(page, -200, 0);
    await expect(page.locator('.toast')).toContainText('Missed it');
    const { copies } = await read();
    expect(copies.map((c) => JSON.parse(c))).toEqual([{ swipe: 'left', armed: 'true', shadow: true }]);
  }
);

// Down is the card's only while its text fits. A three-line expression can scroll on Safari's test screen (R204).
test.describe(() => {
  test.use({ viewport: WHOLE_IPHONE_15 });
  test(
    'cancelling Hide brings the card back without a release instruction (R503)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await cardAtRest(page);
      const term = await heroText(page);
      await expect(page.locator('article.card.text-scrolls'), 'the text fits').toHaveCount(0);
      await swipeCard(page, 0, 260);
      const sheet = page.locator('dialog[open]');
      await expect(sheet.getByRole('heading', { name: /^Hide “.+”\?$/ })).toBeVisible();
      const card = page.locator('article.card');
      await expect(card).toHaveAttribute('data-armed', 'true');
      // Observe the very start of the return, even if no frame fits between it and rest.
      const returning = await card.evaluateHandle((node) => {
        const labels: string[] = [];
        const reverse = Animation.prototype.reverse;
        Animation.prototype.reverse = function () {
          if ((this.effect as KeyframeEffect)?.target === node) {
            labels.push(node.getAttribute('data-swipe') ?? '');
            Animation.prototype.reverse = reverse;
          }
          reverse.call(this);
        };
        return labels;
      });
      await sheet.getByRole('button', { name: 'Cancel' }).click();
      await expect(sheet).toHaveCount(0);
      await cardAtRest(page);
      expect(await returning.evaluate((labels) => labels)).toEqual(['']);
      expect(await heroText(page)).toBe(term);
    }
  );
});

test(
  'Show the gestures starts from the answer and leaves the same card unrated, even offline (R366)',
  { tag: '@regression' },
  async ({ learner: { page }, context }) => {
    await offlineReady(page);
    const term = await heroText(page);
    await context.setOffline(true);
    await showMeaning(page);
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('button', { name: 'Show the gestures' }).click();
    await expect(skip(page)).toBeVisible({ timeout: 3500 });
    await skip(page).click();
    await cardAtRest(page);
    expect(await heroText(page)).toBe(term);
    await expect(page.locator('article.card')).toHaveAttribute('data-face', 'question');
    await expect(page.locator('button.count')).toHaveAttribute('aria-label', /^Today’s plan: 0 of 10 cards/);
    await page.goto('/settings/swipe-guide');
    await screenSettled(page);
    await expect(page.getByRole('button', { name: 'Show the gestures' })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: /Swipe down/ })).toBeInViewport({ ratio: 1 });
  }
);

test(
  'with no visible card the menu opens the swipe guide instead of promising a demonstration (R367)',
  { tag: '@regression' },
  async ({ learner: { page }, context }) => {
    await offlineReady(page);
    await coverCatalog(page, 'hidden');
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('.state-title')).toHaveText('No new cards left');
    await page.getByRole('button', { name: 'More actions' }).click();
    await expect.soft(page.getByRole('button', { name: 'Show the gestures' })).toHaveCount(0, { timeout: 1000 });
    await page.getByRole('button', { name: 'Swipe guide' }).click({ timeout: 2500 });
    await expect(page.getByRole('button', { name: /Swipe right/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Show the gestures' })).toHaveCount(0);
  }
);

test(
  'a replay requested just before a rating never starts on the next card (R368)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await cardAtRest(page);
    const term = await heroText(page);
    await page.getByRole('button', { name: 'More actions' }).click();
    // Fire the demonstration timer inside the outgoing rating, regardless of the animation speed.
    await page.evaluate((hold) => {
      const start = window.setTimeout;
      window.setTimeout = ((fn: TimerHandler, ms?: number, ...args: unknown[]) => {
        if (ms !== hold || typeof fn !== 'function') return start(fn, ms, ...args);
        window.setTimeout = start;
        window.addEventListener(
          'demo-ready',
          (e) => {
            e.preventDefault();
            fn(...args);
          },
          { once: true }
        );
        return 1_000_000;
      }) as typeof window.setTimeout;
    }, DEMO_HOLD_MS);
    await page.locator('dialog[open]').getByText('Show the gestures').click();
    await page.evaluate(() => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '2', bubbles: true }));
      if (window.dispatchEvent(new Event('demo-ready', { cancelable: true }))) throw Error('No replay timer');
    });
    await expect.poll(() => heroText(page)).not.toBe(term);
    await cardAtRest(page);
    await wait(DEMO_HOLD_MS * 2);
    expect(await skip(page).count()).toBe(0);
    await expect(catcher(page)).toHaveCount(0);
  }
);

test(
  'the counters keep their stacking contexts as a swipe lands (R376)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await cardAtRest(page);
    const counters = page.locator('.count .tally');
    await expect(counters).toHaveCount(1);
    // A stable context avoids rebuilding layout at the end of the bump (0295, 0342).
    // Check both ends without depending on how many frames the runner delivers.
    const contexts = () => counters.evaluateAll((els) => els.map((el) => getComputedStyle(el).isolation));
    const before = await contexts();
    await settle();
    await swipeCard(page, 260, 0, { settle: 0 });
    const counted = page.locator('.tally');
    await expect(counted).toHaveText('1');
    await counted.evaluate(async (el) => {
      await Promise.all(el.getAnimations().map((a) => a.finished));
    });
    expect(await contexts()).toEqual(before);
    expect(before).toEqual(['isolate']);
  }
);
