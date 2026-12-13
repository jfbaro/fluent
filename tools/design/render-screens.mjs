#!/usr/bin/env node
/**
 * Renders every learner screen in Day and Night with a month of realistic history (demo-history.mjs),
 * the same way the mockups show the app, plus side-by-side sheets of each mockup next to its render.
 * Output: docs/design/rendered/{day,night}/NN-*.png, the two overviews and docs/design/rendered/compare/.
 *
 *   npm run render:screens          (local Worker running: npm run dev)
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { seedDemoHistory, setEstimateGain } from '../../tests/support/demo-history.ts';
import {
  BASE,
  PHONE,
  ROOT,
  chromiumLaunchOptions,
  codeCount,
  fakeHumanCheck,
  nextCode,
  quietPrompts,
  signIn,
  wait
} from '../../tests/support/fluent.ts';

const OUT = process.env.OUT ?? `${ROOT}/docs/design/rendered`;
const EMAIL = process.env.EMAIL || 'alex@example.com';
for (const theme of ['day', 'night']) mkdirSync(`${OUT}/${theme}`, { recursive: true });

const browser = await chromium.launch(chromiumLaunchOptions());
const ctx = await browser.newContext({ ...PHONE, colorScheme: 'light' });
await quietPrompts(ctx);
const page = await ctx.newPage();
await signIn(page, EMAIL);
const ids = await seedDemoHistory(page);
await page.reload();
await page.waitForSelector('article.card');
await page.goto(`${BASE}/progress`);
await page.waitForSelector('.num');
const estimate = Number((await page.locator('.num').first().textContent())?.replace(/\D/g, ''));
await setEstimateGain(page, ids.accountId, estimate, 18);

const settle = (ms = 550) => wait(ms);
let theme = 'day';
const shot = async (name) => {
  await settle();
  await page.screenshot({ path: `${OUT}/${theme}/${name}.png` });
};
const open = async (path) => {
  await page.goto(`${BASE}${path}`);
  await page.waitForSelector('.screen');
  await settle(350);
};

async function setAppearance(value) {
  await open('/settings/appearance');
  await page.click(`button[role=radio]:has-text("${value}")`);
  await settle(300);
}

async function studyScreens() {
  await open('/');
  await page.waitForSelector('article.card .hero');
  await shot('03-study-question');
  await page.click('button[aria-label="More actions"]');
  await settle(300);
  await page.click('dialog[open] >> text=Swipe guide');
  await shot('04-swipe-guide');
  await page.click('dialog.guide[open] >> text=Got it');
  await settle(300);
  await page.click('button.show');
  await settle(); // the card finishes turning over
  await shot('05-study-answer');
  // Mid-swipe to the left: the card follows the finger and shows Effortless.
  const box = await page.locator('article.card').boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height * 0.3;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(x - i * 4.5, y + i * 0.3);
    await wait(16);
  }
  await shot('06-left-swipe-effortless');
  await page.mouse.move(x, y);
  await page.mouse.up();
  await settle(500);
  // Hide confirmation from a downward swipe on the question face
  await open('/');
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(x, y + i * 24);
    await wait(14);
  }
  await page.mouse.up();
  await page.waitForSelector('dialog[open] >> text=Hide this card?');
  await shot('07-hide-confirmation');
  await page.click('dialog[open] >> text=Cancel');
}

async function otherScreens() {
  await open('/library');
  await shot('08-library');
  await open(`/library/${ids.hidden}`);
  await shot('09-restore-a-hidden-expression');
  await open('/library/new');
  await page.locator('input').first().fill('off the cuff');
  await shot('10-add-an-expression');
  await open('/progress');
  await shot('11-progress');
  await open('/settings');
  await shot('12-settings');
  await open('/settings/pronunciation');
  await shot('13-pronunciation');
  await open('/settings/downloads');
  await shot('14-offline-downloads');
  await open('/settings/account');
  await shot('15-account-and-backup');
  await open('/settings/swipe-guide');
  await shot('16-swipe-guide-settings');
}

await setAppearance('Day');
await studyScreens();
await otherScreens();
theme = 'night';
await setAppearance('Night');
await studyScreens();
await otherScreens();

// Sign-in screens, signed out, in each theme
for (const scheme of ['light', 'dark']) {
  theme = scheme === 'light' ? 'day' : 'night';
  const signedOut = await browser.newContext({ ...PHONE, colorScheme: scheme });
  await fakeHumanCheck(signedOut);
  const p = await signedOut.newPage();
  await p.goto(`${BASE}/sign-in`);
  await p.fill('#email', EMAIL);
  await p.locator('#email').blur();
  await wait(500);
  await p.screenshot({ path: `${OUT}/${theme}/01-email-sign-in.png` });
  const seen = codeCount(EMAIL);
  await p.click('button[type=submit]');
  await p.waitForURL('**/sign-in/code');
  await wait(600);
  await p.locator('.hidden-input').fill((await nextCode(EMAIL, seen)).slice(0, 5));
  await wait(500);
  await p.screenshot({ path: `${OUT}/${theme}/02-one-time-code.png` });
  await signedOut.close();
}
await browser.close();

execFileSync('python3', ['tools/design/compare-mockups.py', OUT], { cwd: ROOT, stdio: 'inherit' });
console.log(`rendered into ${OUT}`);
