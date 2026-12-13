/**
 * Test fixtures: every page gets the human-check stand-in and has answered the install and reminder prompts, console errors fail the test, `learner` is a
 * fresh learner signed in on a phone, and `admin` is the owner signed in to /admin on a desktop.
 */
import { test as base, expect, type ConsoleMessage, type Page } from '@playwright/test';
import { adminSession, fakeHumanCheck, quietPrompts, signIn, uniqueEmail, type Call } from '../support/fluent.ts';

/** Console noise that tests cause on purpose: refused requests they check for */
const EXPECTED =
  /Failed to load resource.*\b(400|401|403|404|409|429|503)\b|net::ERR_INTERNET_DISCONNECTED|net::ERR_FAILED/;

/**
 * The browser's check for a new /sw.js, 5 s after the app opens, fails while a test is offline. Chrome reports that as
 * net::ERR_INTERNET_DISCONNECTED (above), Safari as an internal error.
 */
const offlineUpdateCheck = (m: ConsoleMessage) =>
  m.text().includes('WebKit encountered an internal error') && m.location().url.endsWith('/sw.js');

interface Fixtures {
  /** Show the Add to Home Screen note and the reminder offer; off by default, as for a learner who answered them */
  prompts: boolean;
  consoleErrors: string[];
  learner: { page: Page; email: string };
  admin: { page: Page; call: Call };
}

export const test = base.extend<Fixtures>({
  prompts: [false, { option: true }],
  context: async ({ context, prompts }, use) => {
    await fakeHumanCheck(context);
    if (!prompts) await quietPrompts(context);
    await use(context);
  },
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('console', (m) => {
        if (m.type() !== 'error' || EXPECTED.test(m.text()) || offlineUpdateCheck(m)) return;
        // A resource that failed to load is named, so the error says which one.
        const resource = m.text().startsWith('Failed to load resource') && m.location().url;
        errors.push(resource ? `${m.text()} (${resource})` : m.text());
      });
      page.on('pageerror', (e) => errors.push(String(e)));
      await use(errors);
      expect(errors, 'console errors on the learner page').toEqual([]);
    },
    { auto: true }
  ],
  learner: async ({ page }, use, testInfo) => {
    const email = uniqueEmail(testInfo.title);
    await signIn(page, email);
    await use({ page, email });
  },
  admin: async ({ browser }, use) => {
    const session = await adminSession(browser);
    await use(session);
    await session.context.close();
  }
});

export { expect };
