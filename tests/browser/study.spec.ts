/** Studying (requirements: Study, Gestures, Scheduling): faces, ratings, hiding, Undo, keyboard, end states. */
import type { Page } from '@playwright/test';
import { heroText, runFromAfternoon, screenSettled, swipeCard, wait } from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

const count = (page: Page) => page.locator('.count span');
/** A new card ignores input for a moment after it arrives, so a rating never lands under a finger still moving */
const settle = () => wait(600);
const toast = (page: Page) => page.locator('.toast');

async function reveal(page: Page): Promise<void> {
  await page.click('button.show');
  await expect(page.locator('article.card .meaning')).toBeVisible();
}

/** Changes the daily limit the way a learner does: Settings, choose, then back to study inside the app */
async function setNewCardsPerDay(page: Page, n: number): Promise<void> {
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.locator('dialog[open]').getByText('Settings').click();
  await page.waitForURL('**/settings');
  await screenSettled(page);
  await page.locator('.row', { hasText: 'New cards per day' }).click();
  await page.waitForURL('**/settings/new-cards');
  await page.getByRole('radio', { name: String(n), exact: true }).click();
  await expect(page.getByRole('radio', { name: String(n), exact: true })).toHaveAttribute('aria-checked', 'true');
  await screenSettled(page);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.waitForURL('**/settings');
  await screenSettled(page);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.waitForURL((url) => url.pathname === '/');
  await page.waitForSelector('article.card');
}

