/** Usage statistics (decision 0011): counted on the phone, kept while offline, uploaded, reported to the admin. */
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import {
  cardAtRest,
  localCount,
  localUsageDays,
  offlineReady,
  showMeaning,
  swipeCard,
  wait,
  type Call
} from '../support/fluent.ts';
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
/** Every page of the admin's usage export for the week (decision 0400), joined as the file the admin saves */
async function exportedWeek(call: Call) {
  const rows: { email: string; data: { faults?: { where: string }[]; context: { browser?: string; os?: string } } }[] =
    [];
  for (let after = ''; ;) {
    const page = await call('GET', '/api/v1/admin/usage/export?days=7' + (after ? '&after=' + after : ''));
    expect(page.status).toBe(200);
    const { rows: more, next } = page.json();
    rows.push(...more);
    if (!next) return rows;
    after = encodeURIComponent(next);
  }
}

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

test(
  'statistics are kept while offline, uploaded when back, and reported to the admin (R378)',
  { tag: '@regression' },
  async ({ learner: { page, email }, context, admin }) => {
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

    // A swipe on the front rates without turning the card over: up is Mastered, right is Knew it. A card whose text
    // scrolls keeps up and down for its text, as a long expression can on the iPhone 15's 659 pt, so it goes right.
    await context.setOffline(true);
    let right = 0;
    const scrolls = async () => {
      await cardAtRest(page);
      return page.locator('article.card').evaluate((card) => card.classList.contains('text-scrolls'));
    };
    while (await scrolls()) {
      await swipeCard(page, 260, 0);
      right++;
    }
    await swipeCard(page, 0, -240);
    if (!right) {
      await swipeCard(page, 260, 0);
      right = 1;
    }
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect.poll(async () => (await localUsageDays(page)).some((d) => d.revision > d.sentRevision)).toBe(true);
    await expect.poll(() => localCount(page, 'rate.knew')).toBe(2 + right);
    expect(await localCount(page, 'rate.missed')).toBe(1);
    expect(await localCount(page, 'rate.known')).toBe(1);
    expect(await localCount(page, 'rate.front'), 'the cards rated from the front').toBe(2 + right);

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

    expect((await exportedWeek(admin.call)).some((row) => row.email === email)).toBe(true);

    await admin.page.goto('/admin/#usage');
    await admin.page.reload();
    await expect(admin.page.getByText('Reviews per day')).toBeVisible();
    // The button joins the export's pages into one file
    await admin.page.getByRole('radio', { name: '7 days' }).click();
    const [download] = await Promise.all([
      admin.page.waitForEvent('download'),
      admin.page.getByRole('button', { name: 'Export JSON' }).click()
    ]);
    expect(download.suggestedFilename()).toMatch(/^fluent-usage-\d{4}-\d{2}-\d{2}-7d\.json$/);
    const saved = JSON.parse(readFileSync(await download.path(), 'utf8')) as { email: string }[];
    expect(saved.some((row) => row.email === email)).toBe(true);
    await admin.page.getByRole('radio', { name: '30 days' }).click();
    let period = 30;
    // With more than 100 accounts the summary omits the list (0237). Read the same week through
    // the visible controls, stopping as soon as the synthetic learner is in a response.
    const rows: { email: string; reviews: number }[] = report.learners;
    if (!rows.length && report.sharing) {
      await admin.page.getByRole('radio', { name: '7 days' }).click();
      period = 7;
      while (rows.length < report.sharing && !rows.some((row) => row.email === email)) {
        const more = admin.page.getByRole('button', { name: rows.length ? 'Show more' : 'Show learners', exact: true });
        const [response] = await Promise.all([
          admin.page.waitForResponse('**/admin/usage/learners?days=7*'),
          more.click()
        ]);
        const batch = (await response.json()) as { learners: typeof rows; next: string | null };
        expect(batch.learners.length).toBeGreaterThan(0);
        rows.push(...batch.learners);
        if (!batch.next) break;
      }
    }
    const me = rows.find((row) => row.email === email);
    expect(me?.reviews).toBeGreaterThanOrEqual(4);
    await expect(admin.page.locator(`td:has-text("${email}")`)).toHaveCount(1);

    // The chart is one control, not a 7 px button per day: one Tab stop, and the keys read the days (design audit D03)
    const chart = admin.page.getByRole('slider', { name: 'Reviews per day' });
    await expect(chart.getByRole('button')).toHaveCount(0);
    // The chart starts again for each period, so the keys wait for the period chosen last
    await expect(chart).toHaveAttribute('aria-valuemax', String(period - 1));
    await chart.focus();
    await admin.page.keyboard.press('End');
    await expect(chart).toHaveAttribute('aria-valuenow', (await chart.getAttribute('aria-valuemax')) ?? 'missing');
    await expect(chart).toHaveAttribute('aria-valuetext', /^\w{3}\s\d{1,2}: [\d,]+\sreviews?, [\d,]+\slearners?$/);
    await expect(chart.locator('.tip')).toContainText('reviews');
    await admin.page.keyboard.press('Home');
    await expect(chart).toHaveAttribute('aria-valuenow', '0');
  }
);

