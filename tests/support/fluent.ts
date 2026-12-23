/**
 * Shared by the browser tests (tests/browser), the screen renders (tools/design/render-screens.mjs) and the
 * frame timing benchmark (tests/perf). Everything runs against a local Worker started by `npm run dev`;
 * sign-in codes are read from its log.
 *
 *   BASE            Worker address, default http://127.0.0.1:8787
 *   WRANGLER_LOG    file the dev server writes to, default build/dev-server.log
 *   CHROMIUM_PATH   a Chromium to use instead of Playwright's own (for machines that cannot download it)
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type LaunchOptions,
  type Locator,
  type Page,
  type Response
} from '@playwright/test';
import { d1Rows } from '../../tools/release/d1.mjs';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const BASE = process.env.BASE ?? 'http://127.0.0.1:8787';
export const LOG = process.env.WRANGLER_LOG ?? join(ROOT, 'build/dev-server.log');
export const OWNER = process.env.OWNER ?? 'owner@example.com';

/** The phone every test uses unless it says otherwise: iPhone-sized, touch, English */
export const PHONE = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  locale: 'en-US'
} as const;

export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Makes every page of `context` list `languages` as the browser's languages (navigator.languages), as Chrome does for
 * someone who added a second language: an English phone that also lists Portuguese, say. Playwright's locale sets
 * only one. Fluent's own language, the one Translate shows outside English, comes from this list (decision 0093).
 */
export async function speaks(context: BrowserContext, languages: readonly string[]): Promise<void> {
  await context.addInitScript((list) => {
    Object.defineProperty(Navigator.prototype, 'language', { configurable: true, get: () => list[0] });
    Object.defineProperty(Navigator.prototype, 'languages', {
      configurable: true,
      get: () => Object.freeze([...list])
    });
  }, languages);
}

/**
 * An English phone that also lists Portuguese: English copy, and Portuguese for Translation assistance once it is on
 * (decisions 0093 and 0118)
 */
export const ENGLISH_AND_PORTUGUESE = ['en-US', 'pt-BR'] as const;

/**
 * Waits until every finite animation and transition on the page has finished (endless ones, like the gesture
 * guide's drift, are left running). Slower machines finish a 400 ms motion later than 400 ms after it starts.
 * It first lets two frames pass, because some motion starts a frame after the tap: a sheet opens its dialog at
 * once but starts sliding in on the next frame, and looking before then found nothing to wait for (R100).
 */
export async function settled(page: Page, timeoutMs = 5000): Promise<void> {
  await page.evaluate(async (timeoutMs) => {
    for (let i = 0; i < 2; i++) await new Promise((r) => requestAnimationFrame(r));
    await Promise.race([
      Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
          .map((a) => a.finished.catch(() => undefined))
      ),
      new Promise((r) => setTimeout(r, timeoutMs))
    ]);
  }, timeoutMs);
}

/** Waits until a push or pop between screens has ended and only the new screen is left in the page */
export async function screenSettled(page: Page): Promise<void> {
  await expect(page.locator('.layer')).toHaveCount(1);
}

/** The sections in the tab bar, by the path of each one's first screen (decision 0084) */
export const TAB_PATHS = {
  Study: '/',
  Listen: '/listen',
  Library: '/library',
  Progress: '/progress',
  Settings: '/settings'
} as const;
export type TabName = keyof typeof TAB_PATHS;

/** The tab bar's tab named `name` */
export const tabLink = (page: Page, name: TabName) => page.locator('nav.tabs').getByRole('link', { name, exact: true });

/**
 * Holds the app's waits of DUR_SLOW_MS (a tab's first read, the player's code) from now on, so the test says when
 * such a wait runs out instead of racing it on a busy computer: a read held for two frames could outlast it.
 * `run()` lets the held waits end, as if the time had passed, and every later one runs normally.
 */
export async function holdSlowWaits(page: Page, ms: number) {
  return page.evaluateHandle((ms) => {
    const original = window.setTimeout;
    const held: (() => void)[] = [];
    const state = {
      held: () => held.length,
      run() {
        window.setTimeout = original;
        for (const end of held.splice(0)) end();
      }
    };
    window.setTimeout = ((handler: TimerHandler, delay?: number, ...args: unknown[]) => {
      if (delay !== ms || typeof handler !== 'function') return original(handler, delay, ...args);
      held.push(() => handler(...args));
      return 0;
    }) as typeof window.setTimeout;
    return state;
  }, ms);
}

/** Taps a tab in the bar at the bottom and waits for its first screen to settle */
export async function openTab(page: Page, name: TabName): Promise<void> {
  await tabLink(page, name).click();
  await page.waitForURL((url) => url.pathname === TAB_PATHS[name]);
  await screenSettled(page);
}

export function chromiumLaunchOptions(): LaunchOptions {
  return process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
}

let counter = 0;
/** A unique address, so every test starts with a fresh learner */
export function uniqueEmail(name: string): string {
  return `${name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 30)}-${Date.now().toString(36)}${(counter++).toString(36)}@example.com`;
}

// ---------- Human check (Cloudflare Turnstile, decision 0014) ----------

/** The token Cloudflare's test site keys produce; the local Worker accepts it with the test secret */
export const DUMMY_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';

/**
 * A stand-in for Turnstile's api.js with the same API, answering like Cloudflare's test site keys: the
 * dummy token, or an error when `fail` is set. Tests never depend on reaching challenges.cloudflare.com.
 */
