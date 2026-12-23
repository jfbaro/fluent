/**
 * Passkeys in the learner app (decisions 0534 and 0537): the question after the first sign-in, making one, signing in
 * with it twice, removing it, and every way it can go wrong without taking away the ways in that were there. The
 * Worker's side is in tools/quality/passkeys.test.mjs.
 */
import type { Page } from '@playwright/test';
import {
  codeCount,
  heroText,
  nextCode,
  openTab,
  screenSettled,
  showMeaning,
  signIn,
  toCodeSignIn,
  toFirstCard,
  uniqueEmail,
  wait
} from '../support/fluent.ts';
import { NAMED, passkeyPhone, withPasskey } from '../support/passkey.ts';
import { expect, test } from './fixtures.ts';

test.use({ baseURL: NAMED });

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1';
const ANDROID =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Mobile Safari/537.36';

const create = (page: Page) => page.getByRole('button', { name: 'Create a passkey', exact: true });
/** The question after a sign-in, and its answers. Its words depend on the phone, and so does Sign in's button. */
const offer = (page: Page) => page.getByRole('dialog', { name: /next time\?$/ });
const turnOn = (page: Page) => offer(page).getByRole('button', { name: 'Turn on', exact: true });
const notNow = (page: Page) => offer(page).getByRole('button', { name: 'Not now', exact: true });
/** What Fluent says once a passkey is on; the way it names is the phone's own */
const READY = 'Next time, sign in with';
const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text });

/** A new learner signed in on this phone, who leaves the passkey question for later */
async function signInFirst(page: Page, email: string): Promise<void> {
  await signIn(page, email, undefined, { origin: NAMED });
  await notNow(page).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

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
  await expect(toast(page, READY)).toBeVisible();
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

test('one tap after the first sign-in turns a passkey on, which opens Fluent twice and ends once removed @smoke @C-SIGNIN-15 @C-SIGNIN-18', async ({
  page,
  browserName
}) => {
  const phone = await passkeyPhone(page, browserName);
  const email = uniqueEmail('passkey');
  await signIn(page, email, undefined, { origin: NAMED });
  await turnOn(page).click();
  await expect(toast(page, READY)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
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
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  await expect(withPasskey(page), 'no way in that leads nowhere').toHaveCount(0);
  await codeSignIn(page, email);
  await toFirstCard(page);
});

test(
  'a phone where nobody turned a passkey on shows none on Sign in, before and after Not now (R516)',
  { tag: ['@regression', '@C-SIGNIN-18'] },
  async ({ page, browserName }) => {
    const phone = await passkeyPhone(page, browserName);
    const asked: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('passkey')) asked.push(request.url());
    });
    const options = page.waitForResponse('**/api/v1/auth/options');
    await page.goto('/sign-in');
    await options;
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
    await expect(withPasskey(page)).toHaveCount(0);

    const email = uniqueEmail('no-key');
    await signInFirst(page, email);
    await signOut(page);
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
    await expect(withPasskey(page)).toHaveCount(0);
    // Asked once on this phone: the next sign-in goes straight to the card
    await codeSignIn(page, email);
    await toFirstCard(page);
    await showMeaning(page);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await phone.keys()).toBe(0);
    expect(asked, 'nothing asked before a tap').toEqual([]);
  }
);

test('someone new answers the question over their first card, and only then the hand shows the gestures @C-SIGNIN-18', async ({
  newcomer,
  browserName
}) => {
  await passkeyPhone(newcomer, browserName);
  await signIn(newcomer, uniqueEmail('first-time'), undefined, { origin: NAMED });
  await expect(newcomer.locator('article.card'), 'the first card waits for no answer').toBeVisible();
  await expect(notNow(newcomer)).toBeVisible();
  await wait(1000);
  await expect(newcomer.locator('.catcher'), 'one thing at a time').toHaveCount(0);
  await notNow(newcomer).click();
  await expect(newcomer.getByRole('dialog')).toHaveCount(0);
  await expect(newcomer.locator('.catcher')).toBeAttached();
});

test('closing the phone’s dialog after Turn on leaves the first card, and says where to find it later @C-SIGNIN-17 @C-SIGNIN-18', async ({
  page,
  browserName
}) => {
  const phone = await passkeyPhone(page, browserName);
  await phone.dismisses(true);
  const email = uniqueEmail('second-thoughts');
  await signIn(page, email, undefined, { origin: NAMED });
  await turnOn(page).click();
  await expect(toast(page, 'Not turned on. You can do it later in Settings.')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('article.card')).toBeVisible();
  await phone.dismisses(false);
  await makeKey(page);
  await signOut(page);
  await withPasskey(page).click();
  await toFirstCard(page);
});