test('a swipe layout change and Show the gestures are counted, and the layout is reported', async ({
  learner: { page },
  admin
}) => {
  await page.goto('/settings/swipe-guide');
  await page.locator('button.row', { hasText: 'Swipe left' }).click();
  await page.locator('dialog[open] button[role=radio]', { hasText: 'Knew it' }).click();
  await expect(page.locator('button.row', { hasText: 'Swipe left' })).toContainText('Knew it');
  await page.getByRole('button', { name: 'Show the gestures' }).click();
  await page.waitForURL((url) => url.pathname === '/');
  await uploadEverything(page);
  const report = (await admin.call('GET', '/api/v1/admin/usage?days=7')).json();
  expect(report.totals.counters['gestures.changed']).toBeGreaterThanOrEqual(1);
  expect(report.totals.counters['gestures.demoReplayed']).toBeGreaterThanOrEqual(1);
  expect(report.gestures.some((g: { value: string }) => g.value === 'knew,missed,known,hide')).toBe(true);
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

test('with statistics off the phone keeps counting but uploads nothing, even after switching back on @C-SYNC-10', async ({
  learner: { page }
}) => {
  const uploads: string[] = [];
  await page.route('**/api/v1/usage', async (route) => {
    uploads.push(route.request().postData() ?? '');
    await route.continue();
  });
  await showMeaning(page);
  await page.goto('/settings/account');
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

  await page.goto('/settings/account');
  await page.getByRole('switch', { name: 'Share usage statistics' }).click();
  await makeUploadDue(page);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await wait(1500);
  const sent = uploads.map((b) => JSON.parse(b) as { days: unknown[] });
  expect(sent.every((b) => b.days.length === 0)).toBe(true);
});

test(
  'a changed choice, the settled daily count and tap timing are counted (R421)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await showMeaning(page);
    await page.keyboard.press('2');
    await expect(page.locator('button.count')).toHaveAccessibleName(/^Today’s plan: 1 of /);
    // The plan's numbers go with the day: how much of the plan is done, out of how many.
    const header = await page.locator('button.count').getAttribute('aria-label');
    const [done, total] = (header?.match(/\d+/g) ?? []).map(Number);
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

    // Each tap, click and key counts once in tap response, where the browser can time it (Event Timing).
    if (await page.evaluate(() => PerformanceObserver.supportedEntryTypes.includes('event'))) {
      await expect
        .poll(async () =>
          (await localUsageDays(page)).reduce((n, d) => n + (d.data.timings.tapMs ?? []).reduce((a, b) => a + b, 0), 0)
        )
        .toBeGreaterThanOrEqual(1);
    }
  }
);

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

test('moves between screens, taps on named controls and where the app was put away reach Usage as hot spots (0483)', async ({
  learner: { page },
  admin
}) => {
  await page.getByRole('link', { name: 'Library' }).click();
  await page.locator('button.row.entry').first().click();
  await expect(page.locator('button.back')).toBeVisible();
  // The app put away, as when the learner goes to the Home Screen, then back
  await page.evaluate(() => {
    for (const state of ['hidden', 'visible']) {
      Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }
  });
  await expect.poll(() => localCount(page, 'exit.expression')).toBe(1);
  for (const name of [
    'path.study.library',
    'path.library.expression',
    'tap.study.tab-library',
    'tap.library.expression'
  ])
    expect(await localCount(page, name), name).toBe(1);
  // No card or text: the expression opened is only "expression"
  const names = (await localUsageDays(page)).flatMap((d) => Object.keys(d.data.counters));
  expect(names.filter((n) => /^(path|tap|exit)\./.test(n)).every((n) => /^[a-z.-]+$/.test(n))).toBe(true);

  await uploadEverything(page);
  const { totals } = (await admin.call('GET', '/api/v1/admin/usage?days=7')).json();
  const counted = ['path.study.library', 'path.library.expression', 'tap.study.tab-library', 'exit.expression'];
  for (const name of counted) expect(totals.counters[name], name).toBeGreaterThanOrEqual(1);
  // Each list shows only its most counted, and the tests before this one count on the same Worker: Admin reads the real
  // answer with this test's hot spots alone
  await admin.page.route('**/api/v1/admin/usage?*', async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.totals.counters = Object.fromEntries(
      Object.entries(json.totals.counters).filter(([n]) => !/^(path|tap|exit)\./.test(n) || counted.includes(n))
    );
    await route.fulfill({ response, json });
  });
  await admin.page.goto('/admin/#usage');
  await admin.page.reload();
  const panel = admin.page.getByRole('region', { name: 'Hot spots' });
  const group = (title: string) =>
    panel.locator('.shares-group').filter({ has: admin.page.getByRole('heading', { name: title }) });
  await expect(group('Moves between screens').getByText('Library › Expression')).toBeVisible();
  await expect(group('Taps').getByText('Study › Tab library')).toBeVisible();
  await expect(group('Put away on').getByText('Expression', { exact: true })).toBeVisible();
});