function humanCheckScript(fail: boolean): string {
  return `(() => {
  const widgets = new Map();
  let n = 0;
  const answer = (o) => setTimeout(() => ${fail ? "o['error-callback'] && o['error-callback']('600010')" : `o.callback && o.callback('${DUMMY_TOKEN}')`}, 40);
  window.turnstile = {
    render(el, o) { const id = 'fake-' + ++n; widgets.set(id, o); window.__humanChecks = (window.__humanChecks || 0) + 1; answer(o); return id; },
    reset(id) { const o = widgets.get(id); if (o) answer(o); },
    remove(id) { widgets.delete(id); },
    getResponse() { return '${DUMMY_TOKEN}'; }
  };
})();`;
}

/**
 * For a check that cannot load: no Turnstile, and api.js fails the way a blocked script does, without the
 * network (Safari would fetch it past the routes once the service worker controls the page).
 */
const UNREACHABLE_SCRIPT = `(() => {
  delete window.turnstile;
  const src = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, 'src');
  Object.defineProperty(HTMLScriptElement.prototype, 'src', {
    configurable: true,
    get() { return src.get.call(this); },
    set(value) {
      if (String(value).startsWith('https://challenges.cloudflare.com/')) {
        setTimeout(() => this.dispatchEvent(new Event('error')), 40);
        return;
      }
      src.set.call(this, value);
    }
  });
})();`;

export async function fakeHumanCheck(
  context: BrowserContext,
  { fail = false, unreachable = false, route = true } = {}
): Promise<void> {
  // The stand-in is in place before the app's own code runs, so the app never fetches api.js. Routing alone is
  // not enough: once the service worker controls the page, Safari (WebKit) sends the page's requests past
  // Playwright's routes, and the real Turnstile loaded instead. Init scripts run in the order they were added,
  // so the latest call decides.
  await context.addInitScript({ content: unreachable ? UNREACHABLE_SCRIPT : humanCheckScript(fail) });
  await context.unroute('https://challenges.cloudflare.com/**').catch(() => undefined);
  // Any route turns Chromium's HTTP cache off, which a measurement of downloads must keep (tests/perf/network.mjs).
  if (!route) return;
  await context.route('https://challenges.cloudflare.com/**', (route) =>
    unreachable
      ? route.abort('internetdisconnected')
      : route.fulfill({ contentType: 'text/javascript', body: humanCheckScript(fail) })
  );
}

/**
 * Answers the Add to Home Screen note, the reminder offer and the invitation to share as a learner who has seen them,
 * and plays the gesture demonstration as already seen (decision 0290), so tests and renders show the screens as the
 * mockups do. Tests of those prompts opt out (tests/browser/home-screen.spec.ts, tests/browser/share.spec.ts and the
 * gesture demonstration in tests/browser/gestures.spec.ts).
 */
export async function quietPrompts(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    try {
      const prompts = JSON.parse(localStorage.getItem('fluent.prompts') ?? '{}') as Record<string, unknown>;
      const quiet: Record<string, unknown> = { installSnoozes: 3, shareInvited: true, gestureDemoShown: true };
      if (Object.keys(quiet).some((key) => prompts[key] === undefined))
        localStorage.setItem('fluent.prompts', JSON.stringify({ ...quiet, ...prompts }));
    } catch {
      /* pages without storage */
    }
  });
}

/**
 * Plays the gesture demonstration of the first card as already seen on every page of `context` (decision 0290), so a
 * test that studies a new learner's first card is never waiting behind it. It only fills in a phone that has no answer
 * yet: a test of the demonstration sets `gestureDemoShown` to false (`showGestureDemo`) and the app's own answer stays.
 * Every context in the browser tests gets it (tests/browser/fixtures.ts).
 */
export async function seenGestureDemo(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    try {
      const prompts = JSON.parse(localStorage.getItem('fluent.prompts') ?? '{}') as Record<string, unknown>;
      if (prompts.gestureDemoShown === undefined)
        localStorage.setItem('fluent.prompts', JSON.stringify({ ...prompts, gestureDemoShown: true }));
    } catch {
      /* pages without storage */
    }
  });
}

/** Opens Study as on a phone that never showed the gesture demonstration, so it plays on the card */
export async function showGestureDemo(page: Page): Promise<void> {
  await page.evaluate(() => {
    const prompts = JSON.parse(localStorage.getItem('fluent.prompts') ?? '{}') as Record<string, unknown>;
    localStorage.setItem('fluent.prompts', JSON.stringify({ ...prompts, gestureDemoShown: false }));
  });
  await page.goto('/');
}

// ---------- Sign-in codes from the dev server log ----------

/**
 * The dev server's output as plain text. Wrangler colours its lines when it thinks a terminal is reading (Playwright's
 * web server sets FORCE_COLOR), so the escape codes are removed before anything matches against the log.
 */
export function readLog(): string {
  return existsSync(LOG) ? readFileSync(LOG, 'utf8').replace(/\u001b\[[0-9;]*m/g, '') : '';
}

function codesFor(email: string) {
  return [...readLog().matchAll(/sign-in code for (\S+): (\d{6})(?: \(([^)\r\n]+)\))?/g)]
    .filter((entry) => entry[1] === email)
    .map((entry) => ({ code: entry[2]!, language: entry[3] }));
}

/** Waits until the log shows a code for `email` beyond the `seen` codes already there */
export async function nextCode(email: string, seen = 0, timeoutMs = 8000): Promise<string> {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const codes = codesFor(email);
    if (codes.length > seen) return codes.at(-1)!.code;
    if (Date.now() > until) throw new Error(`no sign-in code for ${email} in ${LOG}`);
    await wait(100);
  }
}

/** The language the last sign-in email to `email` was written in, as the dev server logs it */
export function codeLanguage(email: string): string | undefined {
  return codesFor(email).findLast((entry) => entry.language)?.language;
}

export function codeCount(email: string): number {
  return codesFor(email).length;
}

// ---------- Local database ----------

