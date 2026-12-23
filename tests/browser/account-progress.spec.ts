import { savedProgress } from '../support/saved-progress.ts';
/**
 * Progress saved in the cloud (requirements: Save progress to the cloud; decisions 0114 and 0115): a copy of the progress
 * kept with the account, for a new phone, switched on by default and off on request.
 */
import type { Browser, BrowserContext, Page } from '@playwright/test';
import {
  accountRecords,
  adminAccount,
  d1,
  addExpression,
  askToHide,
  nextCode,
  codeCount,
  BASE,
  toSignIn,
  toCodeSignIn,
  fakeHumanCheck,
  heroText,
  offlineReady,
  openTab,
  quietPrompts,
  settingsSaved,
  showMeaning,
  signIn,
  signOutInApp,
  toFirstCard,
  uniqueEmail,
  wait
} from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

async function enterCode(page: Page, email: string) {
  await fakeHumanCheck(page.context());
  await page.goto(BASE + '/');
  await toSignIn(page);
  await toCodeSignIn(page);
  await page.fill('#email', email);
  const seen = codeCount(email);
  await page.click('button[type=submit]');
  await page.waitForURL('**/sign-in/code');
  await page.locator('.hidden-input').fill(await nextCode(email, seen));
}

const SYNC = '/api/v1/progress/sync';

/** Knew it on the next n cards; Knew it finishes a new card for today, so each answer brings another card */
async function knewIt(page: Page, n: number): Promise<void> {
  for (let i = 0; i < n; i++) {
    const term = await heroText(page);
    await showMeaning(page);
    await page.keyboard.press('2');
    await expect.poll(() => heroText(page)).not.toBe(term);
  }
}

/** Every answer stored on the phone: card, time and grade */
async function answersOn(page: Page): Promise<string[]> {
  const reviews = await accountRecords<{ cardId: string; at: number; grade: number }>(page, 'reviews');
  return reviews.map((r) => `${r.cardId} ${r.at} ${r.grade}`).sort();
}