test('each published script has a private source map that Admin reads and the learner site never serves (0484)', async ({
  learner: { page },
  admin
}) => {
  const script = await page.evaluate(
    () =>
      [...document.scripts].map((s) => s.src.split('/').pop() ?? '').find((name) => /^index-[\w-]+\.js$/.test(name)) ??
      ''
  );
  expect(script).not.toBe('');
  const map = await admin.call('GET', `/api/v1/admin/source-maps/${script}`);
  expect(map.status).toBe(200);
  expect(map.json().sources.some((source: string) => source.includes('apps/learner/src/'))).toBe(true);
  const open = await page.request.get(`/maps/${script}.map`);
  expect(await open.text()).not.toContain('"mappings"');
  expect((await page.request.get(`/assets/${script}.map`)).status()).toBe(404);
});

/** Every fault stored on the phone, from every day (decision 0116) */
const localFaults = async (page: Page) => (await localUsageDays(page)).flatMap((d) => d.data.faults ?? []);

/** Asks the app to take what it kept aside (faults from before an account, the worker's) until `found` holds */
const untilFound = (page: Page, found: (faults: Awaited<ReturnType<typeof localFaults>>) => boolean) =>
  expect
    .poll(
      async () => {
        if (found(await localFaults(page))) return true;
        await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
        return false;
      },
      { timeout: 20_000, intervals: [500] }
    )
    .toBe(true);

/** The owner's switch for fault details, as the phone last heard it (undefined until an upload answered) */
const storedSwitch = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<unknown>((resolve) => {
        const r = indexedDB.open('fluent-usage');
        r.onsuccess = () => {
          const get = r.result.transaction('kv').objectStore('kv').get('diagnostics');
          get.onsuccess = () => {
            r.result.close();
            resolve(get.result);
          };
          get.onerror = () => resolve(undefined);
        };
        r.onerror = () => resolve(undefined);
      })
  );

/** An uncaught error as Fluent's own code would throw it, with a message that must never leave the phone */
const throwInFluent = (page: Page, file: string) =>
  page.evaluate((file) => {
    const err = new TypeError('jean@example.com wrote a private note');
    const url = `${location.origin}/assets/${file}`;
    err.stack = `TypeError: ${err.message}\n    at rate (${url}:1:2345)\n    at ${url}:1:99`;
    dispatchEvent(new ErrorEvent('error', { error: err, message: err.message, filename: url, lineno: 1, colno: 2345 }));
  }, file);