/**
 * Runs SQL against the local D1 database through Wrangler (about a second; use sparingly), beside the running Worker
 * that holds the same database. One call failed in a Full run (Safari, b6e7c4e) and its log kept no reason, so a
 * failure prints what Wrangler said and tries once more. Use statements that are safe to run twice.
 */
export function d1(sql: string): unknown[] {
  const run = () => d1Rows({ root: ROOT, config: 'worker/wrangler.jsonc', local: true }, sql);
  try {
    return run();
  } catch (error) {
    console.warn(String(error));
    return run();
  }
}

// ---------- API calls from inside a page ----------

export interface ApiResult {
  status: number;
  headers: Record<string, string>;
  body: string;
  json: () => any;
}

export type Call = (
  method: string,
  path: string,
  body?: unknown,
  headers?: Record<string, string>
) => Promise<ApiResult>;

/** An account as Admin › People lists it, found through the server's search: the list comes in pages (decision 0401) */
export async function adminAccount(
  call: Call,
  email: string
): Promise<{ id: string; email: string; role: string; status: string } | undefined> {
  const res = await call('GET', `/api/v1/admin/users?q=${encodeURIComponent(email)}`);
  expect(res.status, res.body).toBe(200);
  return (res.json().users as { id: string; email: string; role: string; status: string }[]).find(
    (u) => u.email === email
  );
}

/** Submissions of every status, newest first, so one just sent is on the first page (decision 0401) */
export async function latestSubmissions(call: Call): Promise<{ id: string; term: string; meaning: string }[]> {
  const res = await call('GET', '/api/v1/admin/submissions?status=all');
  expect(res.status, res.body).toBe(200);
  return res.json().submissions;
}

/** A row under Admin › Submissions › Waiting, which shows 50 at a time, the oldest first: Show more until it is there */
export async function waitingSubmissionRow(page: Page, term: string) {
  const row = page.locator('.rows li', { hasText: term });
  const more = page.getByRole('button', { name: 'Show more', exact: true });
  for (;;) {
    await expect(row.or(more).first()).toBeVisible();
    if (await row.count()) return row;
    const shown = await page.locator('.rows li').count();
    await more.click();
    await expect(page.locator('.rows li')).not.toHaveCount(shown);
  }
}

/** Same-origin API calls made by the page itself, so cookies and Origin are exactly what the apps send */
export function apiCaller(page: Page): Call {
  return async (method, path, body, headers = {}) => {
    const out = await page.evaluate(
      async ({ method, path, body, headers }) => {
        const res = await fetch(path, {
          method,
          headers: body === undefined ? headers : { 'Content-Type': 'application/json', ...headers },
          body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body)
        });
        return { status: res.status, headers: Object.fromEntries(res.headers), body: await res.text() };
      },
      { method, path, body, headers }
    );
    return { ...out, json: () => JSON.parse(out.body) };
  };
}

/** Signs `email` in through the API from `page` (which must be on the app's origin) */
export async function signInByApi(call: Call, email: string): Promise<ApiResult> {
  const seen = codeCount(email);
  const requested = await call('POST', '/api/v1/auth/request', { email, humanCheck: DUMMY_TOKEN });
  if (requested.status !== 200) return requested;
  return call('POST', '/api/v1/auth/verify', { email, code: await nextCode(email, seen) });
}

/**
 * Signs `email` in with Google through the API from `page`, using the local Worker's stand-in for Google's
 * account chooser (decision 0022). The admin takes only Google sessions.
 */
export async function googleSignInByApi(call: Call, email: string): Promise<ApiResult> {
  const handoff = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const started = await call('POST', '/api/v1/auth/google/start', { handoff, returnTo: 'admin' });
  if (started.status !== 200) return started;
  const state = new URL(started.json().url).searchParams.get('state')!;
  const query = new URLSearchParams({ state, email }).toString();
  await call('GET', `/api/v1/auth/google/callback?${query}`);
  return call('POST', '/api/v1/auth/google/collect', { handoff });
}

/** An administrator in a desktop browser, signed in with Google, on /admin/ */
export async function adminSession(
  browser: Browser,
  email = OWNER
): Promise<{ context: BrowserContext; page: Page; call: Call }> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US' });
  await fakeHumanCheck(context);
  const page = await context.newPage();
  await page.goto(`${BASE}/admin/`);
  const call = apiCaller(page);
  const res = await googleSignInByApi(call, email);
  if (res.status !== 200) throw new Error(`admin sign-in failed: ${res.status} ${res.body}`);
  return { context, page, call };
}

// ---------- Learner screens ----------

/**
 * Waits for the code screen after Continue. Stops as soon as the sign-in screen shows an error, and otherwise
 * after 20 s, saying what the screen showed, so a sign-in that goes wrong fails fast with the reason.
 */
async function codeScreenOrError(page: Page, email: string, answers: string[]): Promise<void> {
  const until = Date.now() + 20_000;
  for (;;) {
    if (new URL(page.url()).pathname === '/sign-in/code') return;
    const error = await page
      .locator('#email-error')
      .first()
      .textContent({ timeout: 200 })
      .catch(() => null);
    if (error || Date.now() > until) {
      const state = await page
        .evaluate(() => ({
          emailFields: [...document.querySelectorAll<HTMLInputElement>('#email')].map((i) => i.value),
          busy: [...document.querySelectorAll<HTMLButtonElement>('button[type=submit]')].map((b) => b.disabled),
          humanChecks: (window as unknown as { __humanChecks?: number }).__humanChecks ?? 0,
          turnstile: 'turnstile' in window
        }))
        .catch((e: unknown) => String(e));
      throw new Error(
        `sign-in for ${email} did not reach the code screen: ${error ? `the screen says "${error.trim()}"` : 'no error after 20 s'}; ` +
          `at ${page.url()}; screen ${JSON.stringify(state)}; answers [${answers.join(', ')}]`
      );
    }
    await wait(100);
  }
}