/** Every card the phone keeps a state for: hidden or not, and when it comes back */
async function cardsOn(page: Page): Promise<{ id: string; hidden: boolean; due: number | null }[]> {
  const cards = await accountRecords<{ id: string; hidden?: boolean; memory: { dueAt: Date } | null }>(page, 'cards');
  return cards
    .map((c) => ({ id: c.id, hidden: !!c.hidden, due: c.memory ? new Date(c.memory.dueAt).getTime() : null }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** What the account holds on the server: every change of every batch the learner's phones sent */
async function changesOnServer(page: Page) {
  return (await savedProgress(page)).flatMap((b) => b.changes);
}

/** Settings › Account › Save now, and the message that it worked */
async function saveNow(page: Page): Promise<void> {
  await page.goto('/settings/account');
  await page.getByRole('button', { name: 'Save now' }).click();
  await expect(page.locator('.toast')).toContainText('Your progress is saved in your account.');
}

/**
 * Settings saved by a release from before they followed the account: on this phone, with no time to sync them by. The
 * first setup finishes first, and the first card shows after the reload, so neither cuts the other short.
 */
async function savedBeforeSync(page: Page, values: Record<string, unknown>): Promise<void> {
  await offlineReady(page);
  await page.evaluate(async (values) => {
    const name = (await indexedDB.databases()).map((d) => d.name ?? '').find((n) => n.startsWith('fluent-user-'))!;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open(name);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const tx = db.transaction('meta', 'readwrite');
    const meta = tx.objectStore('meta');
    const read = meta.get('settings');
    read.onsuccess = () => {
      const { syncAt = {}, ...saved } = read.result ?? {};
      for (const key of Object.keys(values)) delete syncAt[key];
      meta.put({ ...saved, ...values, syncAt }, 'settings');
    };
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, values);
  await page.reload();
  await toFirstCard(page);
}

/** As chosen long ago: the time a setting chosen before it followed the account goes with (decision 0550) */
const LONG_AGO = Date.UTC(2020, 0, 1);

/** The learner switches to another app and back: what changed goes to the account as Fluent leaves the screen */
async function leaveAndComeBack(page: Page): Promise<void> {
  const saved = page.waitForResponse((r) => r.url().endsWith(SYNC));
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect((await saved).status()).toBe(200);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

/** Another phone: nothing stored, as a new phone, a reinstall or a browser that cleared its storage */
async function newPhone(
  browser: Browser,
  { serviceWorkers = 'allow' }: { serviceWorkers?: 'allow' | 'block' } = {}
): Promise<{ phone: BrowserContext; page: Page; errors: string[] }> {
  // A test that slows the account's answers blocks the service worker: once it controls the page, Safari's requests
  // to /api no longer pass the test's route (webkit quirk, R72)
  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: 'en-US',
    serviceWorkers
  });
  await fakeHumanCheck(phone);
  await quietPrompts(phone);
  const page = await phone.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  return { phone, page, errors };
}

test.describe('progress in your account', () => {
  test(
    'a previous save never covers a newer offline answer, including after reopening (R181)',
    { tag: ['@regression', '@C-SYNC-03'] },
    async ({ learner: { page }, context }) => {
      await offlineReady(page);
      await saveNow(page);
      await page.goto('/');
      await page.waitForSelector('article.card');
      await context.setOffline(true);
      try {
        await knewIt(page, 1);
        await openTab(page, 'Settings');
        const summary = page.locator('.account .state');
        await expect(summary).toHaveText('Saved on this phone. Waiting for a connection.', { timeout: 3000 });
        await page.reload();
        await expect(summary).toHaveText('Saved on this phone. Waiting for a connection.');
        await page.locator('.account').click();
        await expect(page.locator('.saved .value')).not.toHaveText('Never');
        await expect(page.locator('.problem')).toContainText('Fluent will try again');
      } finally {
        await context.setOffline(false);
      }
    }
  );

  test(
    'manual saving offline asks me to save again and sends nothing on reconnect (R182)',
    { tag: ['@regression', '@C-SYNC-04'] },
    async ({ learner: { page }, context }) => {
      await page.goto('/settings/account');
      await page.getByRole('switch', { name: 'Save automatically' }).click();
      await settingsSaved(page, { autoSync: false });
      const sent: string[] = [];
      page.on('request', (r) => {
        if (r.url().endsWith(SYNC)) sent.push(r.method());
      });
      await context.setOffline(true);
      try {
        await page.getByRole('button', { name: 'Save now', exact: true }).click();
        const message = 'Your progress is on this phone. When you’re online, tap Save now.';
        await expect(page.locator('.problem[role=status]')).toHaveCount(1);
        await expect(page.locator('.problem')).toHaveText(message);
      } finally {
        await context.setOffline(false);
      }
      await wait(3300);
      expect(sent).toEqual([]);
      await expect(page.locator('.problem')).toContainText('Tap Save now');
      await page.getByRole('button', { name: 'Save now', exact: true }).click();
      await expect(page.locator('.toast')).toContainText('Your progress is saved in your account.');
    }
  );

  test(
    'a refused file share is a failure and a cancelled share leaves the export date alone (R183)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await page.goto('/settings/account');
      await page.evaluate(() => {
        Object.defineProperty(navigator, 'canShare', { value: () => true });
        let first = true;
        Object.defineProperty(navigator, 'share', {
          value: async () => {
            if (first) {
              first = false;
              throw new DOMException('cancel', 'AbortError');
            }
            throw new DOMException('denied', 'NotAllowedError');
          }
        });
      });
      const file = page.locator('button[aria-busy]').last();
      await file.click();
      await expect(file).toHaveAttribute('aria-busy', 'false');
      await expect(page.locator('.toast')).toHaveCount(0);
      await file.click();
      await expect(page.locator('.toast')).toContainText('Couldn’t export');
      await expect(page.locator('.last .value')).toHaveText('Never');
    }
  );
  test('a new phone signed in to the account opens with the answers, hidden cards, expressions and notes of the old one @smoke @C-SYNC-01', async ({
    learner: { page, email },
    browser
  }) => {
    await knewIt(page, 2);
    await page.getByRole('button', { name: 'Hide card' }).click();
    await page.locator('dialog[open] .btn-primary').click();
    await expect(page.locator('.toast')).toContainText('Card hidden');
    await addExpression(page, 'carry the day', 'to win in the end', { note: 'My manager says it after every deal' });
    await page.goto('/settings/new-cards');
    await page.getByRole('radio', { name: '15', exact: true }).click();
    await settingsSaved(page, { newPerDay: 15 });
    await saveNow(page);
    const answers = await answersOn(page);
    const cards = await cardsOn(page);
    expect(answers).toHaveLength(2);
    expect(cards.filter((c) => c.hidden)).toHaveLength(1);

    const { phone, page: other, errors } = await newPhone(browser);
    await signIn(other, email);
    expect(new URL(other.url()).pathname, 'a new phone for this account opens on Study with its progress').toBe('/');
    expect(await answersOn(other)).toEqual(answers);
    expect(await cardsOn(other)).toEqual(cards);
    const [mine] = await accountRecords<{ term: string; meaning: string; note: string }>(other, 'personal');
    expect(mine).toMatchObject({
      term: 'carry the day',
      meaning: 'to win in the end',
      note: 'My manager says it after every deal'
    });
    await other.goto('/settings/new-cards');
    await expect(other.getByRole('radio', { name: '15', exact: true })).toHaveAttribute('aria-checked', 'true');
    expect(errors).toEqual([]);
    await phone.close();
  });

  test(
    'a browser that wrongly says it is offline still signs in, and a new phone opens with its progress (R602)',
    { tag: ['@regression', '@C-SIGNIN-01', '@C-SYNC-01'] },
    async ({ learner: { page, email }, browser }) => {
      await knewIt(page, 2);
      await saveNow(page);
      const { phone, page: other } = await newPhone(browser);
      await other.addInitScript(() => Object.defineProperty(Navigator.prototype, 'onLine', { get: () => false }));
      await other.goto('/sign-in');
      await other.getByRole('button', { name: 'Continue with Google' }).click();
      await other.waitForURL('**/api/v1/auth/google/dev-account**');
      await signIn(other, email);
      expect(await answersOn(other)).toEqual(await answersOn(page));
      await phone.close();
    }
  );

  test(
    'a browser that wrongly says it is offline still saves, by itself, on Save now and on Sign out, and looks for updates (R603)',
    { tag: ['@regression', '@C-SYNC-01'] },
    async ({ learner: { page } }) => {
      const saved = async () => (await changesOnServer(page)).filter((c) => c.k === 'review').length;
      await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'onLine', { get: () => false }));
      await page.goto('/');
      await knewIt(page, 1);
      await expect.poll(saved, { message: 'saved by itself', timeout: 20_000 }).toBe(1);

      // Each opening starts from the browser's word again
      await page.goto('/');
      await knewIt(page, 1);
      await saveNow(page);
      expect(await saved()).toBe(2);

      await offlineReady(page);
      await page.goto('/settings/about');
      await page.getByRole('button', { name: 'Check for updates' }).click();
      await expect(page.locator('.screen [role=status]')).toContainText(/Fluent is up to date\.|An update is ready/);

      await page.goto('/');
      await knewIt(page, 1);
      const last = page.waitForResponse((r) => r.url().endsWith(SYNC));
      await signOutInApp(page);
      expect((await last).status()).toBe(200);
    }
  );

  test('the answer to Hide card’s question follows the account, also one given before it did (0550)', async ({
    learner: { page, email },
    browser
  }) => {
    // "Don't ask me again" answered on a release from before 0550
    await savedBeforeSync(page, { confirmHide: false });
    await saveNow(page);
    expect(await changesOnServer(page)).toContainEqual({
      k: 'setting',
      key: 'confirmHide',
      at: LONG_AGO,
      value: false
    });

    const { phone, page: other, errors } = await newPhone(browser);
    await signIn(other, email);
    await other.getByRole('button', { name: 'Hide card' }).click();
    await expect(other.locator('.toast')).toContainText('Card hidden');
    await expect(other.locator('dialog[open]')).toHaveCount(0);
    // Asked again from now on, on the second phone: the first one asks again too
    await other.goto('/settings/study');
    const asks = other.getByRole('switch', { name: 'Confirm before hiding' });
    await expect(asks).toHaveAttribute('aria-checked', 'false');
    await asks.click();
    await settingsSaved(other, { confirmHide: true });
    await saveNow(other);
    // The first phone, still on Account & data, takes that answer with its next save
    await page.getByRole('button', { name: 'Save now' }).click();
    await settingsSaved(page, { confirmHide: true });
    await openTab(page, 'Study');
    await askToHide(page, await heroText(page));
    expect(errors).toEqual([]);
    await phone.close();
  });

  test('every choice on Study, Pronunciation and Listen follows the account, also one made before it did (0551)', async ({
    learner: { page, email },
    browser
  }) => {
    // A slower speed and a longer pause chosen on a release from before 0551, and an accent no release offers
    await savedBeforeSync(page, { speed: 0.75, listenThink: 10, accent: 'au' });
    await saveNow(page);
    const sent = (await changesOnServer(page)).filter((c) => c.k === 'setting');
    expect(sent).toContainEqual({ k: 'setting', key: 'speed', at: LONG_AGO, value: 0.75 });
    expect(sent).toContainEqual({ k: 'setting', key: 'listenThink', at: LONG_AGO, value: 10 });
    expect(
      sent.filter((c) => c.key === 'accent'),
      'what Settings does not offer stays on the phone'
    ).toEqual([]);
    // The swipes, chosen now
    await page.goto('/settings/swipe-guide');
    await page.locator('button.row', { hasText: 'Swipe left' }).click();
    await page.locator('dialog[open] button[role=radio]', { hasText: 'Knew it' }).click();
    await settingsSaved(page, { gestures: { left: 'knew', right: 'missed' } });
    await saveNow(page);

    const { phone, page: other, errors } = await newPhone(browser);
    await signIn(other, email);
    await other.goto('/settings/pronunciation');
    await expect(other.getByRole('radio', { name: '0.75×', exact: true })).toHaveAttribute('aria-checked', 'true');
    await other.goto('/settings/listen');
    await expect(other.getByRole('radio', { name: '10 s', exact: true })).toHaveAttribute('aria-checked', 'true');
    await other.goto('/settings/swipe-guide');
    await expect(other.locator('button.row', { hasText: 'Swipe left' })).toContainText('Knew it');
    expect(errors).toEqual([]);
    await phone.close();
  });

  test(
    'Progress shows the other phone’s answer on return without a reload (R454)',
    { tag: '@regression' },
    async ({ learner: { page, email }, context, browser }) => {
      await knewIt(page, 1);
      await saveNow(page);
      await page.goto('/progress');
      const reviews = page.locator('.metric', { has: page.getByText('Reviews', { exact: true }) }).locator('.m-value');
      await expect(reviews).toHaveText('1');
      const { phone, page: other } = await newPhone(browser);
      try {
        await context.setOffline(true);
        await signIn(other, email);
        await knewIt(other, 1);
        await saveNow(other);
        const both = await answersOn(other);
        expect(both).toHaveLength(2);
        await context.setOffline(false);
        await expect.poll(() => answersOn(page), { timeout: 20_000 }).toEqual(both);
        await expect(reviews).toHaveText('2');
        await expect(page.locator('.big .of')).toHaveText('of 2 cards');
        await expect(page.getByRole('radio', { name: '7 days' })).toHaveAttribute('aria-checked', 'true');
      } finally {
        await context.setOffline(false);
        await phone.close();
      }
    }
  );

  test('an answer taken back on one phone is gone from the other, and both phones end with the same history @C-SYNC-02', async ({
    learner: { page, email },
    browser
  }) => {
    await knewIt(page, 1);
    await leaveAndComeBack(page);
    await expect.poll(async () => (await changesOnServer(page)).some((c) => c.k === 'review')).toBe(true);
    const { phone, page: other, errors } = await newPhone(browser);
    await signIn(other, email);
    const first = await answersOn(page);
    expect(await answersOn(other)).toEqual(first);

    // The first phone takes its answer back, and leaves the app
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => answersOn(page)).toEqual([]);
    await leaveAndComeBack(page);
    await expect.poll(async () => (await changesOnServer(page)).some((c) => c.k === 'undo')).toBe(true);

    // The second phone answers another card, then both save
    await knewIt(other, 1);
    await saveNow(other);
    await saveNow(page);
    const answers = await answersOn(page);
    expect(answers).toHaveLength(1);
    expect(answers).not.toEqual(first);
    expect(await answersOn(other)).toEqual(answers);
    expect(await cardsOn(other)).toEqual(await cardsOn(page));
    expect(errors).toEqual([]);
    await phone.close();
  });

  test(
    'with Save automatically off, nothing leaves the phone until Save now (R121)',
    { tag: ['@regression', '@C-SYNC-04'] },
    async ({ learner: { page } }) => {
      await page.goto('/settings/account');
      const automatic = page.getByRole('switch', { name: 'Save automatically' });
      await expect(automatic).toHaveAttribute('aria-checked', 'true');
      await automatic.click();
      await expect(automatic).toHaveAttribute('aria-checked', 'false');
      await settingsSaved(page, { autoSync: false });

      const sent: string[] = [];
      page.on('request', (r) => {
        if (r.url().endsWith(SYNC)) sent.push(r.method());
      });
      await page.goto('/');
      await knewIt(page, 2);
      await page.evaluate(() => {
        for (const state of ['hidden', 'visible']) {
          Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
          document.dispatchEvent(new Event('visibilitychange'));
        }
        dispatchEvent(new Event('online'));
      });
      // Past the round after opening (3 s) and the one after coming back (2 s)
      await wait(4000);
      await page.goto('/library');
      await wait(4000);
      expect(sent, 'nothing sent with automatic saving off').toEqual([]);
      expect((await changesOnServer(page)).filter((c) => c.k === 'review')).toEqual([]);

      await saveNow(page);
      expect(sent).toEqual(['POST']);
      expect((await changesOnServer(page)).filter((c) => c.k === 'review')).toHaveLength(2);
      await expect(page.getByRole('switch', { name: 'Save automatically' })).toHaveAttribute('aria-checked', 'false');
    }
  );

  test('offline, Save now says so, and the answers go by themselves once the phone is back online @C-SYNC-03', async ({
    learner: { page },
    context
  }) => {
    await offlineReady(page);
    await context.setOffline(true);
    await knewIt(page, 1);
    // To Settings › Account inside the app: a page load would need the network
    await openTab(page, 'Settings');
    await page.locator('.account').click();
    await page.waitForURL('**/settings/account');
    await page.getByRole('button', { name: 'Save now' }).click();
    await expect(page.locator('.problem[role=status]')).toContainText(
      'Your progress is on this phone. Fluent will try again when you’re online.'
    );
    expect((await changesOnServer(page)).filter((c) => c.k === 'review')).toEqual([]);

    const saved = page.waitForResponse((r) => r.url().endsWith(SYNC), { timeout: 20_000 });
    await context.setOffline(false);
    expect((await saved).status()).toBe(200);
    await expect.poll(async () => (await changesOnServer(page)).filter((c) => c.k === 'review').length).toBe(1);
  });

  test('when the session has ended, Save now says to sign in again and offers it', async ({
    learner: { page },
    context
  }) => {
    await knewIt(page, 1);
    await page.goto('/settings/account');
    await context.clearCookies();
    await page.getByRole('button', { name: 'Save now' }).click();
    const toast = page.locator('.toast');
    await expect(toast).toContainText('Sign in again to save your progress to your account.');
    await expect(page.locator('.problem')).toContainText('Sign in again to save your progress to your account.');
    await toast.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL(/\/sign-in/);
  });

  test(
    'when the session has ended, Settings says to sign in again, not that saving failed (R493)',
    { tag: ['@regression', '@C-SYNC-05'] },
    async ({ learner: { page }, context }) => {
      const line = page.locator('.account');
      await knewIt(page, 1);
      await page.goto('/settings/account');
      await context.clearCookies();
      await page.getByRole('button', { name: 'Save now' }).click();
      await expect(page.locator('.problem')).toContainText('Sign in again to save your progress to your account.');
      await page.getByRole('button', { name: 'Back' }).click();
      await expect(line).toContainText('Sign in again');
      await expect(line).not.toContainText('Couldn’t save to your account');
    }
  );

  test('a new phone waits at most 15 seconds for the account, says so when it is slow, then studies, and the progress follows @C-SYNC-06', async ({
    learner: { page, email },
    browser
  }) => {
    await knewIt(page, 1);
    await leaveAndComeBack(page);
    await expect.poll(async () => (await changesOnServer(page)).some((c) => c.k === 'review')).toBe(true);
    const { phone, page: other } = await newPhone(browser, { serviceWorkers: 'block' });
    // The account answers slowly for now: the first card does not wait for it
    let slow = true;
    await phone.route(`**${SYNC}`, async (route) => {
      if (!slow) return route.continue();
      await wait(25_000);
      await route.abort().catch(() => undefined);
    });
    await enterCode(other, email);
    const started = Date.now();
    await expect(other.getByText('Getting your progress…')).toBeVisible();
    // A longer wait than usual says Fluent opens anyway (decision 0188)
    await expect(other.getByText(/^This is taking longer than usual\./)).toBeVisible({ timeout: 8_000 });
    // The first screen says the progress keeps coming
    await expect(other.locator('.toast')).toHaveText(
      'Your progress is still coming in and will show up as soon as it arrives.',
      { timeout: 20_000 }
    );
    expect(Date.now() - started).toBeLessThan(20_000);
    await toFirstCard(other);
    slow = false;
    await saveNow(other);
    expect(await answersOn(other)).toEqual(await answersOn(page));
    await phone.close();
  });

  test(
    'a new account opens its first card at once, with no wait for progress it cannot have (R151)',
    { tag: '@regression' },
    async ({ browser }) => {
      const { phone, page } = await newPhone(browser, { serviceWorkers: 'block' });
      // A slow account would hold the first screen for 15 seconds if the phone waited for it
      await phone.route(`**${SYNC}`, async (route) => {
        await wait(25_000);
        await route.abort().catch(() => undefined);
      });
      const opened = page
        .waitForURL((url) => url.pathname === '/', { timeout: 30_000, waitUntil: 'commit' })
        .then(() => Date.now());
      await enterCode(page, uniqueEmail('new account opens at once'));
      const entered = Date.now();
      expect((await opened) - entered).toBeLessThan(5_000);
      await expect(page.getByText('Getting your progress…')).toHaveCount(0);
      await phone.close();
    }
  );

  test('an account that starts as new forgets everything on its phone, which then shows all that someone new sees (0402)', async ({
    learner: { page, email },
    admin: { call }
  }) => {
    await knewIt(page, 2);
    await page.goto('/settings/new-cards');
    await page.getByRole('radio', { name: '15', exact: true }).click();
    await settingsSaved(page, { newPerDay: 15 });
    await saveNow(page);
    const account = await adminAccount(call, email);
    const started = await call('POST', `/api/v1/admin/users/${account?.id}/start-as-new`);
    expect(started.status, started.body).toBe(200);

    // The phone hears of it as it saves: it forgets the account and opens on the welcome
    await page.goto('/settings/account');
    await page.getByRole('button', { name: 'Save now' }).click();
    await page.waitForURL('**/welcome');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('fluent.prompts') ?? '{}').gestureDemoShown)).toBe(
      false
    );

    // The same address signs in as for the first time: the hand on the first card
    await enterCode(page, email);
    await page.getByRole('button', { name: 'Skip the gesture demonstration' }).click({ timeout: 20_000 });
    await expect(page.locator('article.card')).toBeVisible();
    expect(await answersOn(page)).toEqual([]);
    expect(await cardsOn(page)).toEqual([]);
    expect(await changesOnServer(page)).toEqual([]);
    await page.goto('/settings/new-cards');
    await expect(page.getByRole('radio', { name: '15', exact: true })).toHaveAttribute('aria-checked', 'false');

    // What is studied from now on is saved again, and the phone does not start over a second time
    await page.goto('/');
    await knewIt(page, 1);
    const answers = await answersOn(page);
    expect(answers).toHaveLength(1);
    await saveNow(page);
    expect(await answersOn(page)).toEqual(answers);
  });
});

