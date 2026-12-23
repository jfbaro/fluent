/** Offline use and the learner's own data (requirements: Offline, updates and data; decision 0002). */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import {
  workerStatus,
  addExpression,
  fakeHumanCheck,
  finishSession,
  heroText,
  idbAll,
  offlineReady,
  quietPrompts,
  screenSettled,
  settingsSaved,
  showMeaning,
  signIn,
  swipeCard,
  toCodeSignIn,
  uniqueEmail,
  wait
} from '../support/fluent.ts';
import { legacyLibrary } from '../support/legacy-library.ts';
import { expect, test } from './fixtures.ts';

/** Phones that can share files open the share sheet instead of downloading; tests take the download path. */
async function downloadsInsteadOfSharing(page: Page): Promise<void> {
  await page.context().addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'canShare', { value: undefined, configurable: true });
  });
}

/** Rates the next n cards Knew it, which finishes each new card for today (decision 0057) */
async function knewIt(page: Page, n: number): Promise<void> {
  for (let i = 0; i < n; i++) {
    await showMeaning(page);
    await swipeCard(page, 260, 0);
  }
}

async function saveBackup(page: Page): Promise<string> {
  await page.goto('/settings/account');
  await expect(page.locator('.last .value')).toHaveText('Never');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save to file' }).click()
  ]);
  expect(download.suggestedFilename()).toMatch(/^fluent-backup-.*\.json$/);
  const path = join(mkdtempSync(join(tmpdir(), 'fluent-backup-')), download.suggestedFilename());
  await download.saveAs(path);
  await expect(page.locator('.last .value')).not.toHaveText('Never');
  return path;
}

/** Forgets what Safari says of the sign-in requests a test refuses by going offline: it calls each an internal error */
function refusedOnPurpose(consoleErrors: string[], page: Page): void {
  const refused = `WebKit encountered an internal error (${new URL('/api/v1/auth/', page.url())}`;
  consoleErrors.splice(0, consoleErrors.length, ...consoleErrors.filter((e) => !e.includes(refused)));
}