test.describe('faults (decision 0116)', () => {
  test.describe.configure({ mode: 'serial' });

  test('a fault reaches Health with its name and its place in Fluent’s code, never its message @C-ADMIN-10 @C-SYNC-10', async ({
    learner: { page, email },
    admin
  }) => {
    // A name of its own: the local Worker's database keeps what earlier runs sent
    const file = `index-${Date.now().toString(36)}.js`;
    await throwInFluent(page, file);
    await untilFound(page, (faults) => faults.some((f) => f.where === `${file}:1:2345`));
    // An upload sends the stored days as they are (usage-store.ts), so the message is not in them either
    const local = JSON.stringify(await localUsageDays(page));
    expect(local).not.toContain('private note');
    expect(local).not.toContain('jean@example.com');
    // Nor does the phone name its browser: the Worker reads it from the upload's User-Agent header
    expect(local).not.toContain('"browser"');
    await uploadEverything(page);

    // What the server kept, from the admin's export: Safari lets a test see a page's requests only while no service
    // worker controls it, so the upload itself cannot be watched there
    const stored = await exportedWeek(admin.call);
    const day = stored.find((r) => r.email === email && r.data.faults?.some((f) => f.where === `${file}:1:2345`));
    expect(day, 'the day with the fault').toBeTruthy();
    expect(day!.data.context.browser).toMatch(/^[a-z][a-z-]+( \d+)?$/);
    expect(day!.data.context.os).toMatch(/^[a-z][a-z-]+( \d+)?$/);
    expect(JSON.stringify(stored)).not.toContain('private note');

    const health = (await admin.call('GET', '/api/v1/admin/health?days=7')).json();
    expect(health.diagnostics).toBe(true);
    expect(health.faults).toContainEqual(
      expect.objectContaining({ kind: 'script', name: 'TypeError', where: `${file}:1:2345`, phones: 1 })
    );
    const release = health.releases.find((r: { problems: { errors: number } }) => r.problems.errors > 0);
    expect(release.launches).toBeGreaterThanOrEqual(1);
    expect(health.platforms.length).toBeGreaterThan(0);
    expect(health.storage.phones).toBeGreaterThanOrEqual(1);

    await admin.page.goto('/admin/#health');
    await admin.page.reload();
    const faults = admin.page.getByRole('region', { name: 'Faults' });
    await expect(faults.getByRole('rowheader', { name: 'Script error' }).first()).toBeVisible();
    await expect(faults.getByText(`${file}:1:2345`)).toBeVisible();
    await expect(admin.page.getByRole('heading', { name: 'Releases' })).toBeVisible();
    await expect(admin.page.getByRole('heading', { name: 'Storage and updates' })).toBeVisible();
  });

  test(
    'a launch that could not open the learner’s data is counted at the next launch that does (R122)',
    { tag: '@regression' },
    async ({ learner: { page }, consoleErrors }) => {
      // The learner's database refuses to open once, as a broken or blocked IndexedDB does
      await page.addInitScript(() => {
        if (sessionStorage.getItem('fluent.test.failOpen') !== 'once') return;
        sessionStorage.setItem('fluent.test.failOpen', 'done');
        const open = IDBFactory.prototype.open;
        IDBFactory.prototype.open = function (this: IDBFactory, name: string, version?: number) {
          if (name.startsWith('fluent-user-')) throw new DOMException('The data store is unavailable', 'UnknownError');
          return version === undefined ? open.call(this, name) : open.call(this, name, version);
        };
      });
      await page.evaluate(() => sessionStorage.setItem('fluent.test.failOpen', 'once'));
      await page.reload();
      await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
      consoleErrors.splice(0, consoleErrors.length, ...consoleErrors.filter((e) => !e.startsWith('boot failed')));

      await page.reload();
      await expect(page.locator('article.card .hero')).toBeVisible();
      await untilFound(page, (faults) => faults.some((f) => f.kind === 'boot' && f.name === 'UnknownError'));
      expect(await localCount(page, 'error.boot')).toBe(1);
    }
  );

  test('a page the browser ends on screen is reported as a crash at the next launch, with its screen', async ({
    learner: { page },
    context,
    browserName
  }) => {
    test.skip(browserName !== 'chromium', 'only Chrome can end a page on request (checked 2026-12-22)');
    await page.goto('/library');
    await expect(page.getByRole('heading', { name: 'Library' })).toBeVisible();
    await wait(500);
    const cdp = await context.newCDPSession(page);
    // The page never answers this request: its process is gone
    const crashed = page.waitForEvent('crash');
    void cdp.send('Page.crash').catch(() => undefined);
    await crashed;

    const next = await context.newPage();
    await next.goto('/');
    await expect(next.locator('article.card .hero')).toBeVisible();
    await untilFound(next, (faults) => faults.some((f) => f.kind === 'crash' && f.where === 'library'));
    expect((await localFaults(next)).find((f) => f.kind === 'crash')?.generation).toBeGreaterThan(0);
  });

  test(
    'a rating a full phone refused is kept with its error and stored once there is room (R168)',
    { tag: '@regression' },
    async ({ learner: { page }, consoleErrors }) => {
      // The phone is full: every write to IndexedDB fails, as both browsers fail it. Chrome's quota override
      // (Storage.overrideQuotaForOrigin) limits Cache Storage only, not IndexedDB, so the page refuses the writes itself.
      await page.evaluate(() => {
        const phone = window as unknown as { fluentFull?: boolean };
        phone.fluentFull = true;
        for (const name of ['put', 'add'] as const) {
          const write = IDBObjectStore.prototype[name] as (...args: unknown[]) => IDBRequest;
          IDBObjectStore.prototype[name] = function (this: IDBObjectStore, ...args: unknown[]) {
            if (phone.fluentFull) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
            return write.apply(this, args);
          };
        }
      });
      await showMeaning(page);
      await page.keyboard.press('2');
      await wait(1000);
      // Nothing reached the store: the fault waits in localStorage
      expect((await localFaults(page)).some((f) => f.kind === 'save')).toBe(false);

      await page.evaluate(() => ((window as unknown as { fluentFull?: boolean }).fluentFull = false));
      await untilFound(page, (faults) => faults.some((f) => f.kind === 'save' && f.name === 'QuotaExceededError'));
      expect((await localFaults(page)).find((f) => f.kind === 'save')?.where).toBe('rate');
      // The refusals this test makes itself are expected, whichever write met them (R168): the rating's own, logged as
      // "rate failed", and any other write that fell in the same seconds, such as the first round that saves progress
      // to the account (3 seconds after launch) or the usage store's save (2 seconds after a count). Those throw from
      // inside their own request handlers, so the page reports them as errors. Safari in CI, slower than a laptop,
      // met them in two runs in a row. Every other error on the page still fails the test.
      const refused = 'QuotaExceededError: The quota has been exceeded.';
      consoleErrors.splice(
        0,
        consoleErrors.length,
        ...consoleErrors.filter((e) => !e.startsWith('rate failed') && e !== refused)
      );
    }
  );

  test('an installed app whose page the browser removed is reported by its service worker', async ({
    learner: { page }
  }) => {
    await offlineReady(page);
    // The browser cleared Fluent's page from Cache Storage, while the worker's records of it stayed
    await page.evaluate(async () => {
      const html = await caches.open('fluent-html-v1');
      for (const req of await html.keys()) await html.delete(req);
    });
    await page.reload();
    await expect(page.locator('article.card .hero')).toBeVisible();
    await untilFound(page, (faults) => faults.some((f) => f.kind === 'offline' && f.where === 'page'));
  });

  test('the first of a fault reaches Health › Examples and the person’s last 7 days, without the learner’s words (0481, 0482) @C-ADMIN-10', async ({
    learner: { page, email },
    admin
  }) => {
    const file = `index-${Date.now().toString(36)}r.js`;
    await page.evaluate((file) => {
      const url = `${location.origin}/assets/${file}`;
      const err = new TypeError('Cannot read "my private note" from jean@example.com');
      err.stack = `TypeError: x\n    at rate (${url}:1:2345)\n    at https://elsewhere.example/a.js:9:9\n    at ${url}:1:99`;
      dispatchEvent(
        new ErrorEvent('error', { error: err, message: err.message, filename: url, lineno: 1, colno: 2345 })
      );
    }, file);
    // Cleaned on the phone before it is kept
    await expect.poll(() => page.evaluate(() => localStorage.getItem('fluent.faultReports') ?? '')).toContain(file);
    const kept = await page.evaluate(() => localStorage.getItem('fluent.faultReports') ?? '');
    expect(kept).not.toContain('private note');
    expect(kept).not.toContain('jean@example.com');

    const query = `/api/v1/admin/fault-reports?kind=script&name=TypeError&where=${encodeURIComponent(`${file}:1:2345`)}`;
    await expect
      .poll(
        async () => {
          await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
          return (await admin.call('GET', query)).json().examples?.length;
        },
        { timeout: 30_000, intervals: [1000] }
      )
      .toBe(1);
    const [example] = (await admin.call('GET', query)).json().examples;
    expect(example).toMatchObject({
      email,
      message: 'Cannot read <text> from <email>',
      frames: [`${file}:1:2345`, `${file}:1:99`],
      reported: false
    });
    expect(example.trail.length).toBeGreaterThan(0);
    expect(example.context.browser).toMatch(/^[a-z][a-z-]+( \d+)?$/);

    await admin.page.goto('/admin/#health');
    await admin.page.reload();
    const row = admin.page.getByRole('row').filter({ hasText: `${file}:1:2345` });
    await row.getByRole('button', { name: 'Examples' }).click();
    await expect(admin.page.getByText('Cannot read <text> from <email>')).toBeVisible();
    // A script's private map (decision 0484) names each place in the source code; this made-up script gets one here
    await admin.page.route(`**/api/v1/admin/source-maps/${file}`, (route) =>
      route.fulfill({
        json: {
          version: 3,
          sources: ['../../../apps/learner/src/lib/study/study.svelte.ts'],
          names: ['rate'],
          mappings: 'AAyCEA'
        }
      })
    );
    await admin.page.getByText('Stack (2)').click();
    await expect(admin.page.getByText(`${file}:1:99`)).toBeVisible();
    await expect(admin.page.getByText('apps/learner/src/lib/study/study.svelte.ts:42:3').first()).toBeVisible();

    // Clean up now runs the cleanup at once, whatever the hour
    await admin.page.getByRole('button', { name: 'Clean up now' }).click();
    await expect(
      admin.page.getByText(/^(Cleanup finished\.|Part of it is clean\.|The daily cleanup is running\.)/)
    ).toBeVisible();
    // The person's last 7 days show the same report (0482)
    await admin.page.goto('/admin/#users');
    await admin.page.reload();
    await admin.page.getByLabel('Search people by email').fill(email);
    const person = admin.page.getByRole('row').filter({ hasText: email });
    await person.getByText('Last 7 days').first().click();
    await expect(person.getByText('Cannot read <text> from <email>').first()).toBeVisible();
    await expect(person.getByText(/Sessions \d+/).first()).toBeVisible();
  });

  test(
    'with fault details switched off the server keeps none, and phones stop recording them (R298)',
    { tag: '@regression' },
    async ({ learner: { page }, admin }) => {
      await admin.page.goto('/admin/#health');
      await admin.page.reload();
      admin.page.on('dialog', (d) => void d.accept());
      const details = admin.page.getByRole('region', { name: 'Fault details' });
      const stamp = Date.now().toString(36);
      const [first, second] = [`index-a${stamp}.js`, `index-b${stamp}.js`] as const;
      // A first upload can tell this phone about the change before it records the fault (0297).
      await page.context().setOffline(true);
      try {
        await details.getByRole('button', { name: 'Switch off' }).click();
        await expect(details.getByRole('button', { name: 'Switch on' })).toBeVisible();
        await throwInFluent(page, first);
        await untilFound(page, (faults) => faults.some((f) => f.where === `${first}:1:2345`));
        await page.context().setOffline(false);
        await uploadEverything(page);
        // The phone heard the switch with that upload's answer and keeps it for its next launches
        await expect.poll(() => storedSwitch(page)).toBe(false);
        await page.reload();
        await expect(page.locator('article.card .hero')).toBeVisible();
        // The next error is counted, without details
        await throwInFluent(page, second);
        await expect.poll(() => localCount(page, 'error.js'), { timeout: 10_000 }).toBe(2);
        await uploadEverything(page);
        const kept = (await localFaults(page)).map((f) => f.where);
        expect(kept).not.toContain(`${second}:1:2345`);
        expect(await localCount(page, 'error.js')).toBe(2);
        const health = (await admin.call('GET', '/api/v1/admin/health?days=7')).json();
        expect(health.diagnostics).toBe(false);
        const places = health.faults.map((f: { where: string }) => f.where);
        expect(places).not.toContain(`${first}:1:2345`);
        expect(places).not.toContain(`${second}:1:2345`);
      } finally {
        await admin.call('PATCH', '/api/v1/admin/settings', { diagnostics: 'on' });
      }
    }
  );
});