test('a lost phone is unnecessary when a new phone restores an old D1 save and folds it @C-SYNC-07', async ({
  browser
}) => {
  const email = uniqueEmail('old-save');
  const id = crypto.randomUUID();
  const at = Date.now() - 50 * 86400000;
  const changes = JSON.stringify([{ k: 'setting', key: 'newPerDay', at, value: 15 }]);
  // The original phone does not exist. Seed the old schema only, before the first sign-in.
  d1(
    `INSERT INTO users(id,email,role,status,created_at,updated_at) VALUES ('${id}','${email}','learner','active',${at},${at})`
  );
  d1(`INSERT INTO progress_batches VALUES ('${id}',1,'pre-move-batch-001',1,${at},1,'${changes}')`);
  const { phone, page } = await newPhone(browser);
  try {
    await signIn(page, email);
    await saveNow(page);
    await page.goto('/settings/new-cards');
    await expect(page.getByRole('radio', { name: '15', exact: true })).toHaveAttribute('aria-checked', 'true');
    const restored = await savedProgress(page);
    expect(restored[0]).toMatchObject({ v: 2, changes: JSON.parse(changes) });
    expect(d1(`SELECT COUNT(*) AS n FROM progress_batches WHERE user_id='${id}'`)).toEqual([{ n: 1 }]);
  } finally {
    await phone.close();
  }
});