/**
 * Signs a learner in through the real screens and waits for the first card. The code comes from the local Worker's
 * log, or from `sentCode` on a Worker that keeps it elsewhere (staging's check, tools/release/check-site.mjs).
 * `httpCache` keeps the browser's HTTP cache on, as on a phone, by leaving the human check without a route.
 */
export async function signIn(
  page: Page,
  email: string,
  sentCode = loggedCode(email),
  { httpCache = false, origin = BASE } = {}
): Promise<void> {
  await fakeHumanCheck(page.context(), { route: !httpCache });
  await page.goto(`${origin}/`);
  await toSignIn(page);
  await toCodeSignIn(page);
  await page.fill('#email', email);
  const answers: string[] = [];
  const noteAnswer = (res: Response) => {
    if (res.url().includes('/api/v1/auth/')) answers.push(`${res.request().method()} ${res.url()} ${res.status()}`);
  };
  page.on('response', noteAnswer);
  try {
    await page.click('button[type=submit]');
    await codeScreenOrError(page, email, answers);
  } finally {
    page.off('response', noteAnswer);
  }
  await page.locator('.hidden-input').fill(await sentCode());
  await toFirstCard(page);
}

/**
 * From the first screen of someone new on this phone (decision 0079) to Sign in: Get started, or Continue in Safari
 * where the welcome offers Add to Home Screen first (decision 0539: no second warning). A profile that signed out
 * opens on Sign in itself.
 */
export async function toSignIn(page: Page): Promise<void> {
  await page.waitForURL(/\/(welcome|sign-in)$/);
  if (new URL(page.url()).pathname !== '/welcome') return;
  await page.getByRole('button', { name: /^(Get started|Continue in .+)$/ }).click();
  await page.waitForURL('**/sign-in');
}

/**
 * After signing in, waits for the first card: it opens at once, with nothing asked first (decision 0538). The card is
 * where a finger finds it once the screen that signing in replaced has gone and the work the app does in the
 * background after the first card (it rebuilds the learner's profile once the phone is idle) has landed. That work used
 * to finish behind the Study plan screen. Without the wait, a test that holds or counts the phone's reads, or swipes
 * at once, races it in Safari, where the app starts it 200 ms after the card.
 */
export async function toFirstCard(page: Page): Promise<void> {
  await page.waitForSelector('article.card', { timeout: 20_000 });
  await screenSettled(page);
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const name = (await indexedDB.databases()).find((d) => d.name?.startsWith('fluent-user-'))?.name;
          if (!name) return false;
          const db = await new Promise<IDBDatabase>((resolve, reject) => {
            const request = indexedDB.open(name);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          });
          try {
            return await new Promise<boolean>((resolve, reject) => {
              const get = db.transaction('meta').objectStore('meta').get('profile');
              get.onsuccess = () => resolve(get.result !== undefined);
              get.onerror = () => reject(get.error);
            });
          } finally {
            db.close();
          }
        }),
      { message: 'the app rebuilds the learner’s profile in the background after the first card', timeout: 20_000 }
    )
    .toBe(true);
}

/**
 * From Sign in to the code way in (decision 0076): Google comes first, and a code is the text button under it, named
 * after where the code comes from (by email, or from the person who invited you where an admin relays codes).
 */
export async function toCodeSignIn(page: Page): Promise<void> {
  await page.locator('button.to-email').click();
  await page.waitForURL('**/sign-in/email');
  await page.locator('#email').waitFor();
  // The screen change finishes, so Sign in no longer shows beside it
  await page.waitForFunction(() => document.querySelectorAll('.stack > .layer').length === 1);
}

/**
 * What Chrome on an iPhone does to a field it fills (`autofill_controller.js` in Chromium, read on 22 December 2026):
 * it adds this rule to the page once and sets the attribute `chrome-autofilled` on the field, until the person types.
 * Chrome on iPhone runs on WebKit, so Safari's own `:-webkit-autofill` never matches there.
 */
const CHROME_ON_IPHONE_AUTOFILL =
  '[chrome-autofilled] { background-color:#E8F0FE !important; background-image:none !important; color:#000000 !important; }';

/**
 * The pixels of two pictures of the same size that differ by more than a hair (anti-aliased edges differ a little), and
 * where they are with what colour they were and are, so a failure says what moved
 */
async function changedPixels(page: Page, before: Buffer, after: Buffer): Promise<{ count: number; where: string }> {
  if (before.equals(after)) return { count: 0, where: '' };
  return page.evaluate(
    async ([one, two]) => {
      const read = async (base64: string) => {
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const context = canvas.getContext('2d')!;
        context.drawImage(bitmap, 0, 0);
        return { data: context.getImageData(0, 0, bitmap.width, bitmap.height).data, width: bitmap.width };
      };
      const [a, b] = [await read(one!), await read(two!)];
      const box = [Infinity, Infinity, 0, 0];
      const was = [0, 0, 0];
      const is = [0, 0, 0];
      let count = 0;
      for (let i = 0; i < a.data.length; i += 4) {
        if (Math.max(...[0, 1, 2].map((c) => Math.abs(a.data[i + c]! - b.data[i + c]!))) <= 8) continue;
        count++;
        const x = (i / 4) % a.width;
        const y = Math.floor(i / 4 / a.width);
        box[0] = Math.min(box[0]!, x);
        box[1] = Math.min(box[1]!, y);
        box[2] = Math.max(box[2]!, x);
        box[3] = Math.max(box[3]!, y);
        for (const c of [0, 1, 2]) {
          was[c]! += a.data[i + c]!;
          is[c]! += b.data[i + c]!;
        }
      }
      const mean = (sum: number[]) => sum.map((v) => Math.round(v / Math.max(count, 1))).join(',');
      return {
        count,
        where: `x ${box[0]}-${box[2]}, y ${box[1]}-${box[3]}, from rgb(${mean(was)}) to rgb(${mean(is)})`
      };
    },
    [before.toString('base64'), after.toString('base64')]
  );
}