test('Report an issue survives an offline restart and reaches Health once without exception text', async ({
  learner: { page, email },
  context,
  admin
}) => {
  await offlineReady(page);
  await page.goto('/settings');
  await context.setOffline(true);
  const file = 'index-report.js';
  await throwInFluent(page, file);
  await page.getByRole('button', { name: 'Report an issue' }).click();
  const attempts = async () =>
    (await admin.call('GET', '/api/v1/admin/health'))
      .json()
      .attempts.filter((a: { email: string }) => a.email === email);
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.keys(localStorage).some(
          (k) => k.startsWith('fluent.issue.') && localStorage.getItem(k)?.includes('index-report.js')
        )
      )
    )
    .toBe(true);
  expect(await attempts()).toEqual([]);
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'What happened?' })).toBeVisible();
  await context.setOffline(false);
  await expect.poll(attempts).toHaveLength(1);
  const [record] = await attempts();
  expect(record.details).toMatchObject({
    interfaceLanguage: 'en',
    release: expect.stringMatching(/^\d+·/),
    browser: expect.any(String),
    platform: expect.any(String)
  });
  expect(JSON.stringify(record)).not.toContain('private note');
  await admin.page.goto('/admin/#health');
  await admin.page.reload();
  const row = admin.page
    .getByRole('region', { name: 'Issue report attempts' })
    .getByRole('row')
    .filter({ hasText: email });
  await expect(row).toContainText('index-report.js:1:2345');
  await page.evaluate(() => dispatchEvent(new Event('online')));
  expect(await attempts()).toHaveLength(1);
});

