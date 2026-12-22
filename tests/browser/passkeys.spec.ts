/**
 * Passkeys in the learner app (decision 0534): making one, signing in with it twice, removing it, and every way it can
 * go wrong without taking away the ways in that were there. The Worker's side is in tools/quality/passkeys.test.mjs.
 */
import type { Page } from '@playwright/test';
import {
  codeCount,
  heroText,
  nextCode,
  openTab,
  screenSettled,
  signIn,
  toCodeSignIn,
  toFirstCard,
  uniqueEmail
} from '../support/fluent.ts';
import { NAMED, passkeyPhone } from '../support/passkey.ts';
import { expect, test } from './fixtures.ts';

test.use({ baseURL: NAMED });

const create = (page: Page) => page.getByRole('button', { name: 'Create a passkey', exact: true });
const withPasskey = (page: Page) => page.getByRole('button', { name: 'Sign in with a passkey', exact: true });
const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text });

/** Settings, Account & data, Passkeys: the way a learner gets there */
async function openPasskeys(page: Page): Promise<void> {
  await openTab(page, 'Settings');
  await page.locator('.email-row, [data-destination="/settings/account"]').first().click();
  await page.waitForURL('**/settings/account');
  await page.getByRole('button', { name: 'Passkeys', exact: true }).click();
  await page.waitForURL('**/settings/passkeys');
  await screenSettled(page);
  await expect(create(page)).toBeVisible();
}

async function makeKey(page: Page): Promise<void> {
  await openPasskeys(page);
  await create(page).click();
  await expect(toast(page, 'Passkey created')).toBeVisible();
}

async function signOut(page: Page): Promise<void> {
  await page.goto('/settings/account');
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.waitForURL('**/sign-in');
  await screenSettled(page);
}

async function codeSignIn(page: Page, email: string): Promise<void> {
  await toCodeSignIn(page);
  const seen = codeCount(email);
  await page.fill('#email', email);
  await page.click('button[type=submit]');
  await page.locator('.hidden-input').waitFor({ state: 'attached' });
  await page.locator('.hidden-input').fill(await nextCode(email, seen));
}

/** Answers the list of passkeys as for someone who signed in days ago; what changes a key still asks the Worker */
async function signedInDaysAgo(page: Page): Promise<() => Promise<void>> {
  const url = '**/api/v1/passkeys';
  await page.route(url, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), confirmed: false } });
  });
  return () => page.unroute(url);
}

test('a passkey opens Fluent twice with no address, and stops once it is removed @smoke @C-SIGNIN-15', async ({
  page,
  browserName
}) => {
  const phone = await passkeyPhone(page, browserName);
  const email = uniqueEmail('passkey');
  await signIn(page, email, undefined, { origin: NAMED });
  await makeKey(page);
  expect(await phone.keys()).toBe(1);
  const sessions = new Set<string>();
  for (let visit = 0; visit < 2; visit++) {
    await signOut(page);
    await withPasskey(page).click();
    await toFirstCard(page);
    sessions.add((await page.context().cookies()).find((c) => c.name.endsWith('fluent_session'))!.value);
  }
  expect(sessions.size).toBe(2);

  await openPasskeys(page);
  await expect(page.locator('.rows li')).toContainText(/Last used on/);
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  const question = page.getByRole('dialog', { name: 'Remove this passkey?' });
  await question.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.locator('.rows li')).toHaveCount(1);
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await question.getByRole('button', { name: 'Remove passkey', exact: true }).click();
  await expect(toast(page, 'Passkey removed')).toBeVisible();
  await expect(page.locator('.rows li')).toHaveCount(0);

  await signOut(page);
  await withPasskey(page).click();
  await expect(page.getByRole('alert')).toContainText('This passkey was removed from Fluent');
  await codeSignIn(page, email);
  await toFirstCard(page);
});