/**
 * How many pixels of `surface` (the field, or what draws it) change once the browser has filled `field`, in the colours
 * of the look in force: 0 when the field looks as it did. Two ways, both in Chrome, the second only there:
 * - as Chrome on an iPhone does it, a page rule and an attribute (any browser, and the one seen on a phone);
 * - as a browser's own tint, by forcing `:autofill` on the field through DevTools (Chrome's pale blue, in Night too).
 * The field holds a value and has no focus, so there is no caret and no ring.
 */
export async function pixelsChangedWhenAutofilled(
  field: Locator,
  surface: Locator = field
): Promise<{ chromeOnIphone: number; nativeTint: number | null }> {
  const page = field.page();
  await field.blur();
  const options = { animations: 'allow', caret: 'hide' } as const;
  const before = await surface.screenshot(options);
  const attributes = async () => {
    await field.evaluate((el, rule) => {
      if (!document.getElementById('chrome-autofill-rule')) {
        const style = document.createElement('style');
        style.id = 'chrome-autofill-rule';
        style.textContent = rule;
        document.head.append(style);
      }
      el.setAttribute('chrome-autofilled', '');
    }, CHROME_ON_IPHONE_AUTOFILL);
    const after = await surface.screenshot(options);
    await field.evaluate((el) => el.removeAttribute('chrome-autofilled'));
    return after;
  };
  const afterAttribute = await attributes();
  const attribute = await changedPixels(page, before, afterAttribute);
  const chromeOnIphone = attribute.count;

  let nativeTint: number | null = null;
  let afterNative: Buffer | null = null;
  if (page.context().browser()?.browserType().name() === 'chromium') {
    const cdp = await page.context().newCDPSession(page);
    try {
      await field.evaluate((el) => el.setAttribute('data-autofill-probe', ''));
      await cdp.send('DOM.enable');
      await cdp.send('CSS.enable');
      const { root } = await cdp.send('DOM.getDocument');
      const { nodeId } = await cdp.send('DOM.querySelector', {
        nodeId: root.nodeId,
        selector: '[data-autofill-probe]'
      });
      await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['autofill'] });
      afterNative = await surface.screenshot(options);
      await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] });
      const native = await changedPixels(page, before, afterNative);
      nativeTint = native.count;
      if (native.count) console.log(`autofill, own tint: ${native.count} pixels, ${native.where}`);
    } finally {
      await field.evaluate((el) => el.removeAttribute('data-autofill-probe'));
      await cdp.detach();
    }
  }
  if (chromeOnIphone || nativeTint) {
    if (chromeOnIphone)
      console.log(`autofill, as Chrome on an iPhone paints it: ${chromeOnIphone} pixels, ${attribute.where}`);
    // A failure shows the pictures in the report
    const info = test.info();
    const pictures: [string, Buffer][] = [
      ['before', before],
      ['after-chrome-on-iphone', afterAttribute]
    ];
    if (afterNative) pictures.push(['after-native-tint', afterNative]);
    for (const [name, body] of pictures) {
      const path = info.outputPath(`${name}-${info.attachments.length}.png`);
      writeFileSync(path, body);
      await info.attach(name, { path, contentType: 'image/png' });
    }
  }
  return { chromeOnIphone, nativeTint };
}

/** The next code the local Worker logs for `email`, counted from now: take it before the code is asked for */
function loggedCode(email: string): () => Promise<string> {
  const seen = codeCount(email);
  return () => nextCode(email, seen);
}

/** Signs out from Settings › Account inside the app, with no page load, and waits for Sign in */
export async function signOutInApp(page: Page): Promise<void> {
  await openTab(page, 'Settings');
  await page.locator('.account').click();
  await page.waitForURL('**/settings/account');
  await wait(450);
  await page.locator('button.signout').click();
  await page.locator('dialog[open] .btn-primary').click();
  await page.waitForURL('**/sign-in');
  await wait(500); // the screen change finishes
}

/**
 * Sends the app to the background and brings it back as if `awayMs` had passed, as switching to another app and back
 * does on a phone. The page's clock stays that much ahead afterwards.
 */
export async function comeBackAfter(page: Page, awayMs: number): Promise<void> {
  await page.evaluate((ms) => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    const real = Date.now;
    Date.now = () => real() + ms;
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, awayMs);
}

/**
 * An installed iPhone 15's whole screen. Safari's test screen (393 x 659, without Safari's bars) is short enough that a
 * long back scrolls, and then a swipe up or down scrolls the text instead of rating or hiding (decision 0059): tests
 * that swipe up or down on the back open on this screen, so they do not pass or fail with the card that comes up (R90).
 */
export const WHOLE_IPHONE_15 = { width: 393, height: 852 };

/** A test phone with no new cards left. Keep today's plan when hiding cards, as Study does. */
export async function coverCatalog(page: Page, state: 'hidden' | 'due tomorrow'): Promise<void> {
  await page.evaluate(async (hidden) => {
    const url = document.querySelector<HTMLMetaElement>('meta[name="fluent-release-manifest"]')!.content;
    const manifest = await (await fetch(url)).json();
    const catalog = await (await fetch(manifest.content.catalog)).json();
    const name = (await indexedDB.databases()).find((d) => d.name?.startsWith('fluent-user-'))!.name!;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(name);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction(['meta', 'cards'], 'readwrite');
    if (!hidden) tx.objectStore('meta').delete('plan');
    const cards = tx.objectStore('cards');
    const dueAt = new Date();
    dueAt.setDate(dueAt.getDate() + 1);
    const lastReviewAt = new Date();
    lastReviewAt.setDate(lastReviewAt.getDate() - 2);
    const memory = { state: 2, dueAt, lastReviewAt, stability: 3, difficulty: 5, reps: 1, lapses: 0 };
    const now = Date.now();
    for (const { i } of catalog.cards)
      cards.put(
        hidden
          ? { id: i, hidden: true, hiddenAt: now, memory: null, updatedAt: now }
          : { id: i, hidden: false, memory, updatedAt: lastReviewAt.getTime() }
      );
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
    db.close();
  }, state === 'hidden');
}

