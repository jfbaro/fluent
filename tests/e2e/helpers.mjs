/**
 * Shared pieces of the end-to-end checks. Every script runs against a local Worker started with
 * `npm run dev` (sign-in codes are read from its log) and drives Chromium through Playwright.
 *
 *   BASE            Worker address, default http://127.0.0.1:8787
 *   WRANGLER_LOG    file the dev server writes to, default /tmp/wrangler.log
 *   PLAYWRIGHT_PATH Playwright module to load, default the project's own
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
export const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? 'playwright');
export const BASE = process.env.BASE ?? 'http://127.0.0.1:8787';
export const LOG = process.env.WRANGLER_LOG ?? '/tmp/wrangler.log';

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** A unique address per run, so every script starts with a fresh learner */
export const freshEmail = (name) => process.env.EMAIL || `${name}-${Date.now()}@example.com`;

export const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'en-US' };

/** PASS/FAIL lines and an exit code. Console errors collected through `watch` fail the run too. */
export function report() {
  const results = [];
  const errors = [];
  return {
    errors,
    check(name, ok, detail = '') {
      results.push({ name, ok: !!ok });
      console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
    },
    watch(page, label = '', ignore = /Failed to load resource.*\b(401|503)\b/) {
      page.on('console', (m) => m.type() === 'error' && !ignore.test(m.text()) && errors.push(`${label}${m.text()}`));
      page.on('pageerror', (e) => errors.push(`${label}${e}`));
    },
    finish() {
      const passed = results.filter((r) => r.ok).length;
      console.log(`\n${passed}/${results.length} checks passed`);
      console.log(errors.length ? `console errors:\n${errors.join('\n')}` : 'no console errors');
      process.exit(passed === results.length && !errors.length ? 0 : 1);
    }
  };
}

export function latestCode(email) {
  const escaped = email.replace(/[.+]/g, '\\$&');
  return [...readFileSync(LOG, 'utf8').matchAll(new RegExp(`sign-in code for ${escaped}: (\\d{6})`, 'g'))].at(-1)?.[1];
}

/** Puts an address on the local allowlist (the owner's job in production) */
export function invite(email, role = 'learner') {
  const safe = email.toLowerCase().replace(/'/g, '');
  execFileSync(
    'npx',
    ['wrangler', 'd1', 'execute', 'DB', '--local', '--config', 'worker/wrangler.jsonc', '--command',
      `INSERT OR IGNORE INTO users (id, email, role, status, created_at, updated_at) VALUES (lower(hex(randomblob(16))), '${safe}', '${role}', 'invited', 0, 0)`],
    { stdio: 'ignore', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } }
  );
}

/** Signs a learner in through the real screens and waits for the first card */
export async function signIn(page, email, { closeGuide = true } = {}) {
  await page.goto(`${BASE}/`);
  await page.waitForURL('**/sign-in');
  await page.fill('#email', email);
  await page.click('button[type=submit]');
  await page.waitForURL('**/sign-in/code');
  await wait(700);
  await page.locator('.hidden-input').fill(latestCode(email));
  await page.waitForSelector('article.card', { timeout: 15000 });
  if (closeGuide) {
    await page.waitForSelector('dialog.guide[open]', { timeout: 3000 }).catch(() => undefined);
    await page.click('dialog.guide[open] >> text=Got it').catch(() => undefined);
    await wait(300);
  }
}

/** Drags the study card by (dx, dy) in twelve steps and waits for the motion to settle */
export async function swipeCard(page, dx, dy, { settle = 750 } = {}) {
  const box = await page.locator('article.card').boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height * 0.3;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(x + (dx * i) / 12, y + (dy * i) / 12);
    await wait(12);
  }
  await page.mouse.up();
  await wait(settle);
}

/**
 * An administrator session in a desktop browser. API calls run inside the admin page, so the browser
 * keeps the __Host- session cookie exactly as the console does. Returns the page and a `call` helper.
 */
export async function adminSession(browser, email = process.env.OWNER ?? 'owner@example.com') {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await page.goto(`${BASE}/admin/`);
  const call = (method, path, body, headers = { 'Content-Type': 'application/json' }) =>
    page.evaluate(
      async ({ method, path, body, headers }) => {
        const res = await fetch(path, { method, headers: body ? headers : undefined, body: body ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined });
        return { status: res.status, headers: Object.fromEntries(res.headers), body: await res.text() };
      },
      { method, path, body, headers }
    );
  await call('POST', '/api/v1/auth/request', { email });
  await wait(600);
  const verified = await call('POST', '/api/v1/auth/verify', { email, code: latestCode(email) });
  return { context, page, call, signedIn: verified.status === 200 };
}