test('Report an issue with sharing off sends a one-use retry key without cookies and Health shows only a count', async ({
  learner: { page, email },
  admin
}) => {
  await page.goto('/settings/account');
  const sharing = page.getByRole('switch', { name: 'Share usage statistics' });
  await sharing.click();
  await expect(sharing).toHaveAttribute('aria-checked', 'false');
  await page.goto('/settings');
  const count = async () =>
    (await admin.call('GET', '/api/v1/admin/health'))
      .json()
      .attempts.filter((a: { email: string | null }) => a.email === null)
      .reduce((n: number, a: { total: number }) => n + a.total, 0);
  const before = await count();
  await page.evaluate(() => {
    const send = window.fetch;
    window.fetch = async (input, options) => {
      if (String(input).endsWith('/issue-attempts')) {
        document.body.dataset.report = JSON.stringify([options?.credentials, JSON.parse(String(options?.body))]);
        await send(input, options);
      }
      return send(input, options);
    };
  });
  await page.getByRole('button', { name: 'Report an issue' }).click();
  await expect.poll(count).toBe(before + 1);
  expect(JSON.parse((await page.locator('body').getAttribute('data-report'))!)).toEqual([
    'omit',
    { id: expect.any(String) }
  ]);
  const health = (await admin.call('GET', '/api/v1/admin/health')).json();
  expect(JSON.stringify(health.attempts)).not.toContain(email);
  expect(health.attempts.find((a: { email: string | null }) => !a.email).details).toBeNull();
  // Sending is a separate, explicit choice. The anonymous key never travels with the message.
  const draft = 'Please check the audio on my phone';
  await page.getByRole('textbox', { name: 'What happened?' }).fill(draft);
  await expect(page.getByText(/Only Fluent administrators see your message, screenshot and email\./)).toBeVisible();
  const request = page.waitForRequest('**/api/v1/issue-reports');
  await page.getByRole('button', { name: 'Send report' }).click();
  await expect(page.getByText('Thank you for your feedback.')).toBeVisible();
  const body = (await request).postDataJSON();
  expect(body).toEqual({ id: expect.any(String), accountId: expect.any(String), message: draft });
  expect(body.id).not.toBe(JSON.parse((await page.locator('body').getAttribute('data-report'))!)[1].id);
  const after = (await admin.call('GET', '/api/v1/admin/health')).json();
  expect(JSON.stringify(after.attempts)).not.toContain(email);
  // Sharing is off, so the report names no app or device, and the note on the screen does not promise them
  expect(after.reports.reports).toContainEqual({
    id: expect.any(String),
    email,
    at: expect.any(Number),
    message: draft,
    picture: false,
    details: null
  });
});

