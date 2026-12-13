/**
 * Gestures (decision 0030): hints on the card instead of a tour, the swipe layout of the back, the note for learners
 * who used the four swipes, edge swipe back, haptics, and what each rating did (decision 0020).
 */
import type { Page } from '@playwright/test';
import { screenSettled, settingsSaved, swipeCard, wait } from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';

async function reveal(page: Page): Promise<void> {
  await page.click('button.show');
  await expect(page.locator('article.card .meaning')).toBeVisible();
}

/** A new card ignores input for a moment after it arrives */
const settle = () => wait(600);
const tip = (page: Page) => page.locator('article.card .foot .tip');

test.describe('hints on the card', () => {
  test('the first cards carry short hints instead of a tour, and Show tips brings them back', async ({
    learner: { page }
  }) => {
    await expect(page.locator('dialog[open]'), 'no tour to close first').toHaveCount(0);
    await expect(tip(page)).toHaveText('Tap or swipe sideways to check.');
    for (let i = 0; i < 3; i++) {
      await reveal(page);
      await expect(tip(page)).toHaveText('Did you remember it?');
      await page.locator('button.rating-right').click();
      await expect(page.locator('.toast')).toContainText('Knew it');
      await settle();
    }
    await expect(tip(page), 'gone after three ratings').toHaveCount(0);
    await settingsSaved(page, { tipsLeft: 0 });
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.locator('dialog[open]').getByText('Show tips').click();
    await expect(tip(page)).toHaveText('Tap or swipe sideways to check.');
  });
});

test.describe('swipe layout', () => {
  test('the Swipe guide shows the two sides of the back; choosing the other rating swaps them, and study follows', async ({
    learner: { page }
  }) => {
    await page.goto('/settings');
    await page.getByText('Swipe guide').click();
    await page.waitForURL('**/settings/swipe-guide');
    await expect(page.locator('.rows .value')).toHaveText(['Missed it', 'Knew it']);
    await expect(page.getByText('Reset to the default layout')).toHaveCount(0);
    await page.locator('button.row', { hasText: 'Swipe left' }).click();
    await page.locator('dialog[open] button[role=radio]', { hasText: 'Knew it' }).click();
    await expect(page.locator('.rows .value')).toHaveText(['Knew it', 'Missed it']);
    await settingsSaved(page, { gestures: { left: 'knew', right: 'missed' } });
    await page.goto('/');
    await page.waitForSelector('article.card');
    await reveal(page);
    await expect(page.locator('button.rating'), 'the buttons sit on the side of their swipe').toHaveText([
      'Knew it',
      'Missed it'
    ]);
    await swipeCard(page, -260, 0);
    await expect(page.locator('.toast')).toContainText('Knew it');
    await settle();
    // Keys belong to ratings, wherever they live: 1 is Missed it
    await reveal(page);
    await page.keyboard.press('1');
    await expect(page.locator('.toast')).toContainText('Missed it');
  });

  test('Reset restores the default layout', async ({ learner: { page } }) => {
    await page.goto('/settings/swipe-guide');
    await page.locator('button.row', { hasText: 'Swipe right' }).click();
    await page.locator('dialog[open] button[role=radio]', { hasText: 'Missed it' }).click();
    await expect(page.locator('.rows .value')).toHaveText(['Knew it', 'Missed it']);
    await page.getByText('Reset to the default layout').click();
    await expect(page.locator('.rows .value')).toHaveText(['Missed it', 'Knew it']);
    await expect(page.getByText('Reset to the default layout')).toHaveCount(0);
  });
});

