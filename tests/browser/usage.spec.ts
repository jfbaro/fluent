/** Usage statistics (decision 0011): counted on the phone, kept while offline, uploaded, reported to the admin. */
import type { Page } from '@playwright/test';
import { localCount, localUsageDays, showMeaning, swipeCard, wait } from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

/** Forgets when the last upload happened, so the next chance to upload takes it */
const makeUploadDue = (page: Page) =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const r = indexedDB.open('fluent-usage');
        r.onsuccess = () => {
          const tx = r.result.transaction('kv', 'readwrite');
          const store = tx.objectStore('kv');
          const keys = store.getAllKeys();
          keys.onsuccess = () =>
            keys.result.filter((k) => String(k).startsWith('upload:')).forEach((k) => store.delete(k));
          tx.oncomplete = () => resolve(true);
        };
      })
  );

/** The card turns over in DUR_TURN_MS and ignores taps on its buttons until it has landed */
const landed = async (page: Page) => {
  await expect(page.locator('article.card .meaning')).toBeVisible();
  await wait(500);
};

/**
 * Asks Fluent to upload until every stored day is sent. A count that lands while an upload is on its way waits for
 * the next upload, as on a phone (Safari in CI, 14 December 2026); here the next one is asked for at once.
 */
const uploadEverything = (page: Page) =>
  expect
    .poll(
      async () => {
        if ((await localUsageDays(page)).every((d) => d.revision === d.sentRevision)) return true;
        await makeUploadDue(page);
        await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
        return false;
      },
      { timeout: 20_000, intervals: [1000] }
    )
    .toBe(true);

test('statistics are kept while offline, uploaded when back, and reported to the admin', async ({
  learner: { page, email },
  context,
  admin
}) => {
  // Each card turns over a different way and is rated a different way, so every route is counted once at least.
  await showMeaning(page);
  await swipeCard(page, -260, 0);
  await wait(800);
  await page.keyboard.press(' ');
  await landed(page);
  await page.keyboard.press('2');
  await wait(800);
  // The turn button is there for keyboards and screen readers; a tap on the back turns the card back
  await page.getByRole('button', { name: 'Show meaning' }).focus();
  await page.keyboard.press('Enter');
  await landed(page);
  await page.locator('article.card .meaning').click();
  await expect(page.locator('article.card .meaning')).toHaveCount(0);
  await wait(500);
  await page.locator('article.card button.rating-right').click();
  await wait(800);

  // A swipe on the front rates without turning the card over: up is Know it by heart
  await context.setOffline(true);
  await swipeCard(page, 0, -240);
  await swipeCard(page, 260, 0);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(async () => (await localUsageDays(page)).some((d) => d.revision > d.sentRevision)).toBe(true);
  await expect.poll(() => localCount(page, 'rate.knew')).toBe(3);
  expect(await localCount(page, 'rate.missed')).toBe(1);
  expect(await localCount(page, 'rate.known')).toBe(1);
  expect(await localCount(page, 'rate.front'), 'three cards rated from the front').toBe(3);

  await makeUploadDue(page);
  await context.setOffline(false);
  await expect
    .poll(
      async () => {
        const days = await localUsageDays(page);
        return days.length > 0 && days.every((d) => d.revision === d.sentRevision);
      },
      { timeout: 20_000 }
    )
    .toBe(true);

  const report = (await admin.call('GET', '/api/v1/admin/usage?days=7')).json();
  const me = report.learners.find((l: { email: string }) => l.email === email);
  expect(me.reviews).toBeGreaterThanOrEqual(4);
  const c = report.totals.counters;
  expect(c['rate.knew']).toBeGreaterThanOrEqual(3);
  expect(c['rate.missed']).toBeGreaterThanOrEqual(1);
  expect(c['via.swipe']).toBeGreaterThanOrEqual(2);
  expect(c['via.key']).toBeGreaterThanOrEqual(1);
  expect(c['via.button']).toBeGreaterThanOrEqual(1);
  for (const how of ['button', 'key', 'tap']) expect(c[`reveal.${how}`]).toBeGreaterThanOrEqual(1);
  for (const name of ['turn.front', 'rate.known', 'rate.front', 'swipe.up'])
    expect(c[name], name).toBeGreaterThanOrEqual(1);
  expect(c['frames.swipe.measured']).toBeGreaterThanOrEqual(1);
  expect(report.totals.timings.launchMs.p50).not.toBeNull();
  expect(report.totals.timings.saveMs.p50).not.toBeNull();
  expect(report.totals.timings.thinkMs.p50).not.toBeNull();
  const dayparts = ['morning', 'afternoon', 'evening', 'night'].map((p) => c[`daypart.${p}`] ?? 0);
  expect(dayparts.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(1);

  const exported = await admin.call('GET', '/api/v1/admin/usage/export?days=7');
  expect(exported.status).toBe(200);
  expect(exported.headers['content-disposition']).toContain('attachment');
  expect(JSON.parse(exported.body).length).toBeGreaterThan(0);

  await admin.page.goto('/admin/#usage');
  await admin.page.reload();
  await expect(admin.page.getByText('Reviews per day')).toBeVisible();
  await expect(admin.page.locator(`td:has-text("${email}")`)).toHaveCount(1);
});

test('a swipe layout change and Show tips are counted, and the layout is reported', async ({
  learner: { page },
  admin
}) => {
  await page.goto('/settings/swipe-guide');
  await page.locator('button.row', { hasText: 'Swipe left' }).click();
  await page.locator('dialog[open] button[role=radio]', { hasText: 'Knew it' }).click();
  await expect(page.locator('button.row', { hasText: 'Swipe left' })).toContainText('Knew it');
  await page.getByRole('button', { name: 'Show tips' }).click();
  await page.waitForURL((url) => url.pathname === '/');
  await uploadEverything(page);
  const report = (await admin.call('GET', '/api/v1/admin/usage?days=7')).json();
  expect(report.totals.counters['gestures.changed']).toBeGreaterThanOrEqual(1);
  expect(report.totals.counters['tips.replayed']).toBeGreaterThanOrEqual(1);
  expect(report.gestures.some((g: { value: string }) => g.value === 'knew,missed')).toBe(true);
});

test('uploads are tied to the signed-in account', async ({ learner: { page } }) => {
  const res = await page.evaluate(
    async () =>
      (
        await fetch('/api/v1/usage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ accountId: 'someone-else', installId: crypto.randomUUID(), days: [] })
        })
      ).status
  );
  expect(res).toBe(409);
});