test('a phone that already holds the account’s passkey is recognised after one sign-in with a code @C-SIGNIN-18', async ({
  page,
  browserName
}) => {
  const phone = await passkeyPhone(page, browserName);
  const email = uniqueEmail('new-phone');
  await signIn(page, email, undefined, { origin: NAMED });
  await turnOn(page).click();
  await expect(toast(page, READY)).toBeVisible();
  await signOut(page);
  // What a new phone knows: the password manager brought the key along, the browser remembers nothing
  await page.evaluate(() => localStorage.clear());
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  await expect(withPasskey(page)).toHaveCount(0);
  await codeSignIn(page, email);
  await toFirstCard(page);
  await turnOn(page).click();
  await expect(toast(page, READY)).toBeVisible();
  expect(await phone.keys()).toBe(1);
  await signOut(page);
  await withPasskey(page).click();
  await toFirstCard(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a passkey removed on another phone says so once, and Sign in shows it no more @C-SIGNIN-15', async ({
  page,
  browserName
}) => {
  await passkeyPhone(page, browserName);
  const email = uniqueEmail('removed-elsewhere');
  await signInFirst(page, email);
  await makeKey(page);
  // Removed with the account's own request, which leaves this phone's note as another phone would
  await page.evaluate(async () => {
    const { passkeys } = (await (await fetch('/api/v1/passkeys')).json()) as { passkeys: { id: string }[] };
    await fetch(`/api/v1/passkeys/${passkeys[0]!.id}`, { method: 'DELETE' });
  });
  await signOut(page);
  await withPasskey(page).click();
  await expect(page.getByRole('alert')).toContainText('This passkey was removed from Fluent');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  await expect(withPasskey(page)).toHaveCount(0);
  await codeSignIn(page, email);
  await toFirstCard(page);
});

test(
  'a message without a button has the same space on both sides (R517)',
  { tag: '@regression' },
  async ({ page, browserName }) => {
    await passkeyPhone(page, browserName);
    await signIn(page, uniqueEmail('message-space'), undefined, { origin: NAMED });
    await turnOn(page).click();
    await expect(toast(page, READY)).toBeVisible();
    const space = await page.locator('.toast').evaluate((box) => {
      const around = box.getBoundingClientRect();
      const text = box.querySelector('span')!.getBoundingClientRect();
      return { left: Math.round(text.left - around.left), right: Math.round(around.right - text.right) };
    });
    expect(space.right).toBe(space.left);
  }
);

for (const { phone, userAgent, screen, question, name } of [
  { phone: 'an iPhone 17', userAgent: IPHONE, screen: { width: 402, height: 874 }, name: 'Face ID' },
  { phone: 'an iPhone SE', userAgent: IPHONE, screen: { width: 375, height: 667 }, name: 'Touch ID' },
  {
    phone: 'an Android phone',
    userAgent: ANDROID,
    screen: { width: 412, height: 915 },
    question: 'Use your fingerprint, face or PIN next time?',
    name: 'a passkey'
  }
])
  test.describe(phone, () => {
    test.use({ userAgent, viewport: screen, screen });

    test(`${phone} is asked in its own words, and Sign in says ${name} @C-SIGNIN-18`, async ({ page, browserName }) => {
      await passkeyPhone(page, browserName);
      await signIn(page, uniqueEmail('own-words'), undefined, { origin: NAMED });
      const asks = page.getByRole('dialog', { name: question ?? `Use ${name} next time?`, exact: true });
      await asks.getByRole('button', { name: 'Turn on', exact: true }).click();
      await expect(toast(page, `Next time, sign in with ${name}.`)).toBeVisible();
      await signOut(page);
      await page.getByRole('button', { name: `Sign in with ${name}`, exact: true }).click();
      await toFirstCard(page);
    });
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
    await signInFirst(page, email);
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
    await expect(toast(page, READY)).toBeVisible();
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
    await signInFirst(page, email);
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
    await expect(toast(page, READY)).toBeVisible();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.waitForURL('**/settings/account');
  });

  test('closing the dialog or losing the connection keeps every way in, and a second key is refused @C-SIGNIN-17', async ({
    page,
    browserName
  }) => {
    const phone = await passkeyPhone(page, browserName);
    const email = uniqueEmail('cancelled');
    await signInFirst(page, email);
    await openPasskeys(page);
    await phone.dismisses(true);
    await create(page).click();
    await expect(create(page)).toBeEnabled();
    await expect(page.locator('.rows li')).toHaveCount(0);
    await phone.dismisses(false);
    await create(page).click();
    await expect(toast(page, READY)).toBeVisible();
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
  await signInFirst(page, second);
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
  await signInFirst(page, uniqueEmail('airplane'));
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
