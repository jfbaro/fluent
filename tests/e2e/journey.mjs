#!/usr/bin/env node
/**
 * End-to-end journey against a local Worker (npm run dev): sign in, study, swipe, undo, hide, library,
 * add expression, progress, settings, offline relaunch. Screenshots of a new account go to OUT (/tmp/shots);
 * the reference renders with a month of history come from render-screens.mjs.
 *
 *   BASE=http://127.0.0.1:8787 WRANGLER_LOG=/tmp/wrangler.log node tests/e2e/journey.mjs
 */
import { mkdirSync } from 'node:fs';
import { BASE, PHONE, chromium, freshEmail, invite, latestCode, report, swipeCard, wait } from './helpers.mjs';

const OUT = process.env.OUT ?? '/tmp/shots';
const EMAIL = freshEmail('journey');
mkdirSync(OUT, { recursive: true });
invite(EMAIL);
const { check, watch, finish } = report();

const browser = await chromium.launch();
const context = await browser.newContext({ ...PHONE, colorScheme: 'light', serviceWorkers: 'allow' });
const page = await context.newPage();
watch(page);

const shot = async (name) => {
  await wait(450);
  await page.screenshot({ path: `${OUT}/${name}.png` });
};

const swipe = (dx, dy) => swipeCard(page, dx, dy, { settle: 700 });

// 1. Sign in
await page.goto(`${BASE}/`);
await page.waitForURL('**/sign-in');
await page.fill('#email', EMAIL);
await shot('01-email-sign-in');
await page.click('button[type=submit]');
await page.waitForURL('**/sign-in/code');
await wait(800);
const code = latestCode(EMAIL);
check('sign-in code delivered (dev log)', !!code);
await page.locator('.hidden-input').fill(code.slice(0, 5));
await shot('02-one-time-code');
await page.locator('.hidden-input').fill(code);
await page.waitForSelector('article.card', { timeout: 15000 });
check('signed in and first card shown', true);

// 2. Swipe guide shows once
await wait(500);
const guide = await page.locator('dialog[open] >> text=Swipe to review').count();
check('swipe guide appears on first study', guide > 0);
await shot('04-swipe-guide');
await page.click('dialog[open] >> text=Got it');
await wait(400);
await shot('03-study-question');

// 3. Reveal and rate by swipe left (Effortless)
const firstTerm = await page.locator('article.card .hero').textContent();
await page.click('text=Show meaning');
await wait(500);
await shot('05-study-answer');
// capture mid-swipe frame
{
  const card = page.locator('article.card');
  const box = await card.boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height * 0.3;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) { await page.mouse.move(x - i * 12, y); await wait(16); }
  await wait(120);
  await page.screenshot({ path: `${OUT}/06-left-swipe-effortless.png` });
  for (let i = 9; i <= 20; i++) { await page.mouse.move(x - i * 14, y); await wait(12); }
  await page.mouse.up();
  await wait(800);
}
const secondTerm = await page.locator('article.card .hero').textContent();
check('left swipe advances to the next card', firstTerm !== secondTerm, `${firstTerm} -> ${secondTerm}`);
const count1 = await page.locator('.count span').textContent();
check('progress count updates', /^1 \/ \d+/.test(count1.trim()), count1);

// 4. Undo restores the answer face of the previous card
await page.click('.toast button');
await wait(500);
const undoTerm = await page.locator('article.card .hero').textContent();
const answerVisible = await page.locator('article.card .meaning').count();
check('undo restores previous card on answer face', undoTerm === firstTerm && answerVisible > 0, undoTerm);

// 5. Swipe right (Recalled) commits, a short drag returns to rest
await swipe(40, 0);
check('short drag does not rate', (await page.locator('article.card .hero').textContent()) === firstTerm);
await swipe(260, 0);
check('right swipe rates', (await page.locator('article.card .hero').textContent()) !== firstTerm);

// 6. Up swipe needs the answer face; down swipe hides with confirmation
const beforeUp = await page.locator('article.card .hero').textContent();
await swipe(0, -300);
check('up swipe ignored on question face', (await page.locator('article.card .hero').textContent()) === beforeUp);
await swipe(0, 280);
await wait(300);
check('down swipe asks before hiding', (await page.locator('dialog[open] >> text=Hide this card?').count()) > 0);
await shot('07-hide-confirmation');
await page.click('dialog[open] .btn-primary');
await wait(800);
check('card hidden after confirmation', (await page.locator('article.card .hero').textContent()) !== beforeUp, beforeUp);

// 7. Keyboard path: space reveals, 2 rates Recalled
const kbTerm = await page.locator('article.card .hero').textContent();
await page.keyboard.press('Space');
await wait(300);
await page.keyboard.press('2');
await wait(900);
check('keyboard reveal and rating', (await page.locator('article.card .hero').textContent()) !== kbTerm);

// 8. Library, hidden filter, detail of hidden card, restore
await page.click('button[aria-label=Library]');
await page.waitForURL('**/library');
await wait(500);
await shot('08-library');
await page.click('button[role=radio] >> text=Hidden');
await wait(300);
const hiddenRows = await page.locator('.entry').count();
check('hidden filter lists the hidden card', hiddenRows === 1, String(hiddenRows));
await page.locator('.entry').first().click();
await page.waitForURL('**/library/en-*');
await wait(600);
await shot('09-restore-a-hidden-expression');
await page.click('text=Restore to study');
await wait(400);
check('restore removes hidden badge', (await page.locator('text=Hidden from study').count()) === 0);
await page.click('button.back');
await wait(500);