/** Give this test phone a fixed set of catalog cards on its next opening. Use after the first plan is ready. */
export async function planOnly(page: Page, id: string, ...rest: string[]): Promise<void> {
  await page.evaluate(
    async (ids) => {
      const name = (await indexedDB.databases()).find((d) => d.name?.startsWith('fluent-user-'))!.name!;
      const db = await new Promise<IDBDatabase>((resolve) => {
        const r = indexedDB.open(name);
        r.onsuccess = () => resolve(r.result);
      });
      const tx = db.transaction('meta', 'readwrite');
      const store = tx.objectStore('meta');
      const get = store.get('plan');
      get.onsuccess = () => store.put({ ...get.result, ids }, 'plan');
      await new Promise((resolve) => (tx.oncomplete = resolve));
      db.close();
    },
    [id, ...rest]
  );
}

/** Waits until the study card is at rest: no turn, arrival or return still moving it, so it takes a finger again */
export async function cardAtRest(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const card = document.querySelector('article.card');
    return !!card && !document.querySelector('.card-copy') && card.getAnimations().length === 0;
  });
}

/**
 * Taps the study card to turn it to its back, as a learner checks the meaning, and waits until it has finished
 * turning: until then a still copy of the front, buttons and all, lies over it and a tap on a button is ignored.
 */
export async function showMeaning(page: Page): Promise<void> {
  await cardAtRest(page);
  await page.locator('article.card .hero').click();
  await expect(page.locator('article.card .meaning')).toBeVisible();
  await cardAtRest(page);
}

/** Drags the study card by (dx, dy) in twelve steps and waits for the motion to settle */
export async function swipeCard(
  page: Page,
  dx: number,
  dy: number,
  { settle = 750, steps = 12, held = false } = {}
): Promise<void> {
  // A finger lands where the card is seen: wait until it has finished turning or arriving.
  await cardAtRest(page);
  const box = (await page.locator('article.card').boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height * 0.3;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(x + (dx * i) / steps, y + (dy * i) / steps);
    await wait(12);
  }
  if (held) await page.waitForFunction(() => document.querySelector('.under-card')!.getAnimations().length === 0);
  await page.mouse.up();
  await wait(settle);
}

/** Sets new cards per day to `cards`, as a learner does in Settings, and opens Study on the first card of that plan */
export async function startRound(page: Page, cards = 5): Promise<void> {
  await page.goto(`${BASE}/settings/new-cards`);
  const option = page.getByRole('radio', { name: String(cards), exact: true });
  await option.click();
  await expect(option).toHaveAttribute('aria-checked', 'true');
  await settingsSaved(page, { newPerDay: cards });
  await planSaved(page, cards);
  await page.goto(`${BASE}/`);
}

/**
 * Finishes today's plan: sets new cards per day to `cards`, then shows each card's meaning and rates it Knew it (key 2)
 * until "All done for today" shows. Knew it finishes a new card for today (decision 0057), so each card is rated
 * once. The rating key is in this one place, so a change to the ratings changes only this helper.
 */
export async function finishSession(page: Page, cards = 5): Promise<void> {
  await startRound(page, cards);
  const allDone = page.getByText('All done for today');
  for (let ratings = 0; ratings < cards; ratings++) {
    await expect(page.locator('article.card[data-face="question"] .hero').or(allDone).first()).toBeVisible();
    if (await allDone.isVisible()) return;
    await showMeaning(page);
    await wait(600);
    await page.keyboard.press('2');
    await wait(500);
  }
  await expect(allDone).toBeVisible();
}

/** A catalog card's difficulty band (1 basic to 4 very difficult) and topic (none for general), decision 0082 */
export interface Graded {
  d: 1 | 2 | 3 | 4;
  k?: 1 | 2;
}

/**
 * Grades the catalog on its way to the page, as catalog v10 does (decision 0082): each card gets a band and, for two
 * cards in three, a specialized topic, by its place in the file. Fills `graded` with each card's band and topic as the
 * catalog arrives. Safari lets no test change an answer the service worker gives, so a test that uses this blocks
 * service workers.
 */
export async function gradeCatalog(context: BrowserContext, graded: Map<string, Graded>): Promise<void> {
  await context.route('**/content/catalog.*.json', async (route) => {
    const response = await route.fetch();
    const catalog = (await response.json()) as { cards: ({ i: string } & Partial<Graded>)[] };
    catalog.cards.forEach((card, n) => {
      const grade: Graded = { d: (1 + (n % 4)) as Graded['d'], ...(n % 3 ? { k: (n % 3) as 1 | 2 } : {}) };
      Object.assign(card, grade);
      if (!grade.k) delete card.k;
      graded.set(card.i, grade);
    });
    await route.fulfill({ response, json: catalog });
  });
}

/** Today's plan on the phone: the card IDs in order (the account's meta record `plan`) */
export async function todaysPlan(page: Page): Promise<string[]> {
  const meta = await accountRecords<{ day?: string; ids?: string[] }>(page, 'meta');
  return meta.find((m) => Array.isArray(m?.ids) && typeof m.day === 'string')?.ids ?? [];
}

