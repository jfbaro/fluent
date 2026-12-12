#!/usr/bin/env node
/**
 * Edge swipe back and haptics in the installed iPhone app (docs/decisions/0012). Chromium stands in for
 * Safari with an iPhone user agent and navigator.standalone, which is what the app checks.
 *
 *   BASE=http://127.0.0.1:8787 WRANGLER_LOG=/tmp/wrangler.log node tests/e2e/edge-back.mjs
 */
import { BASE, PHONE, chromium, freshEmail, invite, report, signIn, swipeCard, wait } from './helpers.mjs';

const OUT = process.env.OUT ?? '/tmp/shots-edge';
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const email = freshEmail('edge');
const r = report();
invite(email);

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...PHONE, userAgent: IPHONE_UA });
// Safari on iPhone: home-screen app, and no Vibration API.
await ctx.addInitScript(() => {
  Object.defineProperty(navigator, 'standalone', { get: () => true });
  delete Navigator.prototype.vibrate;
});
const page = await ctx.newPage();
r.watch(page);
await signIn(page, email);

// Study -> Settings -> Swipe guide, through the app's own navigation
await page.click('button[aria-label="More actions"]');
await wait(300);
await page.click('dialog[open] >> text=Settings');
await page.waitForURL('**/settings');
await wait(450);
await page.click('text=Swipe guide');
await page.waitForURL('**/settings/swipe-guide');
await wait(450);

async function edgeDrag(to, { release = true, shot } = {}) {
  await page.mouse.move(6, 420);
  await page.mouse.down();
  for (let i = 1; i <= 14; i++) {
    await page.mouse.move(6 + ((to - 6) * i) / 14, 420 + i);
    await wait(16);
  }
  if (shot) {
    await wait(120);
    await page.screenshot({ path: `${OUT}/${shot}.png` });
  }
  if (release) await page.mouse.up();
  await wait(600);
}

await edgeDrag(70);
r.check('a short edge drag springs back and stays', page.url().endsWith('/settings/swipe-guide'));
r.check('the underlay is removed after a cancelled drag', (await page.locator('.layer.under').count()) === 0);

await edgeDrag(250, { release: false, shot: 'edge-back-mid-drag' });
const underTitle = await page.locator('.layer.under .title, .layer.under h1').first().textContent().catch(() => null);
r.check('the previous screen shows under the dragged one', (await page.locator('.layer.under').count()) === 1, underTitle ?? '');
await page.mouse.up();
await wait(700);
r.check('a long edge drag goes back', page.url().endsWith('/settings'), page.url());
r.check('exactly one screen remains after the transition', (await page.locator('.layer').count()) === 1);

await edgeDrag(260);
r.check('edge swipe back again reaches study', page.url() === `${BASE}/`, page.url());
r.check('no edge swipe on the study screen', (await page.locator('.layer').count()) === 1);

// Haptics: an iPhone gets the hidden switch once a drag crosses the commit distance
await page.click('button.show');
await wait(300);
await swipeCard(page, 260, 0);
r.check('crossing the commit distance creates the haptic switch on iPhone', (await page.locator('input[switch]').count()) === 1);

await browser.close();
r.finish();
