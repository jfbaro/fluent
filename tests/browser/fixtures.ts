/**
 * Test fixtures: every page gets the human-check stand-in, console errors fail the test, `learner` is a
 * fresh learner signed in on a phone, and `admin` is the owner signed in to /admin on a desktop.
 */
import { test as base, expect, type Page } from '@playwright/test';
import { adminSession, fakeHumanCheck, signIn, uniqueEmail, type Call } from '../support/fluent.ts';

/** Console noise that tests cause on purpose: refused requests they check for */
const EXPECTED =
  /Failed to load resource.*\b(401|403|404|409|429|503)\b|net::ERR_INTERNET_DISCONNECTED|net::ERR_FAILED/;

interface Fixtures {
  consoleErrors: string[];
  learner: { page: Page; email: string };
  admin: { page: Page; call: Call };
}

export const test = base.extend<Fixtures>({
  context: async ({ context }, use) => {
    await fakeHumanCheck(context);
    await use(context);
  },
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('console', (m) => m.type() === 'error' && !EXPECTED.test(m.text()) && errors.push(m.text()));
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
