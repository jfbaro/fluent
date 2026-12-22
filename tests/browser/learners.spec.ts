/**
 * Every main screen for learners at each point of their life with Fluent (tests/support/learners.ts, decision 0490).
 * Most journeys start from a new account whose first-use screens are already answered, so the ones here start where
 * people really are: someone who has never seen Fluent, whose first round is followed with nothing answered for them,
 * and each kind of learner who comes back, online and with no network.
 */
import type { Page } from '@playwright/test';
import {
  TAB_PATHS,
  codeCount,
  heroText,
  nextCode,
  offlineReady,
  openTab,
  screenSettled,
  showMeaning,
  uniqueEmail,
  type TabName
} from '../support/fluent.ts';
import { LEARNERS, answer, savedStudy } from '../support/learners.ts';
import { expect, test } from './fixtures.ts';

const TABS = Object.keys(TAB_PATHS) as TabName[];

/** The screen on top says something, in words: nothing blank, no value left unfilled */
async function readable(page: Page, tab: TabName, when: string): Promise<void> {
  const screen = page.locator('.stack > .layer').last();
  await expect(screen, `${tab} ${when}`).toBeVisible();
  await expect.poll(async () => (await screen.innerText()).trim().length, `${tab} ${when}`).toBeGreaterThan(20);
  expect(await screen.innerText(), `${tab} ${when}`).not.toMatch(
    /undefined|\bNaN\b|\[object |\bnull\b|Invalid Date|\{\w+\}/
  );
}

test.describe('someone who has never seen Fluent', () => {
  test('goes from the welcome to the end of a first round with every first-use screen on the way @smoke @C-SIGNIN-12', async ({
    newcomer: page
  }) => {
    test.setTimeout(150_000);
    const email = uniqueEmail('first round');
    await page.goto('/');
    await page.waitForURL('**/welcome');
    await page.getByRole('button', { name: /^(Get started|Continue in .+)$/ }).click();
    const anyway = page.getByRole('button', { name: /^Continue in .+ anyway$/ });
    await anyway.or(page.locator('button.to-email')).first().waitFor();
    if (await anyway.isVisible()) await anyway.click();
    await page.locator('button.to-email').click();
    await page.fill('#email', email);
    const seen = codeCount(email);
    await page.click('button[type=submit]');
    await page.waitForURL('**/sign-in/code');
    await page.locator('.hidden-input').fill(await nextCode(email, seen));

    // Your way asks once, and five new cards make a short first day
    await page.waitForURL('**/your-way');
    await page.getByRole('radio', { name: '5', exact: true }).click();
    await page.getByRole('button', { name: 'Start studying' }).click();

    // The hand shows the gestures on the first card by itself, and leaves the card as it was
    const skip = page.getByRole('button', { name: 'Skip the gesture demonstration' });
    await expect(skip).toBeVisible({ timeout: 20_000 });
    await expect(skip).toHaveCount(0, { timeout: 60_000 });
    expect((await savedStudy(page)).answers).toEqual([]);

    const done = page.getByText('All done for today');
    for (let n = 0; n < 5; n++) await answer(page, '2');
    await expect(done).toBeVisible();
    expect((await savedStudy(page)).answers).toHaveLength(5);

    // The next opening is a returning learner's: no welcome, no questions, no hand
    await page.reload();
    await expect(done).toBeVisible();
    await expect(skip).toHaveCount(0);
    for (const tab of TABS) {
      await openTab(page, tab);
      await readable(page, tab, 'after a first round');
    }
  });
});

for (const learner of LEARNERS)
  test(`every screen opens for ${learner.who}, online and offline, and an answer with its Undo changes nothing @C-UPDATES-01`, async ({
    learner: { page },
    context
  }) => {
    test.setTimeout(150_000);
    await offlineReady(page);
    await learner.prepare(page);
    const before = await savedStudy(page);

    for (const tab of TABS) {
      await openTab(page, tab);
      await readable(page, tab, 'online');
    }

    // No network, and Fluent closed and opened again on each screen
    await context.setOffline(true);
    for (const tab of TABS) {
      await page.goto(TAB_PATHS[tab]);
      await page.locator('nav.tabs').waitFor();
      await screenSettled(page);
      await readable(page, tab, 'offline');
    }
    expect(await savedStudy(page), 'looking at the screens changes nothing').toEqual(before);

    await openTab(page, 'Study');
    if (learner.study === 'done') await expect(page.locator('article.card .hero')).toHaveCount(0);
    else {
      const term = await heroText(page);
      await showMeaning(page);
      await page.keyboard.press('2');
      await expect.poll(async () => (await savedStudy(page)).answers.length).toBe(before.answers.length + 1);
      await expect.poll(async () => heroText(page).catch(() => '')).not.toBe(term);
      await page.keyboard.press('z');
      await expect.poll(() => heroText(page)).toBe(term);
      await expect.poll(() => savedStudy(page)).toEqual(before);
    }

    // Back online, and opened again
    await context.setOffline(false);
    await page.goto('/');
    await page.locator('nav.tabs').waitFor();
    expect(await savedStudy(page)).toEqual(before);
  });