test('Health reads the kept issue reports a page at a time, newest first (decision 0491)', async ({ admin }) => {
  const page = admin.page;
  // The real list answers in the same shape: a page and where the next one starts.
  const first = (await admin.call('GET', '/api/v1/admin/issue-reports')).json();
  expect(first).toEqual({ reports: expect.any(Array), next: first.reports.length < 50 ? null : expect.any(String) });
  // 51 kept reports: Health shows 50 and asks for the rest along the cursor the server gave.
  const at = Date.now();
  const report = (n: number) => ({
    id: crypto.randomUUID(),
    at: at - n * 60000,
    email: `reader${n}@example.com`,
    message: `Message ${n}`,
    picture: false,
    details: null
  });
  await page.route('**/api/v1/admin/health?*', async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    const reports = Array.from({ length: 50 }, (_, n) => report(n));
    await route.fulfill({ response, json: { ...data, reports: { reports, next: 'older-than-49' } } });
  });
  const asked: string[] = [];
  await page.route('**/api/v1/admin/issue-reports?*', async (route) => {
    asked.push(new URL(route.request().url()).searchParams.get('before') ?? '');
    await route.fulfill({ json: { reports: [report(50)], next: null } });
  });
  await page.goto('/admin/#health');
  await page.reload();
  const panel = page.getByRole('region', { name: 'Issue reports', exact: true });
  const entries = panel.locator('details');
  await expect(entries).toHaveCount(50);
  await expect(entries.first()).toContainText('reader0@example.com');
  await expect(panel).toContainText('Newest first, kept 13 months; screenshots are kept 60 days.');
  await panel.getByRole('button', { name: 'Show older reports' }).click();
  await expect(entries).toHaveCount(51);
  await expect(entries.last()).toContainText('reader50@example.com');
  await entries.last().locator('summary').click();
  await expect(entries.last()).toContainText('Message 50');
  expect(asked).toEqual(['older-than-49']);
  await expect(panel.getByRole('button', { name: 'Show older reports' })).toHaveCount(0);
});