test.describe('faces', () => {
  test('the question shows the expression, its player and the plan count', async ({ learner: { page } }) => {
    await expect(page.locator('article.card .hero')).not.toBeEmpty();
    await expect(page.getByRole('button', { name: 'Play pronunciation' })).toBeVisible();
    await expect(count(page)).toHaveText(/^0 \/ 10$/);
    await expect(page.locator('article.card .meaning')).toHaveCount(0);
  });

  test('Show meaning reveals meaning, example with the expression in bold, Translate and Review', async ({
    learner: { page }
  }) => {
    const term = await heroText(page);
    await reveal(page);
    await expect(page.locator('article.card .example')).toBeVisible();
    await expect(page.locator('article.card .example strong')).not.toBeEmpty();
    await expect(page.getByRole('button', { name: 'Play meaning' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Play example' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Translate' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Review/ })).toBeVisible();
    expect(await heroText(page)).toBe(term);
    await expect(count(page)).toHaveText(/^0 \//);
  });

  test('Show meaning turns the card over to its back, then leaves one card at rest', async ({ learner: { page } }) => {
    await page.click('button.show');
    const turning = await page.locator('article.card').evaluate((el) =>
      el.getAnimations().some((a) => {
        const frames = (a.effect as KeyframeEffect).getKeyframes();
        return frames.some((f) => String(f.transform).includes('rotateY'));
      })
    );
    expect(turning).toBe(true);
    await expect(page.locator('.front-copy')).toHaveCount(1);
    await expect(page.locator('.front-copy')).toHaveAttribute('aria-hidden', 'true');
    await expect(page.locator('.front-copy')).toHaveCount(0);
    await expect(page.locator('article.card')).toHaveCount(1);
    await expect(page.locator('article.card .example')).toBeVisible();
    await expect.poll(() => page.locator('article.card').evaluate((el) => getComputedStyle(el).transform)).toBe('none');
  });

  test('a rating key pressed mid-turn lands the turn and rates', async ({ learner: { page } }) => {
    const term = await heroText(page);
    await page.keyboard.press(' ');
    await page.keyboard.press('3');
    await expect(toast(page)).toContainText('Effortless');
    await expect(page.locator('.front-copy')).toHaveCount(0);
    expect(await heroText(page)).not.toBe(term);
  });

  test('Translate shows the meaning and example in the chosen language', async ({ learner: { page } }) => {
    await reveal(page);
    await page.getByRole('button', { name: 'Translate' }).click();
    await expect(page.locator('.translation .lang')).toHaveText('Português');
    await expect(page.locator('.translation .tr').first()).not.toHaveText('…');
    await page.getByRole('button', { name: 'Hide translation' }).click();
    await expect(page.locator('.translation')).toHaveCount(0);
  });

  test('a revealed card returns to its question after two minutes away', async ({ learner: { page } }) => {
    await reveal(page);
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      const real = Date.now;
      Date.now = () => real() + 121_000;
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(page.locator('button.show')).toBeVisible();
  });
});

test.describe('rating', () => {
  // Effortless finishes a new card for today; Recalled and Really hard start a learning step that comes back today.
  for (const [dx, dy, label, done] of [
    [-260, 0, 'Effortless', 1],
    [260, 0, 'Recalled', 0],
    [0, -300, 'Really hard', 0]
  ] as const) {
    test(`a ${label} swipe rates the card, moves on and offers Undo`, async ({ learner: { page } }) => {
      await runFromAfternoon(page); // a learning step started near midnight would be due tomorrow
      await page.waitForSelector('article.card');
      const term = await heroText(page);
      await reveal(page);
      await swipeCard(page, dx, dy);
      await expect(toast(page)).toContainText(label);
      await expect(toast(page).getByRole('button', { name: 'Undo' })).toBeVisible();
      expect(await heroText(page)).not.toBe(term);
      await expect(count(page)).toHaveText(`${done} / 10`);
    });
  }

  test('Undo brings the card back on its answer face and takes the rating back', async ({ learner: { page } }) => {
    const term = await heroText(page);
    await reveal(page);
    await swipeCard(page, -260, 0);
    await toast(page).getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('article.card .hero')).toHaveText(term);
    await expect(page.locator('article.card .meaning')).toBeVisible();
    await expect(count(page)).toHaveText(/^0 \/ 10$/);
  });

  test('a short or reversed drag returns to rest and records nothing', async ({ learner: { page } }) => {
    const term = await heroText(page);
    await reveal(page);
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
    await expect(count(page)).toHaveText(/^0 \//);
  });

  test(
    'a short flick held still before letting go returns to rest and records nothing (R10)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      const term = await heroText(page);
      await reveal(page);
      await page.waitForFunction(() => !document.querySelector('.front-copy'));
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
      await expect(count(page)).toHaveText(/^0 \//);
      await expect(toast(page)).toHaveCount(0);
    }
  );

  test('up, left and right do nothing on the question face; a tap that reveals never rates', async ({
    learner: { page }
  }) => {
    const term = await heroText(page);
    await swipeCard(page, 0, -300);
    await swipeCard(page, -260, 0);
    await swipeCard(page, 260, 0);
    expect(await heroText(page)).toBe(term);
    await page.click('button.show');
    await wait(400);
    expect(await heroText(page)).toBe(term);
    await expect(count(page)).toHaveText(/^0 \//);
  });

  test(
    'a sideways swipe before Show meaning pulls the card a little, springs back and points to Show meaning (R9)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      const term = await heroText(page);
      const box = (await page.locator('article.card').boundingBox())!;
      const x = box.x + box.width / 2;
      const y = box.y + box.height * 0.3;
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (let i = 1; i <= 12; i++) {
        await page.mouse.move(x + i * 22, y);
        await wait(16);
      }
      // The card is painted on the next animation frame, which a busy browser can run late.
      const pulled = () =>
        page.locator('article.card').evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m41);
      await expect.poll(pulled).toBeGreaterThan(8);
      expect(await pulled()).toBeLessThan(80);
      await page.mouse.up();
      await expect
        .poll(() => page.locator('button.show').evaluate((el) => el.getAnimations().length))
        .toBeGreaterThan(0);
      await wait(700);
      expect(await heroText(page)).toBe(term);
      await expect(count(page)).toHaveText(/^0 \//);
      await expect(page.locator('.toast')).toHaveCount(0);
    }
  );

  test('a sideways touch swipe that starts on the meaning rates the card', async ({
    learner: { page },
    browserName
  }) => {
    test.skip(browserName !== 'chromium', 'real touch input needs the Chrome DevTools protocol');
    await reveal(page);
    await settle();
    const term = await heroText(page);
    const meaning = (await page.locator('article.card .meaning').boundingBox())!;
    const x = meaning.x + meaning.width / 2;
    const y = meaning.y + meaning.height / 2;
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', px: number) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: px, y }] });
    await touch('touchStart', x);
    for (let i = 1; i <= 12; i++) {
      await touch('touchMove', x - i * 20);
      await wait(16);
    }
    await touch('touchEnd', x - 240);
    await expect(toast(page)).toContainText('Effortless');
    expect(await heroText(page)).not.toBe(term);
  });

  test('the Review sheet offers every action with its key, and rates', async ({ learner: { page } }) => {
    await reveal(page);
    await page.getByRole('button', { name: /^Review/ }).click();
    const sheet = page.locator('dialog[open]');
    await expect(sheet.locator('.row')).toHaveText([
      /Effortless\s*3/,
      /Recalled\s*2/,
      /Really hard\s*1/,
      /Hide card\s*H/
    ]);
    await sheet.getByText('Really hard').click();
    await expect(toast(page)).toContainText('Really hard');
  });

  test('the keyboard: Space reveals, 1 2 3 rate, H hides, Z undoes', async ({ learner: { page } }) => {
    for (const [key, label] of [
      ['1', 'Really hard'],
      ['2', 'Recalled'],
      ['3', 'Effortless']
    ] as const) {
      const term = await heroText(page);
      await page.keyboard.press('Space');
      await expect(page.locator('article.card .meaning')).toBeVisible();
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
  });

  test('a save that fails keeps the card on screen and says so', async ({ learner: { page }, consoleErrors }) => {
    const term = await heroText(page);
    await reveal(page);
    await page.evaluate(() => {
      const original = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function (
        this: IDBDatabase,
        ...args: Parameters<IDBDatabase['transaction']>
      ) {
        const [stores, mode] = args;
        if (mode === 'readwrite' && [stores].flat().includes('reviews'))
          throw new DOMException('Disk full', 'QuotaExceededError');
        return original.apply(this, args);
      } as IDBDatabase['transaction'];
    });
    await swipeCard(page, -260, 0);
    await expect(toast(page)).toContainText('Couldn’t save that review. Try again.');
    expect(await heroText(page)).toBe(term);
    await expect(count(page)).toHaveText(/^0 \//);
    // The app logs the failure on purpose
    consoleErrors.splice(0, consoleErrors.length, ...consoleErrors.filter((e) => !e.includes('Disk full')));
  });
});

test.describe('keyboard and Undo', () => {
  test(
    'Enter on a focused control does what the control says, not Show meaning (R16)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await page.getByRole('button', { name: 'Library' }).focus();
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
      await reveal(page);
      await swipeCard(page, -260, 0);
      await expect(toast(page)).toContainText('Effortless');
      await page.keyboard.press('z');
      await expect(count(page)).toHaveText(/^0 \//);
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
      await page.evaluate(() => {
        const original = IDBDatabase.prototype.transaction;
        IDBDatabase.prototype.transaction = function (
          this: IDBDatabase,
          ...args: Parameters<IDBDatabase['transaction']>
        ) {
          const [stores, mode] = args;
          if (mode === 'readwrite' && [stores].flat().includes('cards'))
            throw new DOMException('Disk full', 'QuotaExceededError');
          return original.apply(this, args);
        } as IDBDatabase['transaction'];
      });
      await page.getByRole('button', { name: 'More actions' }).click();
      await page.locator('dialog[open]').getByText('Hide from study').click();
      await expect(toast(page)).toContainText('Couldn’t save that change');
      await expect(page.getByText('Hidden from study')).toHaveCount(0);
      consoleErrors.splice(0, consoleErrors.length, ...consoleErrors.filter((e) => !e.includes('Disk full')));
    }
  );
});

test.describe('hiding', () => {
  test('a down swipe asks first on either face; Cancel keeps the card', async ({ learner: { page } }) => {
    const term = await heroText(page);
    await swipeCard(page, 0, 280);
    const sheet = page.locator('dialog[open]');
    await expect(sheet.getByText('Hide this card?')).toBeVisible();
    await sheet.getByRole('button', { name: 'Cancel' }).click();
    await expect(sheet).toHaveCount(0);
    expect(await heroText(page)).toBe(term);
    await reveal(page);
    await swipeCard(page, 0, 280);
    await page.locator('dialog[open] .btn-primary').click();
    await expect(toast(page)).toContainText('Card hidden');
    expect(await heroText(page)).not.toBe(term);
  });

  test('“Don’t ask me again” hides straight away from then on, and Undo restores', async ({ learner: { page } }) => {
    await swipeCard(page, 0, 280);
    await page.locator('dialog[open] label.check').click();
    await page.locator('dialog[open] .btn-primary').click();
    await expect(toast(page)).toContainText('Card hidden');
    await settle();
    const term = await heroText(page);
    await swipeCard(page, 0, 280);
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await expect(toast(page)).toContainText('Card hidden');
    await toast(page).getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('article.card .hero')).toHaveText(term);
    await page.goto('/settings');
    await expect(page.getByRole('switch', { name: 'Confirm before hiding' })).toHaveAttribute('aria-checked', 'false');
  });
});

test.describe('end of a session', () => {
  test('a learning step makes a short wait with Review now, and a finished plan says All done', async ({
    learner: { page }
  }) => {
    await runFromAfternoon(page); // a learning step started near midnight would be due tomorrow
    await setNewCardsPerDay(page, 5);
    await expect(count(page)).toHaveText(/^0 \/ 5$/);
    await reveal(page);
    await page.keyboard.press('2'); // Recalled on a new card: a 10-minute learning step
    for (let i = 0; i < 4; i++) {
      await expect(page.locator('button.show')).toBeVisible();
      await reveal(page);
      await page.keyboard.press('3');
      await wait(500);
    }
    await expect(page.getByText(/^Next card in \d+ min$/)).toBeVisible();
    await expect(page.getByText('A short learning step is coming up.')).toBeVisible();
    await page.getByRole('button', { name: 'Review now' }).click();
    await reveal(page);
    await page.keyboard.press('3');
    await expect(page.getByText('All done for today')).toBeVisible();
    await expect(count(page)).toHaveText('5 / 5');
  });

  test('an empty plan explains how to get cards', async ({ learner: { page } }) => {
    await setNewCardsPerDay(page, 0);
    await expect(page.getByText('Nothing to study yet')).toBeVisible();
    await expect(
      page.getByText('Restore hidden cards in Library or raise your daily limit in Settings.')
    ).toBeVisible();
  });

  test('raising the daily limit adds new cards to today’s plan', async ({ learner: { page } }) => {
    await setNewCardsPerDay(page, 15);
    await expect(count(page)).toHaveText(/^0 \/ 15$/);
  });
});
