/// <reference types="svelte" />
/** Check the type people actually read, including every translated route the router can open (0317). */
import type { Locator, Page } from '@playwright/test';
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
  'sign-in-code': '/sign-in/code'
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
    listen: '/listen'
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
        await page.locator('article.card').waitFor();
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
        await page.goto(path);
        if (path === paths.study) await cardAtRest(page);
        if (path === paths.library) await page.locator('.entry').first().waitFor();
        if (path === paths.passkeys) {
          await makeKey.click();
          await page.locator('.rows li').waitFor();
        }
        if (path === paths.edit) await page.locator('#term').waitFor();
        await checkPhone(page, path, code);
      }
      // Listen again, on an expression: the last screen of the list above
      const play = page.getByRole('button', { name: labels.playList, exact: true });
      const english = page.getByRole('button', { name: labels.listenInEnglish, exact: true });
      await play.or(english).first().waitFor();
      if (await english.isVisible()) await english.click();
      await play.click();
      await page.locator('.skip').click();
      await page.locator('.hero').waitFor();
      await page.locator('.transport .main').click();
      await checkPhone(page, paths.listen, code);
    });
  });
}

// A note is 17 pt wherever it stands (0542): Account was 20 pt over the 17 pt of Downloads and Appearance, and the
// Today's plan and profile picture sheets were 20 pt over the 17 pt of Hide card and Sign out.
test('a note has one size, on a screen and in a sheet (R591)', async ({ learner: { page } }) => {
  // toHaveCSS looks the note up again on each try: a screen that replaces its text as it loads is not read half-way
  const is17 = (name: string, note: Locator) => expect(note, name).toHaveCSS('font-size', '17px');

  await page.goto('/settings/downloads');
  await is17('Downloads', page.locator('.screen p.caption').first());
  await page.goto('/settings/account');
  await is17('Account, progress', page.locator('.screen p.body').first());
  await is17('Account, backup', page.locator('.screen p.body').nth(1));
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Edit profile picture' }).click();
  await is17('Profile picture sheet', page.locator('dialog[open] .sheet-body').first());
  await page.goto('/');
  await cardAtRest(page);
  await page.locator('button.count').click();
  await is17('Today’s plan sheet', page.locator('dialog[open] .sheet-body').first());
  await page.goto('/');
  await cardAtRest(page);
  await page.getByRole('button', { name: 'Hide card' }).click();
  await is17('Hide card sheet', page.locator('dialog[open] .caption').first());
});

// Six screens have nothing to show yet, and each was built its own way: a headline of 34 pt over a bar title of 24 pt
// on Progress and Listen, 28 pt in Library, none on Reminders and Invitations, and a mark on only some of them.
test(
  'every screen with nothing to show has the same mark and a headline no larger than its title (R592)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    const barTitle = page.locator('.screen .bar h1.title').first();
    const seen: Record<string, string> = {};
    const read = async (name: string, titled: boolean) => {
      const state = page.locator('.screen .empty-state').first();
      await expect(state, name).toBeVisible();
      await expect(state.locator('.state-mark'), name + ' has its mark').toBeVisible();
      const size = await barTitle.evaluate((el) => getComputedStyle(el).fontSize);
      if (titled) {
        const title = state.locator('.empty-title');
        await expect(title, name + ' headline size').toHaveCSS('font-size', size);
        await expect(title, name + ' headline weight').toHaveCSS('font-weight', '700');
        seen[name] = await title.textContent().then((text) => text ?? '');
      } else {
        await expect(state.locator('.empty-title'), name + ' has no headline').toHaveCount(0);
        seen[name] = '';
      }
    };

    await page.goto('/progress');
    await read('Progress', true);
    await page.goto('/listen');
    await read('Listen', true);
    await page.goto('/settings/invitations');
    await read('Invitations', false);
    await page.goto('/library');
    await page.getByRole('radio', { name: 'Mine' }).click();
    await read('Library, Mine', true);
    await page.getByRole('searchbox').fill('zzzzqq');
    await read('Library, no result', true);

    // Reminders shows its state only on an iPhone that has not installed Fluent: home-screen.spec.ts looks at it too
    expect(Object.keys(seen)).toHaveLength(5);
  }
);

test('buttons stacked in a sheet or a screen are one height (R593)', async ({ learner: { page } }) => {
  const heights = (scope: string) =>
    page
      .locator(`${scope} :is(.btn-primary, .btn-secondary, .sheet-cancel)`)
      .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height)));

  await page.goto('/');
  await cardAtRest(page);
  await page.getByRole('button', { name: 'Hide card' }).click();
  await expect(page.locator('dialog[open] .sheet-cancel')).toBeVisible();
  expect(await heights('dialog[open]'), 'Hide card and Cancel').toEqual([60, 60]);

  // Show me and Go to Study, on Reminders, are looked at in home-screen.spec.ts: they show only on an iPhone
});

test('the space under a label is one space, before a paragraph or a smaller label (R594)', async ({
  learner: { page }
}) => {
  // From the bottom of the label (or of the line that holds it) to the top of what comes next, in CSS pixels
  const under = async (label: string, next: string) => {
    const gap = await page
      .locator(label)
      .first()
      .evaluate((el, selector) => {
        const after = document.querySelector(selector)!;
        return Math.round(after.getBoundingClientRect().top - el.getBoundingClientRect().bottom);
      }, next);
    return gap;
  };

  await page.goto('/settings/account');
  await expect(page.locator('.screen .group-title').first()).toBeVisible();
  expect(await under('.screen .group-title', '.screen p.body'), 'Account').toBe(8);
  await page.goto('/settings');
  await expect(page.locator('.screen .group-title').nth(1)).toBeVisible();
  expect(
    await under('.screen .group-title:nth-of-type(2)', '.screen .group-title:nth-of-type(2) + ul'),
    'Settings'
  ).toBe(8);
  await page.goto('/settings/downloads');
  await expect(page.locator('.screen .summary').first()).toBeVisible();
  expect(await under('.screen .summary', '.screen p.caption'), 'Downloads').toBe(8);
  await page.goto('/settings/study');
  await expect(page.locator('.screen h3.sub').first()).toBeVisible();
  expect(await under('.screen .group-title:has(+ h3.sub)', '.screen h3.sub'), 'Study settings').toBe(8);
});
