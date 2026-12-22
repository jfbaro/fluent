/// <reference types="svelte" />
/** Check the type people actually read, including every translated route the router can open (0317). */
import type { Page } from '@playwright/test';
import type { RouteName } from '../../apps/learner/src/lib/router.svelte.ts';
import { en } from '../../apps/learner/src/lib/i18n/strings.ts';
import fr from '../../apps/learner/src/lib/i18n/strings-fr.ts';
import es from '../../apps/learner/src/lib/i18n/strings-es.ts';
import pt from '../../apps/learner/src/lib/i18n/strings-pt-br.ts';
import {
  LANGUAGES,
  addExpression,
  cardAtRest,
  codeCount,
  nextCode,
  screenSettled,
  settled,
  uniqueEmail,
  useInterface
} from '../support/fluent.ts';
import { NAMED, passkeyPhone } from '../support/passkey.ts';
import { recordedCards, saveMisses } from '../support/listen.ts';
import { brokenWords, textIssues } from '../support/typography.ts';
import { screenLoaded } from '../support/screen-loaded.ts';
import { expect, test } from './fixtures.ts';

const guest = {
  welcome: '/welcome',
  'sign-in-google': '/sign-in/google',
  'sign-in': '/sign-in',
  'sign-in-email': '/sign-in/email',
  'sign-in-code': '/sign-in/code',
  'your-way': '/your-way'
};

function signedIn(edit: string) {
  return {
    study: '/',
    library: '/library',
    add: '/library/new',
    expression: '/library/en-311c5eb23803473d',
    edit,
    progress: '/progress',
    settings: '/settings',
    pronunciation: '/settings/pronunciation',
    downloads: '/settings/downloads',
    account: '/settings/account',
    passkeys: '/settings/passkeys',
    appearance: '/settings/appearance',
    interface: '/settings/interface',
    explanations: '/settings/explanations',
    'new-cards': '/settings/new-cards',
    topics: '/settings/topics',
    'swipe-guide': '/settings/swipe-guide',
    'settings-study': '/settings/study',
    invitations: '/settings/invitations',
    about: '/settings/about',
    'report-issue': '/settings/report-issue',
    reminders: '/settings/reminders',
    'settings-listen': '/settings/listen',
    listen: '/listen',
    'listen-player': '/listen/player'
  } satisfies Record<Exclude<RouteName, keyof typeof guest>, string>;
}

async function checkPhone(page: Page, path: string, language: string) {
  await test.step(path, async () => {
    await page.locator('.screen').first().waitFor();
    await screenSettled(page);
    await screenLoaded(page);
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    expect(new URL(page.url()).pathname).toBe(path);
    await page.evaluate(() => document.fonts.ready.then(() => {}));
    for (const factor of [1, 3]) {
      await page.evaluate((n) => (document.documentElement.style.fontSize = n * 100 + '%'), factor);
      await settled(page);
      const issues = [...(await brokenWords(page)), ...(await textIssues(page))];
      expect.soft(issues, language + ' ' + path + ' at ' + factor * 100 + '%').toEqual([]);
    }
    await page.evaluate(() => document.documentElement.style.removeProperty('font-size'));
  });
}

for (const [name, code] of LANGUAGES) {
  test.describe('reading in ' + name, () => {
    // By name and with passkeys, so their row, their screen and their way in are read too (0534)
    test.use({ baseURL: NAMED, viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' });
    test.beforeEach(async ({ page, browserName }) => void (await passkeyPhone(page, browserName)));
    test.describe('first visit', () => {
      test.use({ locale: code, languages: [code] });
      test('all first-visit screens keep words whole and on the type scale', async ({ page }) => {
        for (const path of [guest.welcome, guest['sign-in-google'], guest['sign-in'], guest['sign-in-email']]) {
          await page.goto(path);
          if (path === guest['sign-in-google']) await page.locator('h1').waitFor();
          await checkPhone(page, path, code);
        }
        const address = uniqueEmail('read');
        const seen = codeCount(address);
        await page.locator('#email').fill(address);
        await page.locator('button[type=submit]').click();
        await page.locator('.hidden-input').waitFor({ state: 'attached' });
        const otp = await nextCode(address, seen);
        await checkPhone(page, guest['sign-in-code'], code);
        await page.locator('.hidden-input').fill(otp);
        await page.locator('.your-way').waitFor();
        await checkPhone(page, guest['your-way'], code);
      });
    });
    test('every signed-in screen keeps words whole and on the type scale', async ({ learner: { page } }) => {
      await addExpression(page, 'set a course', 'Decide how to proceed.');
      const paths = signedIn(new URL(page.url()).pathname + '/edit');
      await saveMisses(page, await recordedCards(page));
      if (code !== 'en') await useInterface(page, name, code);
      const labels = { en, 'pt-BR': pt, es, fr }[code];
      const makeKey = page.getByRole('button', { name: labels.createPasskey, exact: true });
      for (const path of Object.values(paths)) {
        if (path === paths['listen-player']) {
          const play = page.getByRole('button', { name: labels.playMyList, exact: true });
          const english = page.getByRole('button', { name: labels.listenInEnglish, exact: true });
          await play.or(english).first().waitFor();
          if (await english.isVisible()) await english.click();
          await play.click();
          await page.locator('.skip').click();
          await page.locator('.hero').waitFor();
          await page.locator('.transport .main').click();
        } else await page.goto(path);
        if (path === paths.study) await cardAtRest(page);
        if (path === paths.library) await page.locator('.entry').first().waitFor();
        if (path === paths.passkeys) {
          await makeKey.click();
          await page.locator('.rows li').waitFor();
        }
        if (path === paths.edit) await page.locator('#term').waitFor();
        await checkPhone(page, path, code);
      }
    });
  });
}