test('Health shows the last cleanup and explains the shorter account history', async ({ admin }) => {
  const page = admin.page;
  await page.route('**/api/v1/admin/health?*', async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    expect(data.cleanup).toHaveProperty('overdue');
    await route.fulfill({
      response,
      json: {
        ...data,
        cleanup: { finishedAt: Date.now() - 3 * 86400000, deleted: { sessions: 2, usage_days: 11 }, overdue: true }
      }
    });
  });
  await page.goto('/admin/#health');
  await page.reload();
  const line = page.getByText('Last cleanup ·', { exact: false });
  await expect(line).toContainText('Rows removed 13');
  await expect(line).toContainText('Over 48 hours');
  await line.click();
  await expect(page.getByText('Usage 11 ·', { exact: false })).toBeVisible();
  await page.getByRole('radio', { name: '90 days' }).click();
  await expect(page.getByText('Account details, phone counts and exports cover the last 30 days.')).toBeVisible();
});

test('Usage keeps the active count when opening a large list of learners', async ({ admin: { page } }) => {
  await page.route('**/admin/usage?*', async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    await route.fulfill({
      json: {
        ...data,
        activeLearners: 950000,
        sharing: 1000000,
        learners: [],
        daily: [{ day: data.from, learners: 950000, sessions: 950000, activeMs: 9600000, reviews: 950000 }]
      }
    });
  });
  await page.route('**/admin/usage/learners?*', (route) => {
    // Two pages of one learner each: the second asks with the first's cursor (0401)
    const second = new URL(route.request().url()).searchParams.get('before') === '2026-12-20.first';
    return route.fulfill({
      json: {
        next: second ? null : '2026-12-20.first',
        learners: [
          {
            email: `member${second ? 1 : 0}@example.com`,
            activeDays: 2,
            installs: 1,
            sessions: 4,
            reviews: 12,
            activeMs: 10000,
            lastUploadAt: Date.now()
          }
        ]
      }
    });
  });
  await page.goto('/admin/?large#usage');
  const count = page.locator('[aria-label="This period"] dd').first();
  await expect(count).toHaveText('950,000');
  await page.getByRole('button', { name: 'Show learners' }).click();
  await expect(page.getByText('member0@example.com')).toBeVisible();
  await page.getByRole('button', { name: 'Show more', exact: true }).click();
  await expect(page.getByText('member1@example.com')).toBeVisible();
  // The second page said the list ends there
  await expect(page.getByRole('button', { name: 'Show more', exact: true })).toHaveCount(0);
  await expect(count).toHaveText('950,000');
});
