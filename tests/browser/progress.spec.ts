/** Progress, computed on the phone from local history (requirements: Progress). */
import { seedDemoHistory, setEstimateGain } from '../support/demo-history.ts';
import { showMeaning } from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

test('a new learner sees what will appear once they study', async ({ learner: { page } }) => {
  await page.goto('/progress');
  await expect(page.getByText('Study a few cards and your recall estimate appears here.')).toBeVisible();
  await expect(page.getByText('No scheduled recalls yet')).toBeVisible();
});

test(
  'a month of history: estimate, its change, recall, reviews and new cards per period, at any time of day (R24)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    const seeded = await seedDemoHistory(page);
    await page.goto('/progress');
    const num = page.locator('.num').first();
    await expect(num).toHaveText(/^\d+$/);
    const estimate = Number(await num.textContent());
    expect(estimate).toBeGreaterThan(300);
    expect(estimate).toBeLessThanOrEqual(480);
    await expect(page.getByText('of 480 cards')).toBeVisible();
    await setEstimateGain(page, seeded.accountId, estimate, 18);
    await page.reload();
    await expect(page.getByText('Up 18 cards in 30 days')).toBeVisible();

    // 7 days (the default period)
    await expect(page.getByRole('radio', { name: '7 days' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('.axis-tick')).toHaveCount(7);
    await expect(page.locator('.metric').first()).toContainText('90%');
    await expect(page.locator('.metric').first()).toContainText('45 of 50 scheduled recalls');
    await expect(page.locator('.metric', { hasText: 'Reviews' })).toContainText('72');
    await expect(page.locator('.metric', { hasText: 'New cards' })).toContainText('12');
    // Every bar is drawn in proportion to the busiest day, and the table holds the same numbers
    const values = (await page.locator('table.visually-hidden td').allTextContents()).map(Number);
    expect(values).toEqual([6, 10, 15, 10, 6, 11, 14]);

    await page.getByRole('radio', { name: 'Today' }).click();
    await expect(page.locator('h2.group')).toHaveText('Reviews by hour');
    await expect(page.locator('.metric', { hasText: 'Reviews' })).toContainText('14');

    await page.getByRole('radio', { name: '30 days' }).click();
    await expect(page.locator('.chart .col')).toHaveCount(30);
    const month = Number(
      (await page.locator('.metric', { hasText: 'Reviews' }).locator('.m-value').textContent())?.replace(/\D/g, '')
    );
    expect(month).toBeGreaterThan(72);
  }
);

test('rating a card updates Progress straight away @smoke', async ({ learner: { page } }) => {
  await showMeaning(page);
  await page.keyboard.press('2');
  await page.waitForTimeout(800);
  await page.goto('/progress');
  await page.getByRole('radio', { name: 'Today' }).click();
  await expect(page.locator('.metric', { hasText: 'Reviews' })).toContainText('1');
  await expect(page.locator('.metric', { hasText: 'New cards' })).toContainText('1');
});
