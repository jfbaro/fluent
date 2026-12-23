/**
 * The admin's own passkeys (decision 0535): made after Google, opening the admin and nothing else, and ended by
 * removing them or by losing the role. Each test has an administrator of its own. The Worker's side is in
 * tools/quality/admin-passkeys.test.mjs.
 */
import type { Page } from '@playwright/test';
import { apiCaller, googleSignInByApi, screenSettled, signIn, uniqueEmail, type Call } from '../support/fluent.ts';
import { NAMED, passkeyPhone, withPasskey } from '../support/passkey.ts';
import { PHONES, checkAdminSection } from '../support/phones.ts';
import { expect, test } from './fixtures.ts';

test.use({ baseURL: NAMED });

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const keys = (page: Page) => page.locator('.rows li');
const inside = (page: Page) => page.getByRole('navigation', { name: 'Sections' });

/** A new administrator, invited by the owner */
async function newAdmin(owner: Call): Promise<string> {
  const email = uniqueEmail('admin');
  expect((await owner('POST', '/api/v1/admin/users', { email, role: 'admin' })).status).toBe(201);
  return email;
}

/** Signs in through Google's page, from wherever the admin offers it */
async function google(page: Page, email: string): Promise<void> {
  await button(page, 'Continue with Google').click();
  await page.waitForURL('**/dev-account**');
  await page.getByRole('textbox').fill(email);
  await page.getByRole('button', { name: /continue/i }).click();
  await expect(inside(page)).toBeVisible();
}

