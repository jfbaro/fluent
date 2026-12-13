/** The study card turns in the direction of the hand, and comes back the same way on Undo. */
import type { Page } from '@playwright/test';
import { accountRecords, heroText, settingsSaved, swipeCard } from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

/** Keep the actual frames, even when a fast release leaves the edge visible for only a few milliseconds. */
async function watchCard(page: Page) {
  await page.evaluate(() => {
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      if (this.matches('.stage .card')) {
        const frames = args[0] as Keyframe[];
        const log = document.body.dataset.turns ?? '';
        document.body.dataset.turns = log + frames.map((frame) => frame.transform ?? 'fade').join(' > ') + '\n';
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

for (const [rating, dx] of [
  ['Missed it', -120],
  ['Knew it', 120]
] as const) {
  test(`the back follows the finger for ${rating} and Undo turns it back from that side`, async ({
    learner: { page }
  }) => {
    const term = await heroText(page);
    await swipeCard(page, dx, 0);
    const card = page.locator('article.card');
    await expect(card.locator('.meaning')).toBeVisible();
    expect(await accountRecords(page, 'reviews')).toHaveLength(0);
    const read = await watchCard(page);
    const box = (await card.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 3;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y, { steps: 8 });
    const pose = () => card.evaluate((el) => (el as HTMLElement).style.transform);
    await expect.poll(pose).toContain('rotateY(');
    const held = await pose();
    const moving = (await card.boundingBox())!;
    expect(moving.y).toBeGreaterThanOrEqual(box.y - 1);
    expect(moving.y + moving.height).toBeLessThanOrEqual(box.y + box.height + 1);
    await page.mouse.up();
    await expect(page.locator('.toast')).toContainText(rating);
    const out = `rotateY(${Math.sign(dx) * 90}deg)`;
    const into = `rotateY(${-Math.sign(dx) * 90}deg)`;
    const ratingFrames = await read();
    expect(ratingFrames).toContain(out);
    expect(ratingFrames).toContain(into);
    expect(parseFloat(held.split('rotateY(')[1]!) * Math.sign(dx)).toBeGreaterThan(30);
    await page.keyboard.press('z');
    await expect(card.locator('.hero')).toHaveText(term);
    await expect(card.locator('.meaning')).toBeVisible();
    expect(await read()).toContain(out);
    await expect(page.locator('.front-copy')).toHaveCount(0);
    expect(await accountRecords(page, 'reviews')).toHaveLength(0);
  });
}

for (const reduced of [false, true]) {
  test(
    reduced
      ? 'Reduce Motion overrides coin turns without changing the switch'
      : 'turning coin animations off keeps every action and survives a reload',
    async ({ learner: { page } }) => {
      await page.goto('/settings');
      const toggle = page.getByRole('switch', { name: 'Coin animations' });
      await expect(toggle).toBeChecked();
      if (reduced) await page.emulateMedia({ reducedMotion: 'reduce' });
      else {
        await toggle.click();
        await settingsSaved(page, { coinAnimations: false });
      }
      await page.reload();
      await expect(toggle).toBeChecked({ checked: reduced });
      await page.goto('/');
      const term = await heroText(page);
      const read = await watchCard(page);
      await swipeCard(page, -210, 0);
      await expect(page.locator('article.card .meaning')).toBeVisible();
      await swipeCard(page, 210, 0);
      await page.locator('.toast').getByText('Undo').click();
      await expect(page.locator('article.card .hero')).toHaveText(term);
      await expect(page.locator('article.card .meaning')).toBeVisible();
      const frames = await read();
      expect(frames).not.toContain('rotate');
      if (reduced)
        expect(
          frames
            .trim()
            .split(/\s+>\s+|\n/)
            .every((f) => f === 'fade')
        ).toBe(true);
      else expect(frames).toContain('translate');
    }
  );
}

test('after scrolling a long answer, the next turn and Undo start at the top', async ({ learner: { page } }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await swipeCard(page, -140, 0);
  const reading = page.locator('article.card .reading');
  await reading.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  const top = () => reading.evaluate((el) => el.scrollTop);
  await expect.poll(top).toBeGreaterThan(0);
  await page.keyboard.press('2');
  await expect(page.locator('article.card button.show')).toBeVisible();
  await expect.poll(top).toBe(0);
  await page.keyboard.press('z');
  await expect(page.locator('article.card .meaning')).toBeVisible();
  await expect(page.locator('.front-copy')).toHaveCount(0);
  await expect.poll(top).toBe(0);
  expect(
    await page
      .locator('article.card .rating-name')
      .evaluateAll((nodes) => nodes.every((el) => el.scrollWidth <= el.clientWidth + 1))
  ).toBe(true);
});
