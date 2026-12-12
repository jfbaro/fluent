#!/usr/bin/env node
/**
 * End-to-end check of the gesture guide, gesture remapping and usage statistics against a local Worker
 * (npm run dev). A new learner is invited by the owner, sees the ghost guide, studies, remaps a swipe,
 * replays the guide, keeps studying offline and uploads when the connection returns. The owner then
 * reads the numbers in the admin Usage report and sees the Usage tab.
 *
 *   BASE=http://127.0.0.1:8787 WRANGLER_LOG=/tmp/wrangler.log OWNER=owner@example.com node tests/e2e/gestures-and-usage.mjs
 */
import { mkdirSync } from 'node:fs';
import { BASE, PHONE, chromium, freshEmail, latestCode, report, signIn, swipeCard, wait } from './helpers.mjs';

const OUT = process.env.OUT ?? '/tmp/shots-usage';
const OWNER = process.env.OWNER ?? 'owner@example.com';
const LEARNER = freshEmail('usage');
mkdirSync(OUT, { recursive: true });
const { check, watch, finish } = report();

const browser = await chromium.launch();

// Owner: a desktop browser session for inviting and reading the report. Calls run inside the page so the
// browser keeps the __Host- session cookie exactly as the admin console does.
const admin = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const adminPage = await admin.newPage();
watch(adminPage, 'admin: ', /Failed to load resource.*\b(401|409)\b/); // 409: the deliberate foreign-account upload below
await adminPage.goto(`${BASE}/admin/`);
const call = (method, path, body) =>
  adminPage.evaluate(
    async ({ method, path, body }) => {
      const res = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
      return { status: res.status, headers: Object.fromEntries(res.headers), body: await res.text() };
    },
    { method, path, body }
  );
await call('POST', '/api/v1/auth/request', { email: OWNER });
await wait(600);
const ownerVerify = await call('POST', '/api/v1/auth/verify', { email: OWNER, code: latestCode(OWNER) });
check('owner signs in', ownerVerify.status === 200);
const invited = await call('POST', '/api/v1/admin/users', { email: LEARNER, role: 'learner' });
check('owner invites a learner', invited.status === 201, String(invited.status));

// Learner on a phone.
const ctx = await browser.newContext({ ...PHONE, colorScheme: 'light' });
const page = await ctx.newPage();
watch(page);
const swipe = (dx, dy) => swipeCard(page, dx, dy);
const reveal = async () => {
  await page.click('button.show');
  await wait(300);
};

/** Reads this learner's local usage records straight from IndexedDB */
const localRecords = () =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const r = indexedDB.open('fluent-usage');
        r.onsuccess = () => {
          const all = r.result.transaction('days').objectStore('days').getAll();
          all.onsuccess = () => resolve(all.result.map((d) => ({ day: d.day, revision: d.revision, sentRevision: d.sentRevision, counters: d.data.counters })));
        };
      })
  );
const makeUploadDue = () =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const r = indexedDB.open('fluent-usage');
        r.onsuccess = () => {
          const tx = r.result.transaction('kv', 'readwrite');
          const store = tx.objectStore('kv');
          const keys = store.getAllKeys();
          keys.onsuccess = () => keys.result.filter((k) => String(k).startsWith('upload:')).forEach((k) => store.delete(k));
          tx.oncomplete = () => resolve(true);
        };
      })
  );
const nudge = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

await signIn(page, LEARNER, { closeGuide: false });

// 1. Ghost guide on the first card
await page.waitForSelector('dialog.guide[open]', { timeout: 5000 }).catch(() => undefined);
const ghosts = (await page.locator('dialog.guide[open] .ghost').allTextContents()).map((g) => g.trim());
check('ghost guide shows four arrows on first use', ghosts.length === 4, ghosts.join(' | '));
check('ghosts name the default actions', ghosts.join('|') === 'Effortless|Recalled|Really hard|Hide card');
await wait(500);
await page.screenshot({ path: `${OUT}/gesture-guide-day.png` });
await page.click('dialog.guide[open] >> text=Got it');
await wait(400);
check('guide closes and stays closed', (await page.locator('dialog.guide[open]').count()) === 0);

// 2. Study with each input method
await reveal();
await swipe(-260, 0);
check('left swipe rates Effortless', (await page.locator('.toast').textContent())?.includes('Effortless'));
await reveal();
await page.keyboard.press('2');
await wait(800);
check('key 2 rates Recalled', (await page.locator('.toast').textContent())?.includes('Recalled'));
await reveal();
await page.click('button.review');
await wait(400);
await page.click('dialog[open] >> text=Really hard');
await wait(900);
check('Review sheet rates Really hard', (await page.locator('.toast').textContent())?.includes('Really hard'));

