#!/usr/bin/env node
/**
 * Renders every learner screen in Day and Night with a month of realistic history (demo-history.mjs),
 * the same way the mockups show the app, plus side-by-side sheets of each mockup next to its render. Listen's
 * screens use a second learner whose misses are on the cards with test recordings.
 * Output: docs/design/rendered/{day,night}/NN-*.png, the two overviews and docs/design/rendered/compare/.
 *
 *   npm run render:screens          (local Worker running: npm run dev -- --audio-fixtures)
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { expandProgress, seedDemoHistory, seedUsageDays, setEstimateGain } from '../../tests/support/demo-history.ts';
import {
  BASE,
  ENGLISH_AND_PORTUGUESE,
  PHONE,
  ROOT,
  askToHide,
  heroText,
  chromiumLaunchOptions,
  codeCount,
  fakeHumanCheck,
  nextCode,
  quietPrompts,
  signIn,
  speaks,
  wait
} from '../../tests/support/fluent.ts';
import { pauseOnPlayer, recordedCards, saveMisses } from '../../tests/support/listen.ts';
import { NAMED, passkeyPhone } from '../../tests/support/passkey.ts';
import { INSTALL_SCREENSHOTS, INSTALL_SCREENSHOT_SIZE } from './install-screenshots.mjs';
import { launchFile } from './launch-screens.mjs';
import { loadSharp } from './sharp.mjs';

const OUT = process.env.OUT ?? `${ROOT}/docs/design/rendered`;
/** Safari 26 on an iPhone, which offers the Home Screen before signing in (decision 0079) */
const IPHONE_SAFARI_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const EMAIL = process.env.EMAIL || 'alex@example.com';
for (const theme of ['day', 'night']) mkdirSync(`${OUT}/${theme}`, { recursive: true });

const browser = await chromium.launch(chromiumLaunchOptions());
const ctx = await browser.newContext({ ...PHONE, colorScheme: 'light' });
await quietPrompts(ctx);
// An English phone that also lists Portuguese, as the mockups were drawn: Translation assistance starts in Portuguese
await speaks(ctx, ENGLISH_AND_PORTUGUESE);
const page = await ctx.newPage();
await signIn(page, EMAIL);
const ids = await seedDemoHistory(page);
// Days in the app, the plan finished on most, so Progress shows the learner profile's suggestion (decision 0065)
await seedUsageDays(page, ids.accountId, { used: 10, finished: 9 });
await page.reload();
await page.waitForSelector('article.card');
await page.goto(`${BASE}/progress`);
await page.waitForSelector('.num');
const estimate = Number((await page.locator('.num').first().textContent())?.replace(/\D/g, ''));
await setEstimateGain(page, ids.accountId, estimate, 18);
// Translation assistance on: the mockups show Translate on the back of a card and a translation on an expression's
// page (decisions 0093 and 0118)
await page.goto(`${BASE}/settings/explanations`);
await page.getByRole('switch', { name: 'Translation assistance' }).click();
await wait(300);

/** Waits for the moment `reached` sees on the page and holds it: every animation on the page is paused there */
const stillAt = async (p, reached) => {
  await p.waitForFunction(reached, undefined, { polling: 'raf' });
  await p.evaluate(() => document.getAnimations().forEach((a) => a.pause()));
};
const settle = (ms = 550) => wait(ms);
let theme = 'day';
const shot = async (name) => {
  await settle();
  await page.screenshot({ path: `${OUT}/${theme}/${name}.png` });
};
/** The whole of a screen that scrolls, in one tall picture */
const shotWhole = async (name) => {
  await settle();
  await expandProgress(page);
  await page.screenshot({ path: `${OUT}/${theme}/${name}.png` });
  await page.setViewportSize(PHONE.viewport);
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

/** Drags the card twelve steps of (stepX, stepY) and holds it there; returns a release that lets it spring back */
async function holdSwipe(stepX, stepY) {
  const box = await page.locator('article.card').boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height * 0.3;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(x + i * stepX, y + i * stepY);
    await wait(16);
  }
  return async () => {
    await page.mouse.move(x, y);
    await page.mouse.up();
    await settle(500);
  };
}

