#!/usr/bin/env node
/**
 * Checks a deployed copy of Fluent from outside, on a phone-sized Chrome, the way a visitor meets it (decision
 * 0063). Every site: security headers, sign-in options, the privacy page, robots.txt, the learner's sign-in with no
 * script error and its service worker in control, the release open to anyone (so a phone whose session ended still
 * updates, decision 0113) while recordings are kept from anyone signed out, and the admin's sign-in.
 * A site with a test learner (staging) also signs it in with a code, studies a card, and opens and studies again
 * with no network. Nothing is checked as a learner on production. `deploy` runs it after every deploy; staging must
 * pass it before production can take the same commit.
 *
 *   node tools/release/check-site.mjs --staging                    staging
 *   node tools/release/check-site.mjs                              production
 *   node tools/release/check-site.mjs --url <address> [--learner]  any Worker; with --learner a new learner signs
 *                                                                  in with the code npm run dev logs (CI does this)
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium, devices } from '@playwright/test';
import { clearCodeLimits } from './check-account.mjs';
import { d1Rows } from './d1.mjs';
import { siteOf } from './sites.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const { values } = parseArgs({
  options: { staging: { type: 'boolean' }, url: { type: 'string' }, learner: { type: 'boolean' } }
});
const site = siteOf(values);
const name = values.url ? 'the Worker' : site.name;
const deploymentFile = site.deploymentFile(root);
const deployment = existsSync(deploymentFile) ? JSON.parse(readFileSync(deploymentFile, 'utf8')) : {};
const base = (values.url ?? deployment.url ?? '').replace(/\/$/, '');
if (!base) throw new Error(`No address for ${site.name}: pass --url or set it up first.`);

// The browser helpers read the address from BASE when they load
process.env.BASE = base;
const { PHONE, chromiumLaunchOptions, offlineReady, signIn, uniqueEmail, wait } =
  await import('../../tests/support/fluent.ts');
/** Who signs in, and where the code comes from: the site's test learner, or a new one on a local Worker */
const learner = values.url
  ? values.learner && { email: uniqueEmail('site-check'), sentCode: () => undefined }
  : site.checkAccount && { email: site.checkAccount, sentCode: () => relayedCode(site.checkAccount) };

const failures = [];
async function step(what, check) {
  try {
    await check();
    console.log(`  ok  ${what}`);
  } catch (error) {
    failures.push(what);
    console.log(`  no  ${what}: ${error instanceof Error ? error.message.split('\n')[0] : error}`);
  }
}
async function answers(path, status = 200) {
  const res = await fetch(`${base}${path}`, { redirect: 'manual' });
  if (res.status !== status) throw new Error(`${path} answered ${res.status}, not ${status}`);
  return res;
}

/**
 * The code the site keeps for its invited test learner, read from its database, newest first: relayed in admin-relay
 * mode, and never emailed in email mode, because its address is on example.com, which no email reaches (decision 0107)
 */
function relayedCode(email) {
  const since = Date.now();
  const d1 = (sql) => d1Rows({ root, config: site.config(root) }, sql);
  return async () => {
    for (let tries = 0; tries < 10; tries++) {
      const [row] = d1(
        `SELECT relay_code FROM otp_challenges WHERE relay_code IS NOT NULL AND consumed_at IS NULL AND created_at >= ${since}
           AND user_id = (SELECT id FROM users WHERE email = '${email}') ORDER BY created_at DESC LIMIT 1`
      );
      if (row?.relay_code) return String(row.relay_code);
      await wait(1000);
    }
    throw new Error(`no relayed code for ${email}: is ${email} invited on ${site.name}?`);
  };
}

console.log(`Checking ${name} at ${base}`);
await step('security headers', () =>
  execFileSync('node', ['tools/quality/headers.mjs'], { cwd: root, env: { ...process.env, BASE: base }, stdio: 'pipe' })
);
await step('sign-in options', async () => {
  const options = await (await answers('/api/v1/auth/options')).json();
  if (typeof options !== 'object' || options === null) throw new Error('not a JSON object');
});
await step('privacy page', () => answers('/privacy'));
await step('robots.txt', () => answers('/robots.txt'));

const browser = await chromium.launch(chromiumLaunchOptions());
try {
  const context = await browser.newContext({ ...devices['Pixel 7'], ...PHONE });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await step('learner sign-in on a phone, with no script error', async () => {
    await page.goto(`${base}/sign-in`);
    await page.locator('h1').waitFor();
    if (errors.length) throw new Error(errors.join('; '));
  });
  await step('service worker in control', () =>
    page.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 30_000 })
  );
  await step('release open to anyone, recordings kept from anyone signed out', async () => {
    const html = await (await answers('/')).text();
    const manifest = /releases\/manifest\.[0-9a-f]+\.json/.exec(html)?.[0];
    const sha = /name="fluent-release-manifest-sha256"\s+content="([0-9a-f]{64})"/.exec(html)?.[1];
    if (!manifest || !sha) throw new Error('no release manifest named in the learner page');
    const bytes = Buffer.from(await (await answers(`/${manifest}`)).arrayBuffer());
    if (createHash('sha256').update(bytes).digest('hex') !== sha)
      throw new Error(`/${manifest} is not the release named`);
    // The Worker refuses a recording before it looks for it, so this reads nothing from R2
    await answers('/audio/site-check.mp3', 401);
  });
  if (learner) {
    await step(`signs in as ${learner.email} with a code`, () => {
      // A site's own test learner signs in at every deploy: start its code counters afresh first (R81)
      if (!values.url) clearCodeLimits((sql) => d1Rows({ root, config: site.config(root) }, sql), learner.email);
      return signIn(page, learner.email, learner.sentCode());
    });
    await step('studies a card', () => studyOneCard(page));
    await step('opens and studies again with no network', async () => {
      await offlineReady(page, 120_000);
      await context.setOffline(true);
      const doc = await page.reload();
      if (!doc?.fromServiceWorker()) throw new Error('the page did not come from the service worker');
      await studyOneCard(page);
      await context.setOffline(false);
    });
    if (errors.length) failures.push(`script errors: ${errors.join('; ')}`);
  }
  await step('admin sign-in offers Google', async () => {
    const admin = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    await admin.goto(`${base}/admin/`);
    await admin.getByRole('button', { name: 'Continue with Google' }).waitFor();
  });
} finally {
  await browser.close();
}

/** Shows the meaning of the card on screen and rates it, then waits for the next one */
async function studyOneCard(page) {
  const hero = page.locator('article.card .hero');
  await hero.waitFor({ timeout: 20_000 });
  const term = await hero.textContent();
  await page.keyboard.press('Space');
  await page.keyboard.press('2');
  await page.waitForFunction((before) => document.querySelector('article.card .hero')?.textContent !== before, term, {
    timeout: 10_000
  });
}

if (failures.length) {
  console.error(`${name} at ${base} failed: ${failures.join(', ')}`);
  process.exit(1);
}
console.log(`${name} at ${base} passed every check.`);