// 3. Remap: up becomes Hide card, so down takes Really hard
await page.goto(`${BASE}/settings`);
await page.click('text=Swipe guide');
await page.waitForURL('**/settings/swipe-guide');
await page.click('button.row:has-text("Swipe up")');
await wait(400);
await page.screenshot({ path: `${OUT}/swipe-guide-picker-day.png` });
await page.click('dialog[open] button[role=radio]:has-text("Hide card")');
await wait(400);
const values = await page.locator('.rows .value').allTextContents();
check('choosing Hide card for up swaps it with down', values.join('|') === 'Effortless|Recalled|Hide card|Really hard', values.join('|'));
await page.screenshot({ path: `${OUT}/swipe-guide-day.png` });

// 4. Replay the guide with the new layout
await page.click('text=Show the guide on the study card');
await page.waitForSelector('dialog.guide[open]', { timeout: 5000 });
const replay = (await page.locator('dialog.guide[open] .ghost').allTextContents()).map((g) => g.trim());
check('replayed guide follows the new layout', replay.join('|') === 'Effortless|Recalled|Hide card|Really hard', replay.join('|'));
await page.click('dialog.guide[open] >> text=Got it');
await wait(400);

// 5. Up now hides, even on the question face
await swipe(0, -240);
const confirmOpen = await page.locator('dialog[open] >> text=Hide this card?').count();
check('up swipe asks to hide on the question face', confirmOpen > 0);
if (confirmOpen) {
  await page.click('dialog[open] button.btn-primary:has-text("Hide card")');
  await wait(900);
}
check('card hidden through the remapped swipe', (await page.locator('.toast').textContent())?.includes('Card hidden'));

// 6. Offline: keep collecting, store locally, upload when back online
await ctx.setOffline(true);
await reveal();
await swipe(260, 0);
await nudge();
await wait(800);
let local = await localRecords();
const pendingOffline = local.some((r) => r.revision > r.sentRevision);
check('offline: statistics are stored locally and wait', pendingOffline, JSON.stringify(local.map((r) => [r.day, r.revision, r.sentRevision])));
check('offline: the rating made offline was counted', local.some((r) => (r.counters['rate.recalled'] ?? 0) >= 2));
await makeUploadDue();
await ctx.setOffline(false);
await wait(2500);
local = await localRecords();
check('back online: every stored day is confirmed by the server', local.length > 0 && local.every((r) => r.revision === r.sentRevision), JSON.stringify(local.map((r) => [r.day, r.revision, r.sentRevision])));

// 7. The owner sees the numbers
const usageReport = JSON.parse((await call('GET', '/api/v1/admin/usage?days=7')).body);
const me = usageReport.learners?.find((l) => l.email === LEARNER);
const c = usageReport.totals?.counters ?? {};
check('report lists the learner with their reviews', me && me.reviews >= 4, JSON.stringify(me));
check('report counts guide shown, closed and replayed', c['guide.shown'] >= 1 && c['guide.dismissed'] >= 2 && c['guide.replayed'] >= 1);
check('report counts the layout change and per-direction swipes', c['gestures.changed'] >= 1 && c['swipe.left'] >= 1 && c['swipe.up'] >= 1);
check('report counts input methods', c['via.swipe'] >= 2 && c['via.key'] >= 1 && c['via.menu'] >= 1);
check('report has frame timing for swipes and screen changes', c['frames.swipe.measured'] >= 1 && c['frames.nav.measured'] >= 1);
check('report has launch and save timings', usageReport.totals.timings.launchMs.p50 !== null && usageReport.totals.timings.saveMs.p50 !== null);
check('report shows the remapped layout', usageReport.gestures.some((g) => g.value === 'effortless,recalled,hide,reallyHard'));
const exported = await call('GET', '/api/v1/admin/usage/export?days=7');
check('export downloads raw days as JSON', exported.status === 200 && (exported.headers['content-disposition'] ?? '').includes('attachment') && JSON.parse(exported.body).length > 0);

// 8. Uploads are tied to the signed-in account
const foreign = await call('POST', '/api/v1/usage', { accountId: 'someone-else', installId: crypto.randomUUID(), days: [] });
check('upload for another account is refused', foreign.status === 409);

// 9. Admin Usage tab renders
await adminPage.goto(`${BASE}/admin/#usage`);
await adminPage.reload();
await adminPage.waitForSelector('text=Reviews per day', { timeout: 10000 });
await wait(500);
await adminPage.screenshot({ path: `${OUT}/admin-usage-desktop.png`, fullPage: true });
check('admin Usage tab shows the learner', (await adminPage.locator(`td:has-text("${LEARNER}")`).count()) > 0);

// 10. Switching statistics off deletes unsent local days
await page.goto(`${BASE}/settings/advanced`);
await page.click('button[role=switch][aria-label="Share usage statistics"], [aria-label="Share usage statistics"]');
await wait(800);
local = await localRecords();
check('switching statistics off clears local days', local.length === 0, String(local.length));

await browser.close();
finish();
