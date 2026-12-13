/** Gestures (decision 0012): the first-use guide, the swipe layout, edge swipe back and haptics. */
import type { Page } from '@playwright/test';
import { screenSettled, settingsSaved, signIn, swipeCard, uniqueEmail, wait } from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';

const ghosts = async (page: Page) =>
  (await page.locator('dialog.guide[open] .ghost').allTextContents()).map((g) => g.trim());

async function reveal(page: Page): Promise<void> {
  await page.click('button.show');
  await expect(page.locator('article.card .meaning')).toBeVisible();
}

test.describe('gesture guide', () => {
  test('faint arrows show what each swipe does on the first card, once', async ({ page }) => {
    const email = uniqueEmail('guide');
    await signIn(page, email, { closeGuide: false });
    await expect(page.locator('dialog.guide[open]')).toBeVisible();
    expect(await ghosts(page)).toEqual(['Effortless', 'Recalled', 'Really hard', 'Hide card']);
    await expect(page.locator('dialog.guide[open]')).toContainText('Swipe to review');
    await page.locator('dialog.guide[open]').getByText('Got it').click();
    await expect(page.locator('dialog.guide[open]')).toHaveCount(0);
    await settingsSaved(page, { swipeGuideSeen: true });
    await page.reload();
    await page.waitForSelector('article.card');
    await wait(800);
    await expect(page.locator('dialog.guide[open]')).toHaveCount(0);
  });

  test('the guide can be replayed from the study menu', async ({ learner: { page } }) => {
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.locator('dialog[open]').getByText('Swipe guide').click();
    await expect(page.locator('dialog.guide[open]')).toBeVisible();
    expect(await ghosts(page)).toHaveLength(4);
  });
});

test.describe('swipe layout', () => {
  test('choosing an action another swipe holds swaps the two, and the guide and study follow', async ({
    learner: { page }
  }) => {
    await page.goto('/settings');
    await page.getByText('Swipe guide').click();
    await page.waitForURL('**/settings/swipe-guide');
    await expect(page.locator('.rows .value')).toHaveText(['Effortless', 'Recalled', 'Really hard', 'Hide card']);
    await page.locator('button.row', { hasText: 'Swipe up' }).click();
    await page.locator('dialog[open] button[role=radio]', { hasText: 'Hide card' }).click();
    await expect(page.locator('.rows .value')).toHaveText(['Effortless', 'Recalled', 'Hide card', 'Really hard']);
    await page.getByText('Show the guide on the study card').click();
    await expect(page.locator('dialog.guide[open]')).toBeVisible();
    expect(await ghosts(page)).toEqual(['Effortless', 'Recalled', 'Hide card', 'Really hard']);
    await page.locator('dialog.guide[open]').getByText('Got it').click();
    await wait(500);
    // Up now hides, even on the question face; keys stay with their actions (H hides, 1 is Really hard)
    await swipeCard(page, 0, -260);
    await expect(page.locator('dialog[open]').getByText('Hide this card?')).toBeVisible();
    await page.locator('dialog[open] .btn-primary').click();
    await expect(page.locator('.toast')).toContainText('Card hidden');
    await wait(600);
    await reveal(page);
    await swipeCard(page, 0, 280);
    await expect(page.locator('.toast')).toContainText('Really hard');
  });

  test('Reset restores the default layout', async ({ learner: { page } }) => {
    await page.goto('/settings/swipe-guide');
    await page.locator('button.row', { hasText: 'Swipe left' }).click();
    await page.locator('dialog[open] button[role=radio]', { hasText: 'Recalled' }).click();
    await expect(page.locator('.rows .value')).toHaveText(['Recalled', 'Effortless', 'Really hard', 'Hide card']);
    await page.getByText('Reset to the default layout').click();
    await expect(page.locator('.rows .value')).toHaveText(['Effortless', 'Recalled', 'Really hard', 'Hide card']);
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
    await expect(result).toHaveText('Recalled');
    await expect(result).toHaveAttribute('data-direction', 'right');
    const box = (await result.boundingBox())!;
    const card = (await page.locator('article.card').boundingBox())!;
    expect(box.x + box.width / 2, 'starts on the right of the card').toBeGreaterThan(card.x + card.width / 2);
    expect(await result.evaluate((el) => getComputedStyle(el).color)).toBe(await tone(page, '--act-recalled'));
    expect(await result.evaluate((el) => getComputedStyle(el).animationName)).toMatch(/result-rise$/);
    await expect(result, 'gone after about a second').toHaveCount(0, { timeout: 3000 });

    await wait(500);
    await reveal(page);
    await swipeCard(page, -260, 0, { settle: 0 });
    await expect(results(page)).toHaveText('Effortless');
    expect(await results(page).evaluate((el) => getComputedStyle(el).color)).toBe(await tone(page, '--act-effortless'));
  });

  test('it follows the swipe layout, for the keyboard too', async ({ learner: { page } }) => {
    await page.goto('/settings/swipe-guide');
    await page.locator('button.row', { hasText: 'Swipe right' }).click();
    await page.locator('dialog[open] button[role=radio]', { hasText: 'Effortless' }).click();
    await expect(page.locator('.rows .value')).toHaveText(['Recalled', 'Effortless', 'Really hard', 'Hide card']);
    await page.getByText('Show the guide on the study card').click();
    await page.locator('dialog.guide[open]').getByText('Got it').click();
    await wait(500);

    await reveal(page);
    await swipeCard(page, 260, 0, { settle: 0 });
    await expect(results(page)).toHaveText('Effortless');
    await expect(results(page)).toHaveAttribute('data-direction', 'right');
    await expect(results(page)).toHaveCount(0, { timeout: 3000 });

    await wait(500);
    await reveal(page);
    await page.keyboard.press('2');
    await expect(results(page), 'Recalled now lives on the left').toHaveAttribute('data-direction', 'left');
    await expect(results(page)).toHaveText('Recalled');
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
    await expect(page.locator('.toast')).toContainText('Recalled');
    await wait(300);
    await expect(results(page)).toHaveCount(0);
  });

  test('with reduced motion it fades where it appears, without moving', async ({ learner: { page } }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await reveal(page);
    await swipeCard(page, 260, 0, { settle: 0 });
    await expect(results(page)).toHaveText('Recalled');
    expect(await results(page).evaluate((el) => getComputedStyle(el).animationName)).toMatch(/result-fade$/);
  });
});