async function studyScreens() {
  await open('/');
  await page.waitForSelector('article.card .hero');
  await shot('03-study-question');
  // Mid-swipe up on the front: the card tips back under the finger and shows Mastered (decision 0059).
  let release = await holdSwipe(0, -9);
  await shot('04-up-swipe-know-it-by-heart');
  await release();
  await page.click('article.card .hero'); // a tap turns the card over
  await settle(); // the card finishes turning over
  await shot('05-study-answer');
  // Translate shows the meaning and example in Portuguese in their place, and nothing else moves (decision 0118)
  await page.click('article.card button.translate');
  await shot('40-study-answer-translated');
  await page.click('article.card button.translate');
  await settle();
  // Mid-swipe to the left on the answer: the card follows the finger and shows Missed it, ready to rate.
  release = await holdSwipe(-9, 0.5);
  await shot('06-left-swipe-missed-it');
  await release();
  // Hide card asks first
  await askToHide(page, await heroText(page));
  await shot('07-hide-confirmation');
  await page.click('dialog[open] >> text=Cancel');
}

/** Sets the interface language on Settings › Appearance & language, by the language's own name */
async function chooseInterface(p, name) {
  await p.goto(`${BASE}/settings/interface`);
  await p.click(`button[role=radio]:has-text("${name}")`);
  await wait(300);
}

