/** Offline use and the learner's own data (requirements: Offline, updates and data; decision 0002). */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import {
  fakeHumanCheck,
  heroText,
  quietPrompts,
  offlineReady,
  runFromAfternoon,
  signIn,
  swipeCard,
  uniqueEmail,
  wait
} from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

/** Phones that can share files open the share sheet instead of downloading; tests take the download path. */
async function downloadsInsteadOfSharing(page: Page): Promise<void> {
  await page.context().addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'canShare', { value: undefined, configurable: true });
  });
}

/** Rates the next n cards Knew it */
async function knewIt(page: Page, n: number): Promise<void> {
  for (let i = 0; i < n; i++) {
    await page.click('button.show');
    await swipeCard(page, 260, 0);
  }
}

/**
 * Learns the first n new cards for today. Knew it on a new card starts a 10-minute learning step; ten minutes later
 * the step comes first in the queue, and Knew it again ends it until another day.
 */
async function learnCards(page: Page, n: number): Promise<void> {
  await runFromAfternoon(page); // a learning step started near midnight would be due tomorrow
  await page.waitForSelector('article.card .hero');
  await knewIt(page, n);
  await page.clock.fastForward('11:00');
  await page.reload();
  await page.waitForSelector('article.card .hero');
  await knewIt(page, n);
}

async function saveBackup(page: Page): Promise<string> {
  await page.goto('/settings/account');
  await expect(page.locator('.last .value')).toHaveText('Never');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save backup' }).click()
  ]);
  expect(download.suggestedFilename()).toMatch(/^fluent-backup-.*\.json$/);
  const path = join(mkdtempSync(join(tmpdir(), 'fluent-backup-')), download.suggestedFilename());
  await download.saveAs(path);
  await expect(page.locator('.last .value')).not.toHaveText('Never');
  return path;
}

test.describe('offline', () => {
  test('after the first sign-in, Fluent opens, studies and browses with no network @smoke', async ({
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
    await page.click('button.show');
    await page.keyboard.press('2');
    await expect.poll(() => heroText(page)).not.toBe(term);
    await page.goto('/library');
    await expect(page.locator('.entry').first()).toBeVisible();
    await page.goto('/progress');
    await expect(page.locator('.metric', { hasText: 'Reviews' })).toBeVisible();
    await context.setOffline(false);
  });

  test('signing in needs a connection and says so', async ({ page, context }) => {
    await page.goto('/sign-in');
    await expect(page.locator('#email')).toBeVisible();
    await context.setOffline(true);
    await page.fill('#email', uniqueEmail('offline'));
    await page.click('button[type=submit]');
    await expect(page.getByRole('alert')).toHaveText('Connect to the internet to sign in.');
    await context.setOffline(false);
  });
});

test.describe('backup', () => {
  test(
    'a backup saved on one phone restores the history on another (R2)',
    { tag: '@regression' },
    async ({ page, browser }) => {
      const email = uniqueEmail('backup');
      await downloadsInsteadOfSharing(page);
      await signIn(page, email);
      await learnCards(page, 2);
      await expect(page.locator('.count span')).toHaveText('2 / 10');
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
      await expect(other.locator('.count span')).toHaveText('0 / 10');
      await other.goto('/settings/account');
      await other.setInputFiles('input[type=file]', file);
      const sheet = other.locator('dialog[open]');
      await expect(sheet).toContainText('This backup holds 2 studied cards, 4 reviews and 0 of your expressions.');
      await sheet.getByRole('button', { name: 'Restore' }).click();
      await expect(other.locator('.toast')).toContainText('Backup restored.');
      await other.goto('/');
      await expect(other.locator('.count span')).toHaveText('2 / 10');
      await phone.close();
    }
  );

  test('a backup from another account, or a file that is not a backup, is refused', async ({ page, browser }) => {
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
    await expect(other.locator('.toast')).toContainText('This backup belongs to another account.');
    const junk = join(mkdtempSync(join(tmpdir(), 'fluent-junk-')), 'notes.json');
    writeFileSync(junk, JSON.stringify({ hello: 'world' }));
    await wait(400);
    await other.setInputFiles('input[type=file]', junk);
    await expect(other.locator('.toast')).toContainText('This file isn’t a valid Fluent backup.');
    await phone.close();
  });
});
