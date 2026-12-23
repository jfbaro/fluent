/**
 * Test fixtures: every page gets the human-check stand-in and has answered the install and reminder prompts and seen the
 * gesture demonstration (every context the browser makes, see `browser` below), console errors fail the test, `learner` is a
 * fresh learner signed in on a phone, and `admin` is the owner signed in to /admin on a desktop. An English phone's
 * browser lists Portuguese after English, unless a test sets `languages`.
 */
import { localNetwork } from '../support/local-network.ts';
import { test as base, expect, type Browser, type ConsoleMessage, type Page } from '@playwright/test';
import {
  ENGLISH_AND_PORTUGUESE,
  adminSession,
  fakeHumanCheck,
  quietPrompts,
  seenGestureDemo,
  signIn,
  speaks,
  uniqueEmail,
  type Call
} from '../support/fluent.ts';
import { notePlayed, watchWavEnd } from '../support/recording-end.ts';

/** Console noise that tests cause on purpose: refused requests they check for */
const EXPECTED =
  /Failed to load resource.*\b(400|401|403|404|409|429|503)\b|net::ERR_INTERNET_DISCONNECTED|net::ERR_FAILED/;

/**
 * Requests the app sends on its own fail while a test is offline: the browser's check for a new /sw.js, 5 s after the
 * app opens, the usage upload, which tries again later, and the question whether the server answers when the browser says
 * offline (0594). Chrome reports that as net::ERR_INTERNET_DISCONNECTED (above), Safari as an internal error.
 */
const offlineBackground = (m: ConsoleMessage) =>
  m.text().includes('WebKit encountered an internal error') &&
  /\/(sw\.js|api\/v1\/(usage|auth\/options))$/.test(m.location().url);

/** Every console error of the page that no test expects, as it happens */
function pageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() !== 'error' || EXPECTED.test(m.text()) || offlineBackground(m)) return;
    // A resource that failed to load is named, so the error says which one.
    const resource = m.text().startsWith('Failed to load resource') && m.location().url;
    errors.push(resource ? `${m.text()} (${resource})` : m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
}

/** How each browser makes a context before the `browser` fixture answers the first-use screens in it */
const untouched = new WeakMap<Browser, Browser['newContext']>();

interface Fixtures {
  network: Awaited<ReturnType<typeof localNetwork>>;
  networkPage: Page;
  /** Show the Add to Home Screen note and the reminder offer; off by default, as for a learner who answered them */
  prompts: boolean;
  /**
   * The browser's languages (speaks in tests/support/fluent.ts). By default an English locale lists Portuguese after
   * it, as the tests were written for: English copy, and Portuguese for Translation assistance once it is on
   * (decision 0118); another locale is left as it is. ['en-US'] for a phone that speaks only English (decision 0093).
   */
  languages: readonly string[] | null;
  consoleErrors: string[];
  /** Accounts for WebKit's reads past the end of a recording so far (0258); every test does it once more as it ends */
  checkEnd: () => Promise<void>;
  learner: { page: Page; email: string };
  /** The phone of someone who has never seen Fluent: no prompt answered, no demonstration seen (decision 0490) */
  newcomer: Page;
  admin: { page: Page; call: Call };
}

export const test = base.extend<Fixtures>({
  // Contexts a test makes itself (a second phone, a desktop) have seen the gesture demonstration too, so its catcher
  // never takes their touches (decision 0290).
  browser: [
    async ({ browser }, use) => {
      const newContext = browser.newContext.bind(browser);
      untouched.set(browser, newContext);
      browser.newContext = async (options) => {
        const context = await newContext(options);
        await seenGestureDemo(context);
        return context;
      };
      await use(browser);
      browser.newContext = newContext;
    },
    { scope: 'worker' }
  ],
  prompts: [false, { option: true }],
  languages: [null, { option: true }],
  context: async ({ context, prompts, languages, locale }, use) => {
    await fakeHumanCheck(context);
    if (!prompts) await quietPrompts(context);
    await seenGestureDemo(context);
    const english = !locale || locale.startsWith('en');
    const list = languages ?? (english ? [locale ?? 'en-US', 'pt-BR'] : null);
    if (list) await speaks(context, list);
    await use(context);
  },
  consoleErrors: [
    async ({ page }, use) => {
      const errors = pageErrors(page);
      await use(errors);
      expect(errors, 'console errors on the learner page').toEqual([]);
    },
    { auto: true }
  ],
  // Any journey that plays a recording can meet that read, and more than Listen's own file plays them (0258, R491)
  checkEnd: [
    async ({ page, browserName, consoleErrors }, use) => {
      const check = watchWavEnd(page, browserName, await notePlayed(page));
      await use(() => check(consoleErrors));
      await check(consoleErrors);
    },
    { auto: true }
  ],
  network: async ({}, use) => {
    const network = await localNetwork();
    try {
      await use(network);
    } finally {
      network.close();
    }
  },
  networkPage: async ({ page, network }, use, info) => {
    await signIn(page, uniqueEmail(info.title), undefined, { origin: network.origin });
    await use(page);
  },
  learner: async ({ page, baseURL }, use, testInfo) => {
    const email = uniqueEmail(testInfo.title);
    await signIn(page, email, undefined, { origin: baseURL });
    await use({ page, email });
  },
  newcomer: async (
    { browser, baseURL, viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, locale, timezoneId },
    use
  ) => {
    const context = await untouched.get(browser)!({
      baseURL,
      viewport,
      userAgent,
      deviceScaleFactor,
      isMobile,
      hasTouch,
      locale,
      timezoneId
    });
    await fakeHumanCheck(context);
    await speaks(context, ENGLISH_AND_PORTUGUESE);
    const page = await context.newPage();
    const errors = pageErrors(page);
    await use(page);
    expect(errors, 'console errors on the newcomer’s phone').toEqual([]);
    await context.close();
  },
  admin: async ({ browser }, use) => {
    const session = await adminSession(browser);
    await use(session);
    await session.context.close();
  }
});

export { expect };