/** The screens with the tab bar in Portuguese, as their mockups were drawn (decision 0084) */
async function tabScreens() {
  await chooseInterface(page, 'Português');
  await open('/');
  await page.waitForSelector('article.card .hero');
  await shot('32-study-tabs');
  await open('/library');
  await shot('34-library-tabs');
  await open('/progress');
  await shot('35-progress-tabs');
  await open('/settings');
  await shot('36-settings-tabs');
  await chooseInterface(page, 'English');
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
  await shotWhole('25-progress-whole');
  await open('/settings');
  await shot('12-settings');
  await open('/settings/explanations');
  await shot('39-explanations-translation-assistance');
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
await tabScreens();
theme = 'night';
await setAppearance('Night');
await studyScreens();
await otherScreens();
await tabScreens();

// Sign-in screens, signed out, in each theme
for (const scheme of ['light', 'dark']) {
  theme = scheme === 'light' ? 'day' : 'night';
  const signedOut = await browser.newContext({ ...PHONE, colorScheme: scheme });
  await fakeHumanCheck(signedOut);
  const p = await signedOut.newPage();
  // The welcome of someone new on this phone (decision 0079); in Safari on an iPhone it offers the Home Screen first
  await p.goto(`${BASE}/`);
  await p.waitForURL('**/welcome');
  await wait(500);
  await p.screenshot({ path: `${OUT}/${theme}/28-welcome.png` });
  const iphone = await browser.newContext({ ...PHONE, colorScheme: scheme, userAgent: IPHONE_SAFARI_UA });
  const w = await iphone.newPage();
  await w.goto(`${BASE}/`);
  await w.waitForURL('**/welcome');
  await wait(500);
  await w.screenshot({ path: `${OUT}/${theme}/27-welcome-iphone-safari.png` });
  // Continue in Safari warns first (decision 0101)
  await w.locator('.welcome .quiet').click();
  await w.locator('dialog[open] .not-now').waitFor();
  await wait(500);
  await w.screenshot({ path: `${OUT}/${theme}/38-welcome-browser-warning.png` });
  await iphone.close();
  await p.getByRole('button', { name: 'Get started' }).click();
  await p.waitForURL('**/sign-in');
  await p.locator('button.google').waitFor();
  await wait(500);
  await p.screenshot({ path: `${OUT}/${theme}/01-sign-in.png` });
  await p.locator('button.to-email').click();
  await p.waitForURL('**/sign-in/email');
  await p.fill('#email', EMAIL);
  await p.locator('#email').blur();
  await wait(500);
  await p.screenshot({ path: `${OUT}/${theme}/01-email-sign-in.png` });
  const seen = codeCount(EMAIL);
  await p.click('button[type=submit]');
  await p.waitForURL('**/sign-in/code');
  await wait(600);
  const code = await nextCode(EMAIL, seen);
  await p.locator('.hidden-input').fill(code.slice(0, 5));
  await wait(500);
  await p.screenshot({ path: `${OUT}/${theme}/02-one-time-code.png` });
  await signedOut.close();

  // Your way and the gesture demonstration on the first card, for someone signing in on this phone for the first
  // time (decision 0290)
  const first = await browser.newContext({ ...PHONE, colorScheme: scheme });
  await fakeHumanCheck(first);
  await speaks(first, ENGLISH_AND_PORTUGUESE); // Your way offers meanings in English or Portuguese (0093)
  const f = await first.newPage();
  const newEmail = `first-${theme}-${Date.now()}@example.com`;
  await f.goto(`${BASE}/sign-in/email`);
  await f.fill('#email', newEmail);
  const before = codeCount(newEmail);
  await f.click('button[type=submit]');
  await f.waitForURL('**/sign-in/code');
  await f.locator('.hidden-input').fill(await nextCode(newEmail, before));
  await f.waitForURL('**/your-way');
  await wait(600);
  await f.screenshot({ path: `${OUT}/${theme}/29-your-way.png` });
  await f.getByRole('button', { name: 'Start studying' }).click();
  // The hand arrives over the front and presses to turn it; then, on the back, it pulls the card toward Knew it. Each
  // moment is held still (every animation paused) for its picture.
  await stillAt(f, () => {
    const ring = document.querySelector('.ghost .ring');
    return !!ring && Number(getComputedStyle(ring).opacity) > 0.9;
  });
  await f.screenshot({ path: `${OUT}/${theme}/30-gesture-demo.png` });
  await f.evaluate(() => document.getAnimations().forEach((a) => a.play()));
  await stillAt(f, () => {
    const name = document.querySelector('article.card .label-right');
    return !!name && Number(getComputedStyle(name).opacity) > 0.99;
  });
  await f.screenshot({ path: `${OUT}/${theme}/31-gesture-demo-swipe.png` });
  await first.close();

  // Production's code way in, where an administrator relays codes by invitation (decision 0076)
  const relayed = await browser.newContext({ ...PHONE, colorScheme: scheme });
  await fakeHumanCheck(relayed);
  await relayed.route('**/api/v1/auth/options', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), signUp: 'invite' } });
  });
  const r = await relayed.newPage();
  await r.goto(`${BASE}/sign-in`);
  await r.locator('button.to-email').click();
  await r.waitForURL('**/sign-in/email');
  await r.getByRole('heading', { name: 'Invitation code' }).waitFor();
  await wait(500);
  await r.screenshot({ path: `${OUT}/${theme}/26-invitation-code.png` });
  await relayed.close();
}
// The question after a sign-in on an iPhone with Face ID, then Passkeys and Sign in there (decisions 0534 and 0537)
for (const scheme of ['light', 'dark']) {
  theme = scheme === 'light' ? 'day' : 'night';
  const keeper = await browser.newContext({ ...PHONE, colorScheme: scheme, userAgent: IPHONE_SAFARI_UA });
  await quietPrompts(keeper);
  const p = await keeper.newPage();
  await passkeyPhone(p, 'chromium');
  await signIn(p, `passkeys-${theme}-${Date.now()}@example.com`, undefined, { origin: NAMED });
  const question = p.getByRole('dialog', { name: 'Use Face ID next time?' });
  await question.getByRole('button', { name: 'Turn on' }).waitFor();
  await wait(700);
  await p.screenshot({ path: `${OUT}/${theme}/43-face-id-next-time.png` });
  await question.getByRole('button', { name: 'Turn on' }).click();
  await p.getByText('Next time, sign in with Face ID.').waitFor();
  await p.goto(`${NAMED}/settings/passkeys`);
  await p.locator('.rows li').waitFor();
  await p.reload();
  await p.locator('.rows li').waitFor();
  await wait(500);
  await p.screenshot({ path: `${OUT}/${theme}/41-passkeys.png` });
  await p.goto(`${NAMED}/settings/account`);
  await p.getByRole('button', { name: 'Sign out', exact: true }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Sign out', exact: true }).click();
  await p.waitForURL('**/sign-in');
  await p.getByRole('button', { name: 'Sign in with Face ID' }).waitFor();
  await wait(700);
  await p.screenshot({ path: `${OUT}/${theme}/42-sign-in-with-a-passkey.png` });
  await keeper.close();
}
// Listen, for a learner whose misses are on the cards with test recordings (the local Worker publishes them:
// npm run dev -- --audio-fixtures). Listen is only offered once recordings are published.
for (const scheme of ['light', 'dark']) {
  theme = scheme === 'light' ? 'day' : 'night';
  const listenCtx = await browser.newContext({ ...PHONE, colorScheme: scheme });
  await quietPrompts(listenCtx);
  const p = await listenCtx.newPage();
  await signIn(p, `listen-${theme}@example.com`);
  const recorded = await recordedCards(p);
  if (!recorded.length) {
    console.log('Listen skipped: start the Worker with --audio-fixtures to render it');
    await listenCtx.close();
    break;
  }
  const snap = async (name, ms = 550) => {
    await wait(ms);
    await p.screenshot({ path: `${OUT}/${theme}/${name}.png` });
  };
  await saveMisses(p, recorded.slice(0, 2));
  await p.reload();
  await p.waitForSelector('article.card');
  await p.goto(`${BASE}/listen`);
  await p.waitForSelector('.state-mark');
  await snap('18-listen-locked');
  await saveMisses(p, recorded.slice(2, 10), 2);
  await p.goto(`${BASE}/listen`);
  // Listen opens on its player, silent (decision 0533): here before its first Play
  const play = p.locator('.transport .main:enabled');
  await play.waitFor();
  await snap('19-listen');
  // Listen's tab in Portuguese, as its mockup was drawn (decision 0084)
  await chooseInterface(p, 'Português');
  await p.goto(`${BASE}/listen`);
  await play.waitFor();
  await snap('33-listen-tabs');
  await chooseInterface(p, 'English');
  await p.goto(`${BASE}/listen`);
  await play.click();
  await p.getByRole('button', { name: 'Skip intro' }).click();
  await p.getByText(/^Meaning in [3-5]\u00a0s$/).waitFor({ timeout: 15_000 });
  await snap('20-listen-player', 0);
  await p.getByRole('button', { name: 'Hear meaning now' }).click();
  await p.locator('.example').waitFor();
  await snap('21-listen-meaning', 250);
  await pauseOnPlayer(p);
  // Two expressions on, so the list shows the current expression and two earlier ones.
  await p.getByRole('button', { name: 'Next expression' }).click();
  await p.getByRole('button', { name: 'Next expression' }).click();
  await p.getByText(/^Expression 3 of\s\d+$/).waitFor();
  await p.getByRole('button', { name: 'Listening list' }).click();
  await snap('22-listening-list');
  await p.keyboard.press('Escape');
  await p.goto(`${BASE}/listen`);
  await p.getByRole('button', { name: 'Start from the beginning' }).waitFor();
  await snap('23-listen-resume');
  await p.goto(`${BASE}/settings/listen`);
  await p.waitForSelector('.screen');
  await snap('24-listen-settings', 350);
  await listenCtx.close();
}
await browser.close();

// The iPhone launch image (decision 0087) of the phone the renders use, at their size
const sharp = loadSharp();
for (const theme of ['day', 'night'])
  await sharp(`${ROOT}/apps/learner/src/assets/launch/${launchFile({ width: 390, height: 844, scale: 3 }, theme)}`)
    .resize(PHONE.viewport.width * 2, PHONE.viewport.height * 2)
    .toFile(`${OUT}/${theme}/37-launch.png`);

// The install manifest's screenshots (decision 0091) are these Day renders; only a run into the project's own folder
// writes them, so a trial run elsewhere (OUT) leaves the app alone.
if (!process.env.OUT) {
  const { width, height } = INSTALL_SCREENSHOT_SIZE;
  mkdirSync(`${ROOT}/apps/learner/src/assets/install`, { recursive: true });
  for (const { render, file } of INSTALL_SCREENSHOTS)
    await sharp(`${OUT}/day/${render}.png`)
      .resize(width, height)
      .png({ palette: true, colours: 128, effort: 10, compressionLevel: 9 })
      .toFile(`${ROOT}/apps/learner/src/assets/install/${file}`);
}

execFileSync('python3', ['tools/design/compare-mockups.py', OUT], { cwd: ROOT, stdio: 'inherit' });
console.log(`rendered into ${OUT}`);