test.describe('learners who used the four swipes', () => {
  /** Saves a four-way layout from before decision 0030, as the phone kept it, and starts the app again */
  async function oldLayout(page: Page, layout: Record<string, string>): Promise<void> {
    await page.evaluate((gestures) => {
      return indexedDB.databases().then((dbs) => {
        const name = dbs.map((d) => d.name ?? '').find((n) => n.startsWith('fluent-user-'))!;
        localStorage.setItem(`fluent.prefs.pending.${name}`, JSON.stringify({ gestures, swipeGuideSeen: true }));
      });
    }, layout);
    await page.reload();
    await page.waitForSelector('article.card');
  }

  test('see once what changed, and left now means Missed it', async ({ learner: { page } }) => {
    await oldLayout(page, { left: 'effortless', right: 'recalled', up: 'reallyHard', down: 'hide' });
    const note = page.locator('dialog[open]');
    await expect(note.getByText('Two ratings now')).toBeVisible();
    await expect(note.getByText('Left used to mean Effortless.', { exact: false })).toBeVisible();
    await note.getByRole('button', { name: 'Got it' }).click();
    await expect(note).toHaveCount(0);
    await settingsSaved(page, { twoRatingsNote: 'none', gestures: { left: 'missed', right: 'knew' } });
    await reveal(page);
    await expect(page.locator('button.rating')).toHaveText(['Missed it', 'Knew it']);
    await page.reload();
    await page.waitForSelector('article.card');
    await wait(800);
    await expect(page.locator('dialog[open]')).toHaveCount(0);
  });

  test('a learner whose left swipe was not Effortless is not told that it was', async ({ learner: { page } }) => {
    await oldLayout(page, { left: 'recalled', right: 'effortless', up: 'hide', down: 'reallyHard' });
    const note = page.locator('dialog[open]');
    await expect(note.getByText('Two ratings now')).toBeVisible();
    await expect(note.getByText('Left used to mean Effortless.', { exact: false })).toHaveCount(0);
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

  async function edgeDrag(page: Page, to: number, { release = true } = {}): Promise<void> {
    await page.mouse.move(6, 420);
    await page.mouse.down();
    for (let i = 1; i <= 14; i++) {
      await page.mouse.move(6 + ((to - 6) * i) / 14, 420 + i);
      await wait(16);
    }
    if (release) {
      await page.mouse.up();
      await wait(650);
    }
  }

  test('a drag from the left edge pulls the screen back like a native app', async ({ learner: { page } }) => {
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.locator('dialog[open]').getByText('Settings').click();
    await page.waitForURL('**/settings');
    // The study screen, with its closing menu, leaves when the push motion ends
    await screenSettled(page);
    await page.getByText('Swipe guide').click();
    await page.waitForURL('**/settings/swipe-guide');
    await screenSettled(page);

    await edgeDrag(page, 70);
    expect(page.url()).toMatch(/\/settings\/swipe-guide$/);
    await expect(page.locator('.layer.under')).toHaveCount(0);

    await edgeDrag(page, 250, { release: false });
    await expect(page.locator('.layer.under')).toHaveCount(1);
    await page.mouse.up();
    await page.waitForURL(/\/settings$/);
    await expect(page.locator('.layer')).toHaveCount(1);

    await edgeDrag(page, 260);
    await page.waitForURL((url) => url.pathname === '/');
    await edgeDrag(page, 260);
    expect(new URL(page.url()).pathname).toBe('/');
    await expect(page.locator('.layer')).toHaveCount(1);
  });

  test('crossing the commit distance ticks the iPhone haptic switch', async ({ learner: { page } }) => {
    await reveal(page);
    await swipeCard(page, 260, 0);
    await expect(page.locator('input[switch]')).toHaveCount(1);
  });
});

test.describe('Android', () => {
  test.beforeEach(({ browserName }) => test.skip(browserName !== 'chromium', 'Android phones run Chrome'));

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
    await reveal(page);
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

  test('the action rises from the side of the swipe, in its own colour, and fades', async ({ learner: { page } }) => {
    await reveal(page);
    await swipeCard(page, 260, 0, { settle: 0 });
    const result = results(page);
    await expect(result).toHaveCount(1);
    await expect(result).toHaveText('Knew it');
    await expect(result).toHaveAttribute('data-exit', 'right');
    const box = (await result.boundingBox())!;
    const card = (await page.locator('article.card').boundingBox())!;
    expect(box.x + box.width / 2, 'starts on the right of the card').toBeGreaterThan(card.x + card.width / 2);
    expect(await result.evaluate((el) => getComputedStyle(el).color)).toBe(await tone(page, '--act-knew'));
    expect(await result.evaluate((el) => getComputedStyle(el).animationName)).toMatch(/result-rise$/);
    await expect(result, 'gone after about a second').toHaveCount(0, { timeout: 3000 });

    await wait(500);
    await reveal(page);
    await swipeCard(page, -260, 0, { settle: 0 });
    await expect(results(page)).toHaveText('Missed it');
    await expect(results(page)).toHaveAttribute('data-exit', 'left');
    expect(await results(page).evaluate((el) => getComputedStyle(el).color)).toBe(await tone(page, '--act-missed'));
  });

  test('it follows the swipe layout, for the buttons and the keyboard too', async ({ learner: { page } }) => {
    await page.goto('/settings/swipe-guide');
    await page.locator('button.row', { hasText: 'Swipe right' }).click();
    await page.locator('dialog[open] button[role=radio]', { hasText: 'Missed it' }).click();
    await expect(page.locator('.rows .value')).toHaveText(['Knew it', 'Missed it']);
    await settingsSaved(page, { gestures: { left: 'knew', right: 'missed' } });
    await page.goto('/');
    await page.waitForSelector('article.card');

    await reveal(page);
    await swipeCard(page, 260, 0, { settle: 0 });
    await expect(results(page)).toHaveText('Missed it');
    await expect(results(page)).toHaveAttribute('data-exit', 'right');
    await expect(results(page)).toHaveCount(0, { timeout: 3000 });

    await wait(500);
    await reveal(page);
    await page.keyboard.press('2');
    await expect(results(page), 'Knew it now lives on the left').toHaveAttribute('data-exit', 'left');
    await expect(results(page)).toHaveText('Knew it');
    await expect(results(page)).toHaveCount(0, { timeout: 3000 });

    await wait(500);
    await reveal(page);
    await page.locator('button.rating-right').click();
    await expect(results(page)).toHaveAttribute('data-exit', 'right');
    await expect(results(page)).toHaveText('Missed it');
  });

  test('Settings turns it off, and the choice is kept', async ({ learner: { page } }) => {
    await page.goto('/settings');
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
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.waitForSelector('article.card');
    await wait(500);
    await reveal(page);
    await swipeCard(page, 260, 0, { settle: 0 });
    await expect(page.locator('.toast')).toContainText('Knew it');
    await wait(300);
    await expect(results(page)).toHaveCount(0);
  });

  test('with reduced motion it fades where it appears, without moving', async ({ learner: { page } }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await reveal(page);
    await swipeCard(page, 260, 0, { settle: 0 });
    await expect(results(page)).toHaveText('Knew it');
    expect(await results(page).evaluate((el) => getComputedStyle(el).animationName)).toMatch(/result-fade$/);
  });
});