test.describe('offline', () => {
  test(
    'an older library opens offline with its rating and private expression after an update (R236)',
    { tag: ['@regression', '@C-UPDATES-06'] },
    async ({ learner: { page }, context }) => {
      await offlineReady(page);
      await context.setOffline(true);
      // Leave the installed release in place and point its shell at a returning learner from before the rename.
      const id = 'legacy';
      const { name, expression, rating } = await page.evaluate(legacyLibrary, id);
      await page.evaluate(async (id) => {
        const shell = indexedDB.open('fluent-shell', 1);
        await new Promise<void>((resolve, reject) => {
          shell.onerror = () => reject(shell.error);
          shell.onsuccess = () => {
            const tx = shell.result.transaction('kv', 'readwrite');
            tx.objectStore('kv').put(
              { id, email: 'legacy@example.com', role: 'learner', signedInAt: Date.now(), locked: false },
              'account'
            );
            tx.oncomplete = () => resolve();
            tx.onabort = () => reject(tx.error);
            shell.result.close();
          };
        });
      }, id);

      const launch = await page.goto('/');
      expect(launch?.fromServiceWorker()).toBe(true);
      await expect(page.locator('article.card .hero')).toBeVisible();
      await page.goto(`/library/${expression.id}`);
      await expect(page.getByText(expression.note)).toBeVisible();
      await expect(page.locator('.meta')).toContainText('Private');
      expect(await idbAll(page, name, 'reviews')).toEqual([rating]);
      expect(await idbAll(page, name, 'personal')).toEqual([expression]);
      expect(await idbAll(page, name, 'outbox')).toEqual([]);
    }
  );

  test('after the first sign-in, Fluent opens, studies and browses with no network @smoke @C-UPDATES-01', async ({
    learner: { page },
    context
  }) => {
    await offlineReady(page);
    await context.setOffline(true);
    const doc = await page.reload();
    expect(doc?.fromServiceWorker()).toBe(true);
    expect(doc?.headers()['content-security-policy']).toContain("script-src 'self'");
    await page.waitForSelector('article.card .hero', { timeout: 15_000 });
    const term = await heroText(page);
    await showMeaning(page);
    await page.keyboard.press('2');
    await expect.poll(() => heroText(page)).not.toBe(term);
    await page.goto('/library');
    await expect(page.locator('.entry').first()).toBeVisible();
    await page.goto('/progress');
    await expect(page.locator('.metric', { hasText: 'Reviews' })).toBeVisible();
    await context.setOffline(false);
  });

  /** A new visitor has a service worker but no installed release until sign-in (0113). */
  async function incompleteSetup(context: BrowserContext) {
    const page = await context.newPage();
    await page.goto('/');
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    expect((await workerStatus(page)).offlineReady).toBe(false);
    await context.setOffline(true);
    await page.reload();
    return page;
  }

  for (const [locale, lang, words, again] of [
    ['pt-BR', 'pt-BR', 'Conecte-se à internet para o Fluent terminar de preparar sua biblioteca.', 'Tentar de novo'],
    ['es-ES', 'es', 'Conéctate a internet para que Fluent termine de preparar tu biblioteca.', 'Reintentar'],
    ['fr-FR', 'fr', 'Connectez-vous à internet pour que Fluent finisse de préparer votre bibliothèque.', 'Réessayer'],
    ['en-US', 'en', 'Connect to the internet so Fluent can finish preparing your library.', 'Try again']
  ] as const)
    test(
      `before Fluent has finished setting up, its page for no connection speaks the phone’s language, ${locale} (R85)`,
      { tag: ['@regression', '@C-UPDATES-02'] },
      async ({ browser }) => {
        const context = await browser.newContext({ locale });
        const page = await incompleteSetup(context);
        await expect(page.locator('p')).toHaveText(words);
        await expect(page.getByRole('link')).toHaveText(again);
        await expect(page.locator('html')).toHaveAttribute('lang', lang);
        await context.close();
      }
    );

  test(
    'before Fluent has finished setting up, its page for no connection follows Night and offers Try again, which opens Fluent once back online (R166)',
    { tag: ['@regression', '@C-UPDATES-02'] },
    async ({ browser }) => {
      const context = await browser.newContext({ locale: 'en-US', colorScheme: 'dark' });
      const page = await incompleteSetup(context);
      const again = page.getByRole('link', { name: 'Try again' });
      await expect(again).toBeVisible();
      // The app's Night page and ink, not a light page in a dark phone
      const colours = await page.evaluate(() => {
        const style = getComputedStyle(document.body);
        return [style.backgroundColor, style.color];
      });
      expect(colours).toEqual(['rgb(11, 11, 16)', 'rgb(255, 255, 255)']);
      expect((await again.boundingBox())!.height, 'a whole touch target').toBeGreaterThanOrEqual(44);
      // Back online, Try again opens the same address, and Fluent answers this time
      await context.setOffline(false);
      await again.click();
      await expect(page.locator('#app')).toBeAttached();
      await expect(again).toHaveCount(0);
      await context.close();
    }
  );

  test('signing in needs a connection and says so', async ({ page, context }) => {
    await page.goto('/sign-in');
    await toCodeSignIn(page);
    await context.setOffline(true);
    await page.fill('#email', uniqueEmail('offline'));
    await page.click('button[type=submit]');
    await expect(page.getByRole('alert')).toHaveText('Connect to the internet to sign in.');
    await context.setOffline(false);
  });

  test('without a connection, every way in says so at once, also while the human check has no answer', async ({
    page,
    context,
    consoleErrors
  }) => {
    await page.addInitScript(() => {
      const turnstile = { render: () => 'silent', reset: () => undefined, remove: () => undefined };
      Object.assign(window, { turnstile });
    });
    const message = page.getByRole('alert');
    await page.goto('/sign-in');
    const google = page.getByRole('button', { name: 'Continue with Google' });
    await expect(google).toBeVisible();
    await context.setOffline(true);
    await google.click();
    await expect(message).toHaveText('Connect to the internet to sign in.');
    // The next screen draws its icon before the connection goes again
    await context.setOffline(false);
    await toCodeSignIn(page);
    await screenSettled(page);
    await context.setOffline(true);
    await page.fill('#email', uniqueEmail('offline'));
    await page.click('button[type=submit]');
    await expect(message).toHaveText('Connect to the internet to sign in.', { timeout: 3000 });
    refusedOnPurpose(consoleErrors, page);
    await context.setOffline(false);
  });

  test(
    'without a connection, Resend code says so at once, not half a minute later (R604)',
    { tag: '@regression' },
    async ({ page, context }) => {
      // The human check answers for the first code, and has nothing ready for the next one
      await page.addInitScript(() => {
        const { turnstile } = window as unknown as { turnstile: { render: (...asked: unknown[]) => string } };
        const answers = turnstile.render;
        turnstile.render = (...asked) => {
          turnstile.render = () => 'silent';
          return answers(...asked);
        };
      });
      await page.clock.install();
      await page.goto('/sign-in');
      await toCodeSignIn(page);
      await page.fill('#email', uniqueEmail('resend-offline'));
      await page.click('button[type=submit]');
      await page.waitForURL('**/sign-in/code');
      await page.clock.fastForward(61_000);
      await context.setOffline(true);
      await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
      await page.getByRole('button', { name: 'Resend code' }).click();
      await expect(page.locator('.toast')).toHaveText('Connect to the internet to sign in.', { timeout: 3000 });
      await context.setOffline(false);
    }
  );
});