test('with statistics off the phone keeps counting but uploads nothing, even after switching back on', async ({
  learner: { page }
}) => {
  const uploads: string[] = [];
  await page.route('**/api/v1/usage', async (route) => {
    uploads.push(route.request().postData() ?? '');
    await route.continue();
  });
  await showMeaning(page);
  await page.goto('/settings/advanced');
  await page.getByRole('switch', { name: 'Share usage statistics' }).click();
  await expect
    .poll(async () => {
      const days = await localUsageDays(page);
      return days.length > 0 && days.every((d) => d.localOnly);
    })
    .toBe(true);

  await page.goto('/');
  await showMeaning(page);
  await page.keyboard.press('2');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(() => localCount(page, 'rate.knew')).toBeGreaterThanOrEqual(1);
  expect((await localUsageDays(page)).every((d) => d.localOnly)).toBe(true);

  await page.goto('/settings/advanced');
  await page.getByRole('switch', { name: 'Share usage statistics' }).click();
  await makeUploadDue(page);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await wait(1500);
  const sent = uploads.map((b) => JSON.parse(b) as { days: unknown[] });
  expect(sent.every((b) => b.days.length === 0)).toBe(true);
});

test('a changed choice, how much of the plan is done and how fast taps answer are counted (decision 0064)', async ({
  learner: { page }
}) => {
  await showMeaning(page);
  await page.keyboard.press('2');
  await wait(800);
  // The progress ring's numbers go with the day: how much of the plan is done, out of how many.
  const ring = await page.getByRole('img', { name: /cards done today/ }).getAttribute('aria-label');
  const [done, total] = (ring?.match(/\d+/g) ?? []).map(Number);
  expect(total).toBeGreaterThan(1);
  await expect
    .poll(async () => (await localUsageDays(page)).map((d) => [d.data.context.planDone, d.data.context.planTotal]))
    .toContainEqual([done, total]);

  await page.goto('/settings/appearance');
  await page.getByRole('radio', { name: 'Night', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
  // Choosing what is already chosen changes nothing, so it is not counted again.
  await page.getByRole('radio', { name: 'Night', exact: true }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect.poll(() => localCount(page, 'setting.appearance')).toBe(1);
  // Fluent's own records, such as the hints left on the card, are not choices.
  expect(await localCount(page, 'setting.tipsLeft')).toBe(0);

  // Each tap, click and key counts once in tap response, where the browser can time it (Event Timing).
  if (await page.evaluate(() => PerformanceObserver.supportedEntryTypes.includes('event'))) {
    await expect
      .poll(async () =>
        (await localUsageDays(page)).reduce((n, d) => n + (d.data.timings.tapMs ?? []).reduce((a, b) => a + b, 0), 0)
      )
      .toBeGreaterThanOrEqual(1);
  }
});

test('the admin sees who comes back by sign-up week, how far plans get, Listen and taps (decision 0066)', async ({
  learner: { page, email },
  admin
}) => {
  await showMeaning(page);
  await page.keyboard.press('2');
  await wait(800);
  await uploadEverything(page);

  const report = (await admin.call('GET', '/api/v1/admin/usage?days=7')).json();
  // This learner signed up this UTC week and their phone reports, so the newest week counts them.
  const monday = new Date();
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  const [week] = report.cohorts;
  expect(week.week).toBe(monday.toISOString().slice(0, 10));
  expect(week.signedUp).toBeGreaterThanOrEqual(1);
  expect(week.reporting).toBeGreaterThanOrEqual(1);
  expect(week.returned.map((r: { afterDays: number }) => r.afterDays)).toEqual([1, 7, 30]);
  // A learner seen today has not stopped.
  expect(report.stopped.some((l: { email: string }) => l.email === email)).toBe(false);
  const plans = Object.values(report.plans as Record<string, number>);
  expect(plans.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(1);

  await admin.page.goto('/admin/#usage');
  await admin.page.reload();
  const comingBack = admin.page.getByRole('region', { name: 'Coming back' });
  await expect(comingBack.getByRole('columnheader', { name: 'After a month' })).toBeVisible();
  await expect(comingBack.locator('tbody tr').first()).toBeVisible();
  await expect(admin.page.getByRole('heading', { name: 'Who stopped' })).toBeVisible();
  await expect(admin.page.getByText('How far the day’s plan got (days, per phone)')).toBeVisible();
  await expect(admin.page.getByRole('heading', { name: 'Listen', exact: true })).toBeVisible();
  await expect(admin.page.getByRole('rowheader', { name: 'Tap to next frame' })).toBeVisible();
});