/**
 * Adds a personal expression in Library › Add expression, with a meaning and a private note when given, and waits for
 * its page. A personal expression with a meaning comes before catalog cards in the plan.
 */
export async function addExpression(
  page: Page,
  term: string,
  meaning = '',
  { keepPrivate = true, note = '' } = {}
): Promise<void> {
  await page.goto(new URL('/library/new', page.url()).href);
  await page.fill('#term', term);
  if (meaning) {
    await page.getByText('Add a meaning').click();
    await page.locator('textarea').first().fill(meaning);
  }
  if (note) {
    await page.locator('button.add-row', { hasText: 'Private note' }).click();
    await page.locator('textarea').last().fill(note);
  }
  // Keep private starts off (decision 0117): a private expression switches it on
  if (keepPrivate) await page.getByRole('switch', { name: 'Keep private' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await page.waitForURL(/\/library\/u-/);
}

export const heroText = async (page: Page) => (await page.locator('article.card .hero').textContent())?.trim() ?? '';

/** Hide names the expression even when the card is turned over. The screen renders use the same check. */
export async function askToHide(page: Page, term: string) {
  await page.getByRole('button', { name: 'Hide card', exact: true }).click();
  const sheet = page.locator('dialog[open]');
  await expect(sheet.getByRole('heading', { name: `Hide “${term}”?`, exact: true })).toBeVisible();
  return sheet;
}

/** Whether a scrolling area fades out its last visible line, as it does when text runs past its end (decision 0058) */
export const fadesAtEnd = (page: Page, selector = '.surface > .scroll') =>
  page.locator(selector).evaluate((el) => {
    const style = getComputedStyle(el);
    return (style.maskImage || style.webkitMaskImage || 'none') !== 'none';
  });

/** Whether the buttons under a scrolling area show their top edge, as they do when text runs under them (0058) */
export const footShowsEdge = (page: Page) =>
  page.locator('.surface > .foot').evaluate((el) => getComputedStyle(el).boxShadow !== 'none');

/** Messages the learner service worker and returns its answer */
export async function workerStatus(
  page: Page
): Promise<{ activeGeneration: number; offlineReady: boolean; updateReady: boolean }> {
  return page.evaluate(
    () =>
      new Promise((resolve) => {
        const ch = new MessageChannel();
        ch.port1.onmessage = (e) => resolve(e.data.status);
        navigator.serviceWorker.controller!.postMessage({ type: 'status', protocol: 1 }, [ch.port2]);
      })
  );
}

/**
 * Keeps Smart download and the app's own asks from fetching the test recordings, so Download library still has
 * them to fetch. The fixture has three; Smart download's 200-card forecast holds all three for some accounts, and
 * then the screen shows the finished library with no button and no mobile data switch (R314, R315).
 * Call it before signing in.
 */
export async function keepLibraryForDownload(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const post = ServiceWorker.prototype.postMessage;
    ServiceWorker.prototype.postMessage = function (message, transfer) {
      if (message.type !== 'smart' && message.type !== 'want') return Reflect.apply(post, this, [message, transfer]);
    };
  });
}

/** Waits until the service worker controls the page and has committed an offline-ready release */
export async function offlineReady(page: Page, timeoutMs = 30_000): Promise<void> {
  await page.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: timeoutMs });
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const s = await workerStatus(page);
    if (s.activeGeneration >= 1 && s.offlineReady) return;
    await wait(300);
  }
  throw new Error('the service worker did not become offline ready');
}

/**
 * Waits until the welcome has what it asks for as it draws: its icon, its recording (decision 0092) and the sign-in
 * options. A test that goes offline before the first setup does it after these, so it checks the sheet and not a file
 * still on its way, which Safari reports as an error of the page (R381).
 */
export async function welcomeLoaded(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const arrived = (part: string) => performance.getEntriesByType('resource').some((r) => r.name.includes(part));
    return (
      arrived('/assets/welcome-') &&
      arrived('/api/v1/auth/options') &&
      Array.from(document.images).every((img) => img.complete)
    );
  });
}

/** Reads records of an IndexedDB store in the page */
export async function idbAll<T = any>(page: Page, dbName: string, store: string): Promise<T[]> {
  return page.evaluate(
    ({ dbName, store }) =>
      new Promise<any[]>((resolve, reject) => {
        const r = indexedDB.open(dbName);
        r.onerror = () => reject(r.error);
        r.onsuccess = () => {
          if (!r.result.objectStoreNames.contains(store)) return resolve([]);
          const all = r.result.transaction(store).objectStore(store).getAll();
          all.onsuccess = () => {
            resolve(all.result);
            r.result.close();
          };
        };
      }),
    { dbName, store }
  );
}

/** A day of usage statistics as the phone stores it (apps/learner/src/lib/usage/usage-store.ts) */
export interface StoredUsageDay {
  day: string;
  revision: number;
  sentRevision: number;
  localOnly?: boolean;
  data: {
    counters: Record<string, number>;
    timings: Record<string, number[]>;
    context: Record<string, unknown>;
    faults?: { kind: string; name: string; where: string; generation: number; count: number }[];
  };
}

/** Every day of usage statistics stored on the phone */
export const localUsageDays = (page: Page) => idbAll<StoredUsageDay>(page, 'fluent-usage', 'days');

/** One usage counter summed over every day stored on the phone */
export async function localCount(page: Page, name: string): Promise<number> {
  return (await localUsageDays(page)).reduce((n, d) => n + (d.data.counters[name] ?? 0), 0);
}

/** Every record of one store in the signed-in learner's database on the phone */
export async function accountRecords<T = any>(page: Page, store: string): Promise<T[]> {
  const name = await page.evaluate(
    async () => (await indexedDB.databases()).map((d) => d.name ?? '').find((n) => n.startsWith('fluent-user-')) ?? ''
  );
  return name ? idbAll<T>(page, name, store) : [];
}