// 9. Search
await page.click('button[role=radio] >> text=All');
await page.fill('input[type=search]', 'circle back');
await wait(300);
check('search finds expression', (await page.locator('.entry .term').first().textContent()) === 'circle back');
await page.fill('input[type=search]', '');

// 10. Add expression (private)
await page.click('button[aria-label="Add expression"]');
await page.waitForURL('**/library/new');
await page.fill('#term', 'off the cuff');
await wait(300);
await shot('10-add-an-expression');
await page.click('text=Add a meaning');
await page.fill('textarea', 'Without preparation');
await page.click('text=Save');
await page.waitForURL('**/library/u-*');
check('private expression saved', true);
await page.goto(`${BASE}/library`);
await page.click('button[role=radio] >> text=Mine');
await wait(300);
check('mine filter shows personal expression', (await page.locator('.entry .term').first().textContent()) === 'off the cuff');

// 11. Progress and settings screens
await page.goto(`${BASE}/progress`);
await wait(800);
await shot('11-progress');
await page.goto(`${BASE}/settings`);
await wait(500);
await shot('12-settings');
await page.goto(`${BASE}/settings/swipe-guide`);
await shot('16-swipe-guide-settings');
await page.goto(`${BASE}/settings/pronunciation`);
await wait(500);
await shot('13-pronunciation');
await page.goto(`${BASE}/settings/downloads`);
await wait(1500);
await shot('14-offline-downloads');
await page.goto(`${BASE}/settings/account`);
await wait(500);
await shot('15-account-and-backup');

// 12. Service worker: offline relaunch
await page.goto(`${BASE}/`);
await page.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 20000 });
const status = await page.evaluate(async () => {
  await new Promise((r) => setTimeout(r, 3000));
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = (e) => resolve(e.data.status);
    navigator.serviceWorker.controller.postMessage({ type: 'status', protocol: 1 }, [ch.port2]);
  });
});
check('service worker committed a release and is offline ready', status.activeGeneration >= 1 && status.offlineReady, JSON.stringify(status));
await context.setOffline(true);
const offlineDoc = await page.reload();
await page.waitForSelector('article.card', { timeout: 10000 });
check(
  'the installed app is served by the service worker with the Content Security Policy',
  offlineDoc?.fromServiceWorker() && (offlineDoc.headers()['content-security-policy'] ?? '').includes("script-src 'self'")
);
const offlineTerm = await page.locator('article.card .hero').textContent();
check('cold reload offline shows a card', !!offlineTerm, offlineTerm);
await page.click('text=Show meaning');
await page.keyboard.press('3');
await wait(900);
check('rating works offline', (await page.locator('article.card .hero').textContent()) !== offlineTerm);
await page.goto(`${BASE}/library`).catch(() => undefined);
await page.waitForSelector('.entry', { timeout: 10000 });
check('library opens offline', true);
await context.setOffline(false);

// 13. Night mode: every screen
await page.goto(`${BASE}/settings/appearance`);
await page.click('button[role=radio] >> text=Night');
await wait(400);
const theme = await page.evaluate(() => document.documentElement.dataset.theme);
check('night theme applied', theme === 'night');
const night = async (path, name, prep) => {
  await page.goto(`${BASE}${path}`);
  await wait(600);
  if (prep) await prep();
  await shot(`night-${name}`);
};
await night('/', '03-study-question');
await night('/', '05-study-answer', () => page.click('text=Show meaning'));
await night('/', '04-swipe-guide', async () => { await page.click('button[aria-label="More actions"]'); await wait(300); await page.click('dialog[open] >> text=Swipe guide'); });
await night('/', '07-hide-confirmation', async () => { await swipe(0, 280); });
await page.keyboard.press('Escape');
await night('/library', '08-library');
await night('/library/new', '10-add-an-expression', () => page.fill('#term', 'off the cuff'));
await night('/progress', '11-progress');
await night('/settings', '12-settings');
await night('/settings/swipe-guide', '16-swipe-guide-settings');
await night('/settings/pronunciation', '13-pronunciation');
await night('/settings/downloads', '14-offline-downloads');
await night('/settings/account', '15-account-and-backup');
await night('/', '06-left-swipe-effortless', async () => {
  await page.click('text=Show meaning');
  await wait(400);
  const box = await page.locator('article.card').boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height * 0.3;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) { await page.mouse.move(x - i * 12, y); await wait(16); }
  await wait(120);
});
await page.mouse.up();
await wait(600);
// Hidden expression detail in Night
await page.goto(`${BASE}/library`);
await page.locator('.entry').first().click();
await wait(500);
await page.click('button[aria-label="More actions"]');
await wait(300);
await page.click('dialog[open] >> text=Hide from study');
await wait(700);
await shot('night-09-restore-a-hidden-expression');

// Sign-in screens in Night (signed-out, device in dark mode, appearance Automatic)
const dark = await browser.newContext({ ...PHONE, colorScheme: 'dark' });
const dp = await dark.newPage();
await dp.goto(`${BASE}/sign-in`);
await dp.fill('#email', EMAIL);
await wait(400);
await dp.screenshot({ path: `${OUT}/night-01-email-sign-in.png` });
await dp.click('button[type=submit]');
await dp.waitForURL('**/sign-in/code');
await dp.locator('.hidden-input').fill('48291');
await wait(400);
await dp.screenshot({ path: `${OUT}/night-02-one-time-code.png` });
await dark.close();

await browser.close();
finish();