/** The account last had this phone's progress `days` days ago (decision 0114) */
async function lastSavedDaysAgo(page: Page, days: number): Promise<void> {
  await page.evaluate(async (days) => {
    const name = (await indexedDB.databases()).find((d) => d.name?.startsWith('fluent-user-'))!.name!;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open(name);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const tx = db.transaction('meta', 'readwrite');
    const meta = tx.objectStore('meta');
    const read = meta.get('sync:state');
    read.onsuccess = () => meta.put({ ...read.result, lastSyncedAt: Date.now() - days * 86_400_000 }, 'sync:state');
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, days);
}

/** A rating on each of the last `days` days before today, and no backup yet */
async function studiedOnPastDays(page: Page, days: number): Promise<void> {
  await page.evaluate(async (days) => {
    const name = (await indexedDB.databases()).find((d) => d.name?.startsWith('fluent-user-'))!.name!;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open(name);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const tx = db.transaction('reviews', 'readwrite');
    for (let i = 1; i <= days; i++) {
      const at = Date.now() - i * 86_400_000;
      const date = new Date(at);
      const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
        .map((n) => String(n).padStart(2, '0'))
        .join('-');
      tx.objectStore('reviews').add({
        cardId: 'en-past',
        grade: 3,
        at,
        day,
        before: null,
        early: false,
        durationMs: 3000
      });
    }
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, days);
}

test.describe('backup', () => {
  test('after two weeks of study without one, All done offers a backup, saves it in one tap and goes away (decision 0089)', async ({
    learner: { page }
  }) => {
    await downloadsInsteadOfSharing(page);
    // The account has not had this phone's progress for over a week: saving to it is off (decision 0114)
    await page.goto('/settings/account');
    await page.getByRole('switch', { name: 'Save automatically' }).click();
    await settingsSaved(page, { autoSync: false });
    await lastSavedDaysAgo(page, 8);
    await studiedOnPastDays(page, 13);
    await finishSession(page);
    const offer = page.locator('.offer', { hasText: 'Keep a copy of your progress' });
    await expect(offer).toBeVisible();
    await expect(offer).toContainText('You can keep a separate copy of your progress in a file.');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      offer.getByRole('button', { name: 'Save to file' }).click()
    ]);
    expect(download.suggestedFilename()).toMatch(/^fluent-backup-.*\.json$/);
    await expect(page.locator('.toast')).toHaveText('Backup file prepared.');
    await expect(offer).toHaveCount(0);
    await page.goto('/settings/account');
    await expect(page.locator('.row', { hasText: 'Last export' })).not.toContainText('Never');
  });

  async function restoreBetweenPhones(page: Page, browser: Browser, personal = false) {
    const email = uniqueEmail('backup');
    await downloadsInsteadOfSharing(page);
    await signIn(page, email);
    // This phone keeps its progress out of the account, so only the file can bring it to the other (decision 0114)
    await page.goto('/settings/account');
    await page.getByRole('switch', { name: 'Save automatically' }).click();
    await settingsSaved(page, { autoSync: false });
    // This card cannot be in a fresh phone's precomputed catalog plan.
    if (personal) await addExpression(page, 'plan ahead', 'Prepare in advance');
    await page.goto('/');
    if (personal) expect(await heroText(page)).toBe('plan ahead');
    await knewIt(page, 2);
    await expect(page.locator('button.count')).toHaveAttribute('aria-label', 'Today’s plan: 2 of 10 cards');
    const file = await saveBackup(page);

    const phone = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: 'en-US'
    });
    await fakeHumanCheck(phone);
    await quietPrompts(phone);
    const other = await phone.newPage();
    await signIn(other, email);
    await expect(other.locator('button.count')).toHaveAttribute('aria-label', 'Today’s plan: 0 of 10 cards');
    await other.goto('/settings/account');
    await other.setInputFiles('input[type=file]', file);
    const sheet = other.locator('dialog[open]');
    await expect(sheet).toContainText(
      `This backup holds 2 studied cards, 2 reviews and ${personal ? 1 : 0} of your expressions.`
    );
    await sheet.getByRole('button', { name: 'Restore' }).click();
    await expect(other.locator('.toast')).toContainText('Backup restored.');
    await other.goto('/');
    await expect(other.locator('button.count')).toHaveAttribute('aria-label', 'Today’s plan: 2 of 10 cards');
    await phone.close();
  }

  test(
    'a restored answer outside the second phone’s plan counts once (R207)',
    { tag: '@regression' },
    async ({ page, browser }) => restoreBetweenPhones(page, browser, true)
  );

  test(
    'a backup saved on one phone restores the history on another (R2)',
    { tag: ['@regression', '@C-SYNC-08'] },
    async ({ page, browser }) => {
      await restoreBetweenPhones(page, browser);
    }
  );

  test('restoring a backup saved before both switches went off keeps them off, and sends nothing until Save now (decision 0184)', async ({
    learner: { page }
  }) => {
    await downloadsInsteadOfSharing(page);
    await knewIt(page, 1);
    // Saved while Save automatically and usage statistics were on, as they are by default
    const file = await saveBackup(page);
    await page.getByRole('switch', { name: 'Save automatically' }).click();
    await page.goto('/settings/account');
    await page.getByRole('switch', { name: 'Share usage statistics' }).click();
    await settingsSaved(page, { autoSync: false, shareUsage: false });
    await page.goto('/');
    await knewIt(page, 1);

    const sent: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/api/v1/progress/sync') || r.url().includes('/api/v1/usage')) sent.push(r.url());
    });
    await page.goto('/settings/account');
    await page.setInputFiles('input[type=file]', file);
    const sheet = page.locator('dialog[open]');
    await expect(sheet).toContainText(
      'Saving to your account and usage statistics stay as you set them on this phone.'
    );
    await sheet.getByRole('button', { name: 'Restore' }).click();
    await expect(page.locator('.toast')).toContainText('Backup restored.');
    await expect(page.getByRole('switch', { name: 'Save automatically' })).not.toBeChecked();
    await page.reload();
    await expect(page.getByRole('switch', { name: 'Save automatically' })).not.toBeChecked();
    await page.goto('/settings/account');
    await expect(page.getByRole('switch', { name: 'Share usage statistics' })).not.toBeChecked();
    // Back to the app as after a while away: still nothing leaves the phone
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('online'));
    });
    await wait(3000);
    expect(sent).toEqual([]);
  });

  test('a backup from another account, or a file that is not a backup, is refused @C-SYNC-08', async ({
    page,
    browser
  }) => {
    await downloadsInsteadOfSharing(page);
    await signIn(page, uniqueEmail('backup-owner'));
    await knewIt(page, 1);
    const file = await saveBackup(page);

    const phone = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: 'en-US'
    });
    await fakeHumanCheck(phone);
    await quietPrompts(phone);
    const other = await phone.newPage();
    await signIn(other, uniqueEmail('someone-else'));
    await other.goto('/settings/account');
    await other.setInputFiles('input[type=file]', file);
    await expect(other.getByRole('alert')).toContainText('This backup belongs to another account.');
    const junk = join(mkdtempSync(join(tmpdir(), 'fluent-junk-')), 'notes.json');
    writeFileSync(junk, JSON.stringify({ hello: 'world' }));
    await wait(400);
    await other.setInputFiles('input[type=file]', junk);
    await expect(other.getByRole('alert')).toContainText('This file isn’t a Fluent backup.');
    await phone.close();
  });
});