/** The learner's settings as written to the account database on the phone (empty until the first change) */
async function storedSettings(page: Page): Promise<Record<string, unknown>> {
  return page.evaluate(async () => {
    const names = (await indexedDB.databases()).map((d) => d.name ?? '').filter((n) => n.startsWith('fluent-user-'));
    const found: Record<string, unknown> = {};
    for (const name of names) {
      const saved = await new Promise<Record<string, unknown> | undefined>((resolve, reject) => {
        const r = indexedDB.open(name);
        r.onerror = () => reject(r.error);
        r.onsuccess = () => {
          const db = r.result;
          if (!db.objectStoreNames.contains('meta')) {
            db.close();
            return resolve(undefined);
          }
          const get = db.transaction('meta').objectStore('meta').get('settings');
          get.onsuccess = () => {
            db.close();
            resolve(get.result);
          };
          get.onerror = () => {
            db.close();
            reject(get.error);
          };
        };
      });
      Object.assign(found, saved ?? {});
    }
    return found;
  });
}

/**
 * Waits until a settings change is written to the phone. A tap applies at once, but the write finishes a moment
 * later; a reload or `page.goto` in that moment unloads the page and the browser drops the write.
 */
export async function settingsSaved(page: Page, expected: Record<string, unknown>): Promise<void> {
  await expect.poll(() => storedSettings(page)).toMatchObject(expected);
}

/** Turns on Translation assistance in Settings › Explanations, an English interface's Translate (decision 0118) */
export async function turnOnTranslationAssistance(page: Page, language: 'pt-BR' | 'es' = 'pt-BR'): Promise<void> {
  await page.goto('/settings/explanations');
  const assistance = page.getByRole('switch', { name: 'Translation assistance' });
  if ((await assistance.getAttribute('aria-checked')) !== 'true') await assistance.click();
  await page
    .getByRole('radiogroup', { name: 'Translate to' })
    .getByRole('radio', { name: language === 'es' ? 'Español' : 'Português' })
    .click();
  await settingsSaved(page, { translateTo: language, translateToChosen: true });
}

/**
 * The meaning and example the back of the study card shows now, as "language: text", in reading order. Translate in
 * place (decision 0118) keeps both versions on the card and hides one, so this reads only the lines in sight.
 */
export async function shownLines(page: Page): Promise<string[]> {
  return page
    .locator('article.card .lines p')
    .evaluateAll((lines) =>
      lines
        .filter((p) => getComputedStyle(p).visibility === 'visible')
        .map((p) => `${p.closest('[lang]')?.getAttribute('lang')}: ${p.textContent?.trim()}`)
    );
}

/** What shownLines reads when the meaning and the example are both in `lang` */
export function linesIn(lang: string): unknown[] {
  return [0, 1].map(() => expect.stringMatching(new RegExp(`^${lang}: \\S`)));
}

/**
 * Waits until today's plan, made again for a new-card limit, is written to the phone: at most `limit` of its cards
 * were never studied. The limit is written first and the plan a moment later, so a `page.goto` right after
 * settingsSaved could drop the plan, and the study screen then opened on the plan made for the old limit (R86).
 */
export async function planSaved(page: Page, limit: number): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const open = (name: string) =>
          new Promise<IDBDatabase>((resolve, reject) => {
            const r = indexedDB.open(name);
            r.onsuccess = () => resolve(r.result);
            r.onerror = () => reject(r.error);
          });
        const read = <T>(db: IDBDatabase, store: string, query: IDBValidKey | null) =>
          new Promise<T>((resolve, reject) => {
            const os = db.transaction(store).objectStore(store);
            const r = query === null ? os.getAll() : os.get(query);
            r.onsuccess = () => resolve(r.result as T);
            r.onerror = () => reject(r.error);
          });
        const shell = await open('fluent-shell');
        const account = await read<{ id: string } | undefined>(shell, 'kv', 'account');
        shell.close();
        if (!account) return Infinity;
        const db = await open(`fluent-user-${account.id}`);
        const plan = await read<{ ids: string[] } | undefined>(db, 'meta', 'plan');
        const cards = await read<{ id: string; memory?: unknown }[]>(db, 'cards', null);
        db.close();
        const studied = new Set(cards.filter((c) => c.memory).map((c) => c.id));
        return plan ? plan.ids.filter((id) => !studied.has(id)).length : Infinity;
      })
    )
    .toBeLessThanOrEqual(limit);
}

/** Every interface language: French and Portuguese run longest in titles and rows, Spanish in some buttons */
export const LANGUAGES = [
  ['English', 'en'],
  ['Português', 'pt-BR'],
  ['Español', 'es'],
  ['Français', 'fr']
] as const;

/** Switches the interface language the way a learner does (Português, pt-BR), and waits until it is saved */
export async function useInterface(page: Page, name: string, code: string): Promise<void> {
  await page.goto('/settings/interface');
  await page.getByRole('radio', { name, exact: true }).click();
  await settingsSaved(page, { interface: code });
}

/**
 * Moves the page's clock to 15:00 local time today and lets it run on from there, then reloads. For tests whose
 * outcome depends on the time of day: the browsers run in São Paulo time, and near local midnight a 10-minute
 * learning step or a review "earlier today" falls on another day (R24).
 */
export async function runFromAfternoon(page: Page): Promise<void> {
  const afternoon = await page.evaluate(() => new Date().setHours(15, 0, 0, 0));
  await page.clock.install({ time: afternoon });
  await page.clock.resume();
  await page.reload();
  // The app has started again once its screens are on: leaving sooner cuts its content requests short, which Safari
  // reports as "boot failed TypeError: Load failed"
  await page.locator('.stack').waitFor();
}
