/** Usage statistics (decision 0011): counted on the phone, kept while offline, uploaded, reported to the admin. */
import type { Page } from '@playwright/test';
import { idbAll, swipeCard, wait } from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

interface Day {
  day: string;
  revision: number;
  sentRevision: number;
  localOnly?: boolean;
  data: { counters: Record<string, number> };
}

const localDays = (page: Page) => idbAll<Day>(page, 'fluent-usage', 'days');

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

async function reveal(page: Page): Promise<void> {
  await page.click('button.show');
  await expect(page.locator('article.card .meaning')).toBeVisible();
}

test('statistics are kept while offline, uploaded when back, and reported to the admin', async ({
  learner: { page, email },
  context,
  admin
}) => {
  await reveal(page);
  await swipeCard(page, -260, 0);
  await reveal(page);
  await page.keyboard.press('2');
  await wait(800);
  await reveal(page);
  await page.getByRole('button', { name: /^Review/ }).click();
  await page.locator('dialog[open]').getByText('Really hard').click();
  await wait(800);

  await context.setOffline(true);
  await reveal(page);
  await swipeCard(page, 260, 0);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(async () => (await localDays(page)).some((d) => d.revision > d.sentRevision)).toBe(true);
  expect((await localDays(page)).some((d) => (d.data.counters['rate.recalled'] ?? 0) >= 2)).toBe(true);

  await makeUploadDue(page);
  await context.setOffline(false);
  await expect
    .poll(
      async () => {
        const days = await localDays(page);
        return days.length > 0 && days.every((d) => d.revision === d.sentRevision);
      },
      { timeout: 20_000 }
    )
    .toBe(true);

  const report = (await admin.call('GET', '/api/v1/admin/usage?days=7')).json();
  const me = report.learners.find((l: { email: string }) => l.email === email);
  expect(me.reviews).toBeGreaterThanOrEqual(4);
  const c = report.totals.counters;
  expect(c['via.swipe']).toBeGreaterThanOrEqual(2);
  expect(c['via.key']).toBeGreaterThanOrEqual(1);
  expect(c['via.menu']).toBeGreaterThanOrEqual(1);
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

test('the gesture guide and layout changes are counted', async ({ learner: { page }, admin }) => {
  await page.goto('/settings/swipe-guide');
  await page.locator('button.row', { hasText: 'Swipe up' }).click();
  await page.locator('dialog[open] button[role=radio]', { hasText: 'Hide card' }).click();
  await page.getByText('Show the guide on the study card').click();
  await page.locator('dialog.guide[open]').getByText('Got it').click();
  await makeUploadDue(page);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect
    .poll(async () => (await localDays(page)).every((d) => d.revision === d.sentRevision), { timeout: 20_000 })
    .toBe(true);
  const report = (await admin.call('GET', '/api/v1/admin/usage?days=7')).json();
  expect(report.totals.counters['gestures.changed']).toBeGreaterThanOrEqual(1);
  expect(report.totals.counters['guide.replayed']).toBeGreaterThanOrEqual(1);
  expect(report.gestures.some((g: { value: string }) => g.value === 'effortless,recalled,hide,reallyHard')).toBe(true);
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
  await page.click('button.show');
  await page.goto('/settings/advanced');
  await page.getByRole('switch', { name: 'Share usage statistics' }).click();
  await expect
    .poll(async () => {
      const days = await localDays(page);
      return days.length > 0 && days.every((d) => d.localOnly);
    })
    .toBe(true);

  await page.goto('/');
  await reveal(page);
  await page.keyboard.press('2');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect
    .poll(async () => (await localDays(page)).reduce((n, d) => n + (d.data.counters['rate.recalled'] ?? 0), 0))
    .toBeGreaterThanOrEqual(1);
  expect((await localDays(page)).every((d) => d.localOnly)).toBe(true);

  await page.goto('/settings/advanced');
  await page.getByRole('switch', { name: 'Share usage statistics' }).click();
  await makeUploadDue(page);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await wait(1500);
  const sent = uploads.map((b) => JSON.parse(b) as { days: unknown[] });
  expect(sent.every((b) => b.days.length === 0)).toBe(true);
});