test(
  'Settings tells me to wait for a connection before saving by hand (R332)',
  { tag: '@regression' },
  async ({ learner: { page }, context }) => {
    await offlineReady(page);
    await page.goto('/settings/account');
    await page.getByRole('switch', { name: 'Save automatically' }).click();
    await settingsSaved(page, { autoSync: false });
    await page.goto('/');
    await page.waitForSelector('article.card');
    await context.setOffline(true);
    try {
      await knewIt(page, 1);
      await openTab(page, 'Settings');
      const summary = page.locator('.account .state');
      const message = 'Your progress is on this phone. When you’re online, tap Save now.';
      await expect(summary).toHaveText(message);
      await page.reload();
      await expect(summary).toHaveText(message);
      await page.locator('.account').click();
      await expect(page.locator('.problem')).toHaveText(message);
    } finally {
      await context.setOffline(false);
    }
    await expect(page.locator('.problem')).toContainText('Tap Save now');
    await page.goto('/settings');
    await expect(page.locator('.account .state')).toHaveText(
      'Tap Save now to save the changes on this phone to your account.'
    );
  }
);

test(
  'the account address and the current saving instructions start on the same edge (R363)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/settings/account');
    const automatic = page.getByRole('switch', { name: 'Save automatically' });
    await expect(automatic).toBeChecked();
    const email = page.locator('.email');
    await expect(email).toBeVisible();
    const edge = await page
      .locator('.content h2')
      .first()
      .evaluate((el) => el.getBoundingClientRect().left);
    expect.soft(await email.evaluate((el) => el.getBoundingClientRect().left)).toBeCloseTo(edge, 0);
    await expect.soft(automatic).toHaveAccessibleDescription(/account.*online/i, { timeout: 2000 });
    await automatic.click();
    await settingsSaved(page, { autoSync: false });
    await expect(automatic).toHaveAccessibleDescription(/this phone.*Save now/);
    await automatic.click();
    await expect(automatic).toHaveAccessibleDescription(/account.*online/i);
  }
);