async function openPasskeys(page: Page): Promise<void> {
  await inside(page).getByRole('button', { name: 'Your passkeys' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your passkeys' })).toBeFocused();
}

async function makeKey(page: Page): Promise<void> {
  await openPasskeys(page);
  await button(page, 'Create a passkey').click();
  await expect(page.getByRole('status').filter({ hasText: 'Passkey created.' })).toBeVisible();
}

test('an administrator opens the admin twice with a passkey, until it is removed; Google goes on @C-ADMIN-01 @C-ADMIN-12', async ({
  page,
  browserName,
  admin: { call: owner }
}) => {
  const email = await newAdmin(owner);
  await passkeyPhone(page, browserName);
  await page.goto('/admin/');
  await expect(withPasskey(page)).toBeVisible();
  await google(page, email);
  await makeKey(page);
  await expect(keys(page)).toHaveCount(1);
  for (let visit = 0; visit < 2; visit++) {
    await button(page, 'Sign out').click();
    await withPasskey(page).click();
    await expect(inside(page)).toBeVisible();
  }

  await openPasskeys(page);
  await expect(keys(page)).toContainText('Last used');
  page.once('dialog', (dialog) => dialog.dismiss());
  await button(page, 'Remove').click();
  await expect(keys(page)).toHaveCount(1);
  page.once('dialog', (dialog) => dialog.accept());
  await button(page, 'Remove').click();
  await expect(page.getByText('No passkeys yet.')).toBeVisible();

  await button(page, 'Sign out').click();
  // Nothing here has a key any more, so Google leads again
  await withPasskey(page).click();
  await expect(page.getByRole('alert')).toHaveText('This passkey was removed.');
  await google(page, email);
});

test('a passkey made in the learner app does not open the admin, nor the admin’s the learner app @C-ADMIN-12', async ({
  page,
  browserName,
  admin: { call: owner }
}) => {
  const email = await newAdmin(owner);
  const phone = await passkeyPhone(page, browserName);
  await signIn(page, email, undefined, { origin: NAMED });
  await page.goto('/settings/passkeys');
  await button(page, 'Create a passkey').click();
  await expect(keys(page)).toHaveCount(1);

  await page.goto('/admin/');
  await expect(page.getByText(`Sign in as ${email}.`)).toBeVisible();
  await withPasskey(page).click();
  await expect(page.getByRole('alert')).toContainText('This passkey opens the learner app.');
  await expect(inside(page)).toHaveCount(0);
  await phone.forgets();
  await google(page, email);
  await openPasskeys(page);
  await expect(page.getByText('No passkeys yet.')).toBeVisible();
  await button(page, 'Create a passkey').click();
  await expect(keys(page)).toHaveCount(1);

  await page.goto('/settings/account');
  await button(page, 'Sign out').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.waitForURL('**/sign-in');
  await screenSettled(page);
  await withPasskey(page).click();
  await expect(page.getByRole('alert')).toContainText('This passkey opens Fluent Admin.');
});

test('an administrator who becomes a learner loses the admin and the passkey at once @C-ADMIN-01 @C-ADMIN-12', async ({
  page,
  browserName,
  admin: { call: owner }
}) => {
  const email = await newAdmin(owner);
  await passkeyPhone(page, browserName);
  await page.goto('/admin/');
  await google(page, email);
  await makeKey(page);
  await button(page, 'Sign out').click();
  await withPasskey(page).click();
  await expect(inside(page)).toBeVisible();
  const { id } = (await apiCaller(page)('GET', '/api/v1/me')).json().user;
  expect((await owner('PATCH', `/api/v1/admin/users/${id}`, { role: 'learner' })).status).toBe(200);

  await inside(page).getByRole('button', { name: 'People' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await withPasskey(page).click();
  await expect(page.getByRole('alert')).toHaveText('This passkey was removed.');
  // An administrator again, with Google again
  expect((await owner('PATCH', `/api/v1/admin/users/${id}`, { role: 'admin' })).status).toBe(200);
  await google(page, email);
  await openPasskeys(page);
  await expect(page.getByText('No passkeys yet.')).toBeVisible();
});

test('changing them long after signing in asks for Google or a passkey, and comes back to the same page @C-ADMIN-12', async ({
  page,
  browserName,
  admin: { call: owner }
}) => {
  const email = await newAdmin(owner);
  await passkeyPhone(page, browserName);
  await page.goto('/admin/');
  await google(page, email);
  await makeKey(page);
  // As for someone who signed in days ago; what changes a key still asks the Worker
  const url = '**/api/v1/admin/passkeys';
  const daysAgo = () =>
    page.route(url, async (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...(await response.json()), confirmed: false } });
    });
  for (const again of [() => google(page, email), () => button(page, 'Use a passkey').click()]) {
    await daysAgo();
    await page.reload();
    await expect(page.getByText('Sign in again to change your passkeys.')).toBeVisible();
    await expect(keys(page)).toHaveCount(1);
    await expect(button(page, 'Remove')).toHaveCount(0);
    await page.unroute(url);
    await again();
    await expect(page.getByRole('heading', { level: 1, name: 'Your passkeys' })).toBeVisible();
    await expect(button(page, 'Remove')).toBeVisible();
    await expect(button(page, 'Create a passkey')).toBeEnabled();
  }
});

test('closing the dialog or losing the connection keeps Google and says what happened @C-ADMIN-12', async ({
  page,
  browserName,
  admin: { call: owner }
}) => {
  const email = await newAdmin(owner);
  const phone = await passkeyPhone(page, browserName);
  await page.goto('/admin/');
  await google(page, email);
  await openPasskeys(page);
  await phone.dismisses(true);
  await button(page, 'Create a passkey').click();
  await expect(button(page, 'Create a passkey')).toBeEnabled();
  await expect(page.getByText('No passkeys yet.')).toBeVisible();
  await phone.dismisses(false);
  await button(page, 'Create a passkey').click();
  await expect(keys(page)).toHaveCount(1);
  await button(page, 'Create a passkey').click();
  await expect(page.getByRole('status').filter({ hasText: 'This device already has a passkey' })).toBeVisible();

  await button(page, 'Sign out').click();
  await phone.dismisses(true);
  await withPasskey(page).click();
  await expect(page.getByRole('status').filter({ hasText: 'No passkey used.' })).toBeVisible();
  await expect(button(page, 'Continue with Google')).toBeEnabled();
  await phone.dismisses(false);
  await page.route('**/api/v1/auth/admin-passkey', (route) => route.abort('internetdisconnected'));
  await withPasskey(page).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(inside(page)).toHaveCount(0);
  await page.unroute('**/api/v1/auth/admin-passkey');
  await withPasskey(page).click();
  await expect(inside(page)).toBeVisible();
});

test('a browser that keeps no passkeys shows Google only, and asks for nothing @C-ADMIN-12', async ({
  page,
  admin: { call: owner }
}) => {
  const email = await newAdmin(owner);
  const asked: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('passkey')) asked.push(request.url());
  });
  await page.goto('/admin/');
  await expect(button(page, 'Continue with Google')).toBeVisible();
  await expect(withPasskey(page)).toHaveCount(0);
  expect((await googleSignInByApi(apiCaller(page), email)).status).toBe(200);
  await page.reload();
  await expect(inside(page).getByRole('button', { name: 'Releases' })).toBeVisible();
  await expect(inside(page).getByRole('button', { name: 'Your passkeys' })).toHaveCount(0);
  expect(asked).toEqual([]);
});

test(
  'Your passkeys stops loading when the server does not answer (R586)',
  { tag: '@regression' },
  async ({ page, browserName, consoleErrors, admin: { call: owner } }) => {
    const email = await newAdmin(owner);
    await passkeyPhone(page, browserName);
    await page.goto('/admin/');
    await google(page, email);
    await page.route('**/api/v1/admin/passkeys', (route) => route.abort('connectionreset'));
    await openPasskeys(page);
    await expect(page.getByRole('alert')).toHaveText(/The server did not answer/);
    await expect(page.getByText('Loading…')).toHaveCount(0);
    // The browser writes the read this test cut off, and nothing else
    for (const error of consoleErrors.splice(0)) expect(error).toMatch(/ERR_CONNECTION_RESET|admin\/passkeys/);
  }
);

test('Your passkeys fits every phone at normal and double type, Day and Night @C-ADMIN-11', async ({
  page,
  browserName,
  admin: { call: owner }
}) => {
  const email = await newAdmin(owner);
  await passkeyPhone(page, browserName);
  await page.goto('/admin/');
  await google(page, email);
  await makeKey(page);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const size of PHONES) {
      await page.setViewportSize(size);
      await test.step(`${size.width} pt, ${scheme}`, () => checkAdminSection(page, scheme));
    }
  }
});