test.describe('answers changed on their way to the page', () => {
  // Safari leaves them alone once a service worker has the page
  test.use({ serviceWorkers: 'block' });

  test('changing passkeys long after signing in asks who it is, then comes back to them @C-SIGNIN-16', async ({
    page,
    browserName
  }) => {
    await passkeyPhone(page, browserName);
    const email = uniqueEmail('confirm');
    await signIn(page, email, undefined, { origin: NAMED });
    const now = await signedInDaysAgo(page);
    await openPasskeys(page);
    await create(page).click();
    const question = page.getByRole('dialog', { name: 'Confirm it’s you' });
    await question.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.waitForURL('**/sign-in');
    await screenSettled(page);
    // Leaving without signing in changes nothing: the passkeys are where they were
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.waitForURL('**/settings/passkeys');
    await screenSettled(page);
    await create(page).click();
    await question.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.waitForURL('**/sign-in');
    await screenSettled(page);
    await now();
    await codeSignIn(page, email);
    await page.waitForURL('**/settings/passkeys');
    await screenSettled(page);
    await create(page).click();
    await expect(toast(page, 'Passkey created')).toBeVisible();
    // Back goes up through the screens it came from, not through the sign-in
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.waitForURL('**/settings/account');
  });

  test('confirming with Google, which replaces the page, comes back to the passkeys too @C-SIGNIN-16', async ({
    page,
    browserName
  }) => {
    await passkeyPhone(page, browserName);
    const email = uniqueEmail('confirm-google');
    await signIn(page, email, undefined, { origin: NAMED });
    const now = await signedInDaysAgo(page);
    await openPasskeys(page);
    await create(page).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.waitForURL('**/sign-in');
    await screenSettled(page);
    await now();
    await page.getByRole('button', { name: 'Continue with Google' }).click();
    await page.waitForURL('**/dev-account**');
    await page.getByRole('textbox').fill(email);
    await page.getByRole('button', { name: /continue/i }).click();
    await page.waitForURL('**/settings/passkeys');
    await screenSettled(page);
    await create(page).click();
    await expect(toast(page, 'Passkey created')).toBeVisible();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.waitForURL('**/settings/account');
  });

  test('closing the dialog or losing the connection keeps every way in, and a second key is refused @C-SIGNIN-17', async ({
    page,
    browserName
  }) => {
    const phone = await passkeyPhone(page, browserName);
    const email = uniqueEmail('cancelled');
    await signIn(page, email, undefined, { origin: NAMED });
    await openPasskeys(page);
    await phone.dismisses(true);
    await create(page).click();
    await expect(create(page)).toBeEnabled();
    await expect(page.locator('.rows li')).toHaveCount(0);
    await phone.dismisses(false);
    await create(page).click();
    await expect(toast(page, 'Passkey created')).toBeVisible();
    await create(page).click();
    await expect(toast(page, 'This phone already has a passkey')).toBeVisible();
    await expect(page.locator('.rows li')).toHaveCount(1);

    await signOut(page);
    await phone.dismisses(true);
    await withPasskey(page).click();
    await expect(toast(page, 'No passkey used')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeEnabled();
    await phone.dismisses(false);
    await page.route('**/api/v1/auth/passkey', (route) => route.abort('internetdisconnected'));
    await withPasskey(page).click();
    await expect(page.getByRole('alert')).toContainText('Connect to the internet');
    await page.unroute('**/api/v1/auth/passkey');
    await withPasskey(page).click();
    await toFirstCard(page);
  });
});

test('a passkey of another account opens that account, and the first one’s cards stay its own @C-SIGNIN-15', async ({
  page,
  browserName
}) => {
  await passkeyPhone(page, browserName);
  const first = uniqueEmail('first');
  const second = uniqueEmail('second');
  await signIn(page, second, undefined, { origin: NAMED });
  await makeKey(page);
  await signOut(page);
  await codeSignIn(page, first);
  await toFirstCard(page);
  await signOut(page);
  await withPasskey(page).click();
  await toFirstCard(page);
  await openTab(page, 'Settings');
  await expect(page.getByText(second)).toBeVisible();
  await expect(page.getByText(first)).toHaveCount(0);
});

test('a phone that keeps no passkeys shows none of it, and asks for nothing @C-SIGNIN-17', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('passkey')) asked.push(request.url());
  });
  await signIn(page, uniqueEmail('no-passkeys'), undefined, { origin: NAMED });
  await page.goto('/settings/account');
  await expect(page.getByRole('heading', { name: 'Save progress to the cloud' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Passkeys' })).toHaveCount(0);
  await signOut(page);
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  await expect(withPasskey(page)).toHaveCount(0);
  expect(asked).toEqual([]);
});

test('a prepared phone opens its first card offline after the session ended, and asks for no passkey @C-UPDATES-01', async ({
  page,
  browserName
}) => {
  await passkeyPhone(page, browserName);
  await signIn(page, uniqueEmail('airplane'), undefined, { origin: NAMED });
  await makeKey(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.context().clearCookies();
  await page.addInitScript(() => {
    const { credentials } = navigator;
    (window as unknown as { asked: number }).asked = 0;
    credentials.get = () => {
      (window as unknown as { asked: number }).asked++;
      return Promise.reject(new DOMException('', 'NotAllowedError'));
    };
  });
  await page.context().setOffline(true);
  await page.goto('/');
  await expect(page.locator('article.card')).toBeVisible();
  expect((await heroText(page)).length).toBeGreaterThan(0);
  expect(await page.evaluate(() => (window as unknown as { asked: number }).asked)).toBe(0);
  await page.context().setOffline(false);
});
