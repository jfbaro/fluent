/** Settings (requirements: Settings, Scheduling): every choice applies at once and survives a relaunch. */
import type { Page } from '@playwright/test';
import { en } from '../../apps/learner/src/lib/i18n/strings.ts';
import fr from '../../apps/learner/src/lib/i18n/strings-fr.ts';
import {
  LANGUAGES,
  gradeCatalog,
  keepLibraryForDownload,
  offlineReady,
  cardAtRest,
  screenSettled,
  settingsSaved,
  settled,
  showMeaning,
  linesIn,
  shownLines,
  signIn,
  todaysPlan,
  uniqueEmail,
  useInterface,
  wait,
  type Graded
} from '../support/fluent.ts';
import { splitWords } from '../support/typography.ts';
import { expect, test } from './fixtures.ts';

test(
  'Study skips the settings pages and Account still opens offline (R428)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await offlineReady(page);
    await page.context().setOffline(true);
    const loadedSettings = () =>
      page.evaluate(() =>
        performance.getEntriesByType('resource').some((r) => r.name.includes('/assets/settings-pages-'))
      );
    await page.goto('/');
    await cardAtRest(page);
    expect(await loadedSettings()).toBe(false);
    await page.goto('/settings/account');
    await expect(page.getByRole('switch', { name: 'Share usage statistics' })).toBeVisible();
    expect(await loadedSettings()).toBe(true);
  }
);

/** Chooses an option and waits until it is written, so the reload or navigation that follows keeps it */
async function choose(page: Page, path: string, option: string, saved: Record<string, unknown>): Promise<void> {
  await page.goto(path);
  await page.getByRole('radio', { name: option, exact: true }).click();
  await expect(page.getByRole('radio', { name: option, exact: true })).toHaveAttribute('aria-checked', 'true');
  await settingsSaved(page, saved);
}

/** The colour the browser bar takes: the theme-color tag whose media query matches now (or has none) */
async function barColour(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const tag = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].find(
      (m) => !m.media || matchMedia(m.media).matches
    );
    return tag?.content ?? null;
  });
}

test(
  'Appearance: Automatic follows the phone, the browser bar included, as it changes (R136)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/settings/appearance');
    await expect(page.getByRole('radio', { name: 'Automatic', exact: true })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByText('Automatic follows your phone’s appearance.')).toBeVisible();
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.+/);
    const day = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(await barColour(page)).toBe('#eef0f5');
    // The phone goes dark while Fluent is open: the page and the bar follow, with no reload
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe(day);
    expect(await barColour(page)).toBe('#0b0b10');
    // Day chosen on a dark phone wins over the phone, bar included
    await page.getByRole('radio', { name: 'Day', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'day');
    expect(await barColour(page)).toBe('#eef0f5');
    // Back to Automatic: the phone decides again
    await page.getByRole('radio', { name: 'Automatic', exact: true }).click();
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.+/);
    expect(await barColour(page)).toBe('#0b0b10');
    await page.emulateMedia({ colorScheme: 'light' });
    expect(await barColour(page)).toBe('#eef0f5');
  }
);

test(
  'Appearance: Automatic never reads the clock, only the phone (decision 0126) (R377)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    // Page load can precede the catalog and Settings. Keep both the initial and the rendered colours.
    const checkSettings = async (body: string, bar: string) => {
      expect(await background()).toBe(body);
      expect(await barColour(page)).toBe(bar);
      await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
      expect(await background()).toBe(body);
      expect(await barColour(page)).toBe(bar);
    };
    // 9 in the evening on a phone in light mode is still Day; noon on a phone in dark mode is already Night
    await page.clock.install({ time: new Date('2026-12-18T21:00:00') });
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/settings');
    await checkSettings('rgb(238, 240, 245)', '#eef0f5');
    await page.clock.setFixedTime(new Date('2026-12-18T12:00:00'));
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/settings');
    await checkSettings('rgb(11, 11, 16)', '#0b0b10');
  }
);

test('Appearance: when the phone changes while Fluent is open, every screen looks as if it had been opened that way (decision 0126)', async ({
  learner: { page }
}) => {
  await cardAtRest(page);
  for (const path of ['/', '/library', '/progress', '/settings', '/settings/appearance']) {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto(path);
    await screenSettled(page);
    await page.emulateMedia({ colorScheme: 'dark' });
    await wait(800);
    const changedLive = await page.screenshot();
    await page.goto(path);
    await screenSettled(page);
    await wait(800);
    // Nothing keeps the colours it had: a surface, a line or a shadow left in Day would show as a difference
    expect(changedLive.equals(await page.screenshot()), `${path} after the phone went dark`).toBe(true);
  }
});

test('Appearance: the admin console follows the phone as it changes, bar included (decision 0126)', async ({
  admin: { page }
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/admin/#overview');
  await page.reload();
  await page.waitForSelector('.main .panel');
  const look = () =>
    page.evaluate(() => ({
      background: getComputedStyle(document.body).backgroundColor,
      scheme: getComputedStyle(document.documentElement).colorScheme
    }));
  expect(await look()).toEqual({ background: 'rgb(238, 240, 245)', scheme: 'light' });
  expect(await barColour(page)).toBe('#eef0f5');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(look).toEqual({ background: 'rgb(11, 11, 16)', scheme: 'dark' });
  expect(await barColour(page)).toBe('#0b0b10');
});

test(
  'Appearance: Day and Night apply at once and are kept (R499)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await choose(page, '/settings/appearance', 'Night', { appearance: 'night' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
    const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
    // The reloaded app has started before the next navigation, or Safari fails its loads under way as a boot (R499)
    await page.waitForSelector('.screen');
    await choose(page, '/settings/appearance', 'Day', { appearance: 'day' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'day');
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe(background);
  }
);

test(
  'a choice reloaded at once is still there: the page can go away before the database write lands (R15)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    for (const n of ['20', '5', '30']) {
      await page.goto('/settings/new-cards');
      await page.getByRole('radio', { name: n, exact: true }).click();
      await page.reload(); // no wait: a learner can close the app right after tapping
      await page.waitForSelector('.screen'); // the reloaded app has started, so the next navigation cuts nothing short
      await page.goto('/settings/new-cards');
      await expect(page.getByRole('radio', { name: n, exact: true })).toHaveAttribute('aria-checked', 'true');
    }
  }
);

test('Interface language changes every label, and the device language is the default @smoke', async ({
  learner: { page }
}) => {
  await page.goto('/settings');
  await expect(page.locator('.title')).toHaveText('Settings');
  await choose(page, '/settings/interface', 'Português', { interface: 'pt-BR' });
  await page.goto('/settings');
  await expect(page.locator('.title')).toHaveText('Ajustes');
  await expect(page.getByText('Aprendizado')).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Ver significado' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Ver significado' })).toBeVisible();
});

/** Every text the page ever shows, from its first paint, so a screen that showed English for a moment is caught */
async function recordTexts(page: Page): Promise<() => Promise<string>> {
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { seenTexts: string[] }).seenTexts = seen;
    new MutationObserver(() => seen.push(document.body?.innerText ?? '')).observe(document, {
      childList: true,
      subtree: true,
      characterData: true
    });
  });
  return () => page.evaluate(() => (window as unknown as { seenTexts: string[] }).seenTexts.join('\n'));
}

test('Fluent opens in its interface language from the first screen, never in English first, and loads only that language’s copy (decision 0083)', async ({
  browser,
  learner: { page }
}) => {
  // Someone new on a French phone: the welcome is in French from its first paint
  const context = await browser.newContext({ locale: 'fr-FR' });
  // A slow copy shows the wait: the page stays on its splash rather than showing English while it loads
  await context.route('**/assets/strings-*', async (route) => {
    await wait(800);
    await route.continue();
  });
  const welcome = await context.newPage();
  const copies: string[] = [];
  welcome.on('request', (r) => {
    const name = /\/assets\/(strings-[a-z-]+)-/.exec(r.url())?.[1];
    if (name) copies.push(name);
  });
  const shownOnWelcome = await recordTexts(welcome);
  await welcome.goto('/');
  if (!fr.welcomeTitle || !fr.welcomeBody) throw new Error('French Welcome copy is missing');
  await expect(welcome.getByRole('heading', { name: fr.welcomeTitle, exact: true })).toBeVisible();
  await expect(welcome.getByText(fr.welcomeBody, { exact: true })).toBeVisible();
  await expect(welcome.locator('html')).toHaveAttribute('lang', 'fr');
  const firstPaints = await shownOnWelcome();
  expect(firstPaints).not.toContain(en.welcomeTitle);
  expect(firstPaints).not.toContain(en.welcomeBody);
  expect(copies, 'only the French copy').toEqual(['strings-fr']);
  await context.close();

  // A learner who chose Portuguese on an English phone: the first card after a relaunch is in Portuguese at once
  await choose(page, '/settings/interface', 'Português', { interface: 'pt-BR' });
  const shownOnCard = await recordTexts(page);
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Ver significado' })).toBeVisible();
  expect(await shownOnCard()).not.toContain('Show meaning');
});

/** Opens the first expression of the Library on its own page */
async function firstExpression(page: Page): Promise<void> {
  await page.goto('/library');
  await page.locator('.entry').first().click();
  await page.waitForURL(/\/library\/en-/);
  await expect(page.locator('.meaning').first()).not.toBeEmpty();
}

test('Explanations: the meaning in another language, and Translation assistance in a third (decision 0118)', async ({
  learner: { page }
}) => {
  await showMeaning(page);
  const english = (await page.locator('article.card .meaning').textContent())!.trim();
  await page.goto('/settings/explanations');
  await page.getByRole('radiogroup', { name: 'Meaning language' }).getByRole('radio', { name: 'Português' }).click();
  await page.getByRole('switch', { name: 'Translation assistance' }).click();
  await page.getByRole('radiogroup', { name: 'Translate to' }).getByRole('radio', { name: 'Español' }).click();
  await settingsSaved(page, { explanations: 'pt-BR', translateTo: 'es', translateToChosen: true });
  await page.goto('/');
  await showMeaning(page);
  const meaning = page.locator('article.card .meaning');
  await expect(meaning).toHaveAttribute('lang', 'pt-BR');
  await expect(meaning).not.toHaveText(english);
  await expect(page.locator('article.card .example')).toHaveAttribute('lang', 'en');
  await page.getByRole('button', { name: 'Translate', exact: true }).click();
  await settled(page);
  expect(await shownLines(page)).toEqual(linesIn('es'));
});

test('In English, Translation assistance starts off, also on a phone that lists Portuguese; once on it is kept, and off again takes Translate away (decision 0118)', async ({
  learner: { page }
}) => {
  await page.goto('/settings/explanations');
  const assistance = page.getByRole('switch', { name: 'Translation assistance' });
  const translateTo = page.getByRole('radiogroup', { name: 'Translate to' });
  await expect(assistance).toHaveAttribute('aria-checked', 'false');
  await expect(translateTo).toHaveCount(0);
  await page.goto('/');
  await showMeaning(page);
  await expect(page.getByRole('button', { name: 'Translate' })).toHaveCount(0);
  await firstExpression(page);
  await expect(page.locator('.translation[lang]')).toHaveCount(0);

  // On: the phone's Portuguese first, and Spanish to pick instead; no French and no Don't translate
  await page.goto('/settings/explanations');
  await assistance.click();
  await expect(translateTo.getByRole('radio')).toHaveText(['Português', 'Español']);
  await expect(translateTo.getByRole('radio', { name: 'Português' })).toHaveAttribute('aria-checked', 'true');
  await translateTo.getByRole('radio', { name: 'Español' }).click();
  await settingsSaved(page, { translateTo: 'es', translateToChosen: true });
  // Kept when Fluent opens again
  await page.reload();
  await expect(assistance).toHaveAttribute('aria-checked', 'true');
  await expect(translateTo.getByRole('radio', { name: 'Español' })).toHaveAttribute('aria-checked', 'true');
  await page.goto('/');
  await showMeaning(page);
  await expect(page.getByRole('button', { name: 'Translate', exact: true })).toBeVisible();
  await firstExpression(page);
  await expect(page.locator('.translation[lang] .lang')).toHaveText('Español');

  // Off: no Translate anywhere; on again, Spanish is still the pick
  await page.goto('/settings/explanations');
  await assistance.click();
  await expect(translateTo).toHaveCount(0);
  await settingsSaved(page, { translateTo: 'es', translateToChosen: false });
  await page.goto('/');
  await showMeaning(page);
  await expect(page.getByRole('button', { name: 'Translate' })).toHaveCount(0);
  await firstExpression(page);
  await expect(page.locator('.translation[lang]')).toHaveCount(0);
  await page.goto('/settings/explanations');
  await assistance.click();
  await expect(translateTo.getByRole('radio', { name: 'Español' })).toHaveAttribute('aria-checked', 'true');
  await settingsSaved(page, { translateTo: 'es', translateToChosen: true });
});

test('In Portuguese, Spanish and French, Translate follows the learner’s language as before: no switch, a list with Don’t translate, and the translation under the English (decision 0093)', async ({
  learner: { page }
}) => {
  await cardAtRest(page);
  for (const [name, code, list, translate, hide, off] of [
    ['Português', 'pt-BR', 'Traduzir para', 'Traduzir', 'Ocultar tradução', 'Não traduzir'],
    ['Español', 'es', 'Traducir a', 'Traducir', 'Ocultar traducción', 'No traducir'],
    ['Français', 'fr', 'Traduire en', 'Traduire', 'Masquer la traduction', 'Ne pas traduire']
  ] as const) {
    await useInterface(page, name, code);
    await page.goto('/settings/explanations');
    await expect(page.getByRole('switch'), name).toHaveCount(0);
    const group = page.getByRole('radiogroup', { name: list });
    await expect(group.getByRole('radio', { name, exact: true })).toHaveAttribute('aria-checked', 'true');
    await expect(group.getByRole('radio', { name: off })).toHaveAttribute('aria-checked', 'false');
    await page.goto('/');
    await showMeaning(page);
    await page.getByRole('button', { name: translate, exact: true }).click();
    await expect(page.locator('.translation .lang')).toHaveText(name);
    await expect(page.locator('.translation .tr').first()).not.toHaveText('…');
    await expect(page.getByRole('button', { name: hide })).toHaveAttribute('aria-expanded', 'true');
    // The English stays where it was, above the translation
    expect(await shownLines(page), name).toEqual(linesIn('en'));
  }
});

test.describe('Translate on a phone that speaks only English (decisions 0093 and 0118)', () => {
  test.use({ languages: ['en-US'] });

  /** Saves Translate to as Fluent kept it before decision 0093, with no word on whether it was picked, and reopens */
  async function savedBefore0093(page: Page, translateTo: string): Promise<void> {
    await page.evaluate(async (translateTo) => {
      const name = (await indexedDB.databases()).map((d) => d.name ?? '').find((n) => n.startsWith('fluent-user-'))!;
      await new Promise<void>((resolve, reject) => {
        const open = indexedDB.open(name);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction('meta', 'readwrite');
          const meta = tx.objectStore('meta');
          const read = meta.get('settings');
          read.onsuccess = () => {
            const { translateToChosen: _, ...saved } = (read.result ?? {}) as Record<string, unknown>;
            meta.put({ ...saved, translateTo }, 'settings');
          };
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      });
    }, translateTo);
    await page.reload();
    await page.waitForSelector('article.card');
  }

  test('the card has no Translate until Translation assistance is on, which starts in Portuguese', async ({
    learner: { page }
  }) => {
    await showMeaning(page);
    await expect(page.getByRole('button', { name: 'Translate' })).toHaveCount(0);
    await page.goto('/settings/explanations');
    await page.getByRole('switch', { name: 'Translation assistance' }).click();
    await settingsSaved(page, { translateTo: 'pt-BR', translateToChosen: true });
    await page.goto('/');
    await showMeaning(page);
    await page.getByRole('button', { name: 'Translate', exact: true }).click();
    await settled(page);
    expect(await shownLines(page)).toEqual(linesIn('pt-BR'));
  });

  test('Portuguese saved only because the phone spoke none of the three goes; a language the learner picked stays', async ({
    learner: { page }
  }) => {
    await savedBefore0093(page, 'pt-BR');
    await showMeaning(page);
    await expect(page.getByRole('button', { name: 'Translate' })).toHaveCount(0);

    await savedBefore0093(page, 'es');
    await showMeaning(page);
    await page.getByRole('button', { name: 'Translate', exact: true }).click();
    await settled(page);
    expect(await shownLines(page)).toEqual(linesIn('es'));
  });
});

test('Pronunciation: speed is kept, no accent is offered before UK recordings exist, and the preview plays (decision 0105)', async ({
  learner: { page }
}) => {
  await page.goto('/settings/pronunciation');
  await page.getByRole('radio', { name: '0.75×' }).click();
  await settingsSaved(page, { speed: 0.75 });
  await page.reload();
  await expect(page.getByRole('radio', { name: '0.75×' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('heading', { name: 'Preferred accent' })).toHaveCount(0);
  await expect(page.getByRole('radio', { name: 'UK' })).toHaveCount(0);
  await expect(page.getByRole('radio', { name: 'US' })).toHaveCount(0);
  await expect(page.locator('.preview')).not.toBeEmpty();
  await page.goto('/settings');
  await expect(page.locator('.row', { hasText: 'Pronunciation' }).locator('.value')).toHaveText('US · 0.75×');
});

test(
  'a learner who chose UK before still hears US, and Settings shows the accent that plays (R22)',
  {
    tag: '@regression'
  },
  async ({ learner: { page } }) => {
    // UK can no longer be chosen (decision 0105); a choice saved before then is still on the phone.
    await page.evaluate(async () => {
      const name = (await indexedDB.databases()).map((d) => d.name ?? '').find((n) => n.startsWith('fluent-user-'))!;
      await new Promise<void>((resolve, reject) => {
        const open = indexedDB.open(name);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction('meta', 'readwrite');
          const meta = tx.objectStore('meta');
          const read = meta.get('settings');
          read.onsuccess = () => meta.put({ ...((read.result ?? {}) as object), accent: 'uk' }, 'settings');
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      });
    });
    await page.reload();
    // The old preference already exists on disk. Opening another page before the card cancels WebKit's catalog read.
    await cardAtRest(page);
    await settingsSaved(page, { accent: 'uk' });
    await page.goto('/settings/pronunciation');
    await expect(page.getByRole('radio', { name: 'UK' })).toHaveCount(0);
    await expect(page.locator('.accent-label').first()).toHaveText('US');
    await page.goto('/settings');
    await expect(page.locator('.row', { hasText: 'Pronunciation' }).locator('.value')).toHaveText('US · 1×');
  }
);

test(
  'checking for updates offline says so instead of “up to date” (R23)',
  { tag: ['@regression', '@C-UPDATES-10'] },
  async ({ learner: { page } }) => {
    // The phone is ready offline first, as after any first sign-in; then only the check itself meets no network.
    await offlineReady(page);
    await page.goto('/settings/about');
    await page.context().setOffline(true);
    await page.getByRole('button', { name: 'Check for updates' }).click();
    await expect(page.locator('.screen [role="status"]')).toContainText('offline');
    await expect(page.locator('.screen [role="status"]')).not.toContainText('up to date');
    await page.context().setOffline(false);
  }
);

test('Study: retention and maximum interval are kept; About Fluent: update check and version are shown', async ({
  learner: { page }
}) => {
  // A check during the first setup answers once setup is done, which can take longer than a test waits in CI.
  await offlineReady(page);
  await page.goto('/settings/study');
  await page.getByRole('radio', { name: '95%' }).click();
  await page.getByRole('radio', { name: '180 days' }).click();
  await settingsSaved(page, { retention: 0.95, maxInterval: 180 });
  await page.reload();
  await expect(page.getByRole('radio', { name: '95%' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('radio', { name: '180 days' })).toHaveAttribute('aria-checked', 'true');
  await page.goto('/settings/about');
  await page.getByRole('button', { name: 'Check for updates' }).click();
  await expect(page.locator('.screen [role="status"]')).toContainText(/Fluent is up to date\.|An update is ready/);
  await expect(page.locator('.row', { hasText: 'Version' }).locator('.value')).toHaveText(/^\d+\s· [0-9a-f]{8}$/);
  await expect(
    page.getByText(/Storage protected from automatic clearing|The browser may clear storage when space is low/)
  ).toBeVisible();
});

test('Settings lists every section with its current value @smoke', async ({ learner: { page } }) => {
  await page.goto('/settings');
  for (const [label, value] of [
    ['Study', '10 new a day'],
    ['Explanations', 'English'],
    ['Pronunciation', 'US · 1×']
  ] as const) {
    await expect(page.locator('.row', { hasText: label }).first().locator('.value')).toHaveText(value);
  }
  for (const link of ['Appearance & language', 'Reminders', 'Offline downloads', 'About Fluent'])
    await expect(page.locator('.row', { hasText: link }).first()).toBeVisible();
  // The account comes first, and no switch stands among the rows (decision 0145)
  await expect(page.locator('.account')).toContainText('Progress');
  await expect(page.getByRole('switch')).toHaveCount(0);
});

test(
  'every switch and choice is inside the screen of its subject, and Advanced is gone (0145) (R315)',
  { tag: '@regression' },
  async ({ page }) => {
    // The mobile data switch shows only while the library is unfinished
    await keepLibraryForDownload(page);
    await signIn(page, uniqueEmail('settings-subjects'));
    await page.goto('/settings');
    await expect(page.getByRole('button', { name: 'Advanced' })).toHaveCount(0);
    await page.locator('.row', { hasText: 'Study' }).first().click();
    await expect(page).toHaveURL(/\/settings\/study$/);
    await expect(page.getByRole('switch', { name: 'Confirm before hiding' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('switch', { name: 'Show what each swipe did' })).toBeVisible();
    await expect(page.getByRole('radiogroup', { name: 'Desired retention' })).toBeVisible();
    await expect(page.getByRole('radiogroup', { name: 'Maximum interval' })).toBeVisible();
    await expect(page.locator('.row', { hasText: 'Swipe guide' })).toBeVisible();
    await page.goto('/settings/downloads');
    await expect(page.getByRole('switch', { name: 'Download on mobile data' })).toBeVisible();
    await page.goto('/settings/account');
    await expect(page.getByRole('switch', { name: 'Share usage statistics' })).toBeVisible();
    await page.goto('/settings/about');
    await expect(page.getByRole('button', { name: 'Check for updates' })).toBeVisible();
    await page.goto('/settings/appearance');
    await expect(page.getByRole('radio', { name: 'Night' })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Device language' })).toBeVisible();
    await page.goto('/settings/interface');
    await expect(page.getByRole('radio', { name: 'Night' })).toBeVisible();
  }
);

test('the last line of Settings says Fluent is open source and links to its code on GitHub, outside the app', async ({
  learner: { page }
}) => {
  await page.goto('/settings');
  const link = page.getByRole('link', { name: 'Open source on GitHub' });
  await link.scrollIntoViewIfNeeded();
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('href', 'https://github.com/jfbaro/fluent');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  const box = (await link.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
});

test.describe('Topics (decision 0082)', () => {
  // The catalog is graded on its way to the page, which Safari allows only without the service worker
  test.use({ serviceWorkers: 'block' });

  test('turning topics off keeps their cards out of new cards, and General always stays on (0451) @C-STUDY-16', async ({
    page,
    context
  }) => {
    const graded = new Map<string, Graded>();
    await gradeCatalog(context, graded);
    await signIn(page, uniqueEmail('topics'));
    await page.goto('/settings/study');
    const row = page.getByRole('button', { name: /^Topics/ });
    await expect(row).toContainText('3 of 4');
    await row.click();
    await page.waitForURL('**/settings/topics');
    const general = page.getByRole('switch', { name: 'Business communication' });
    const operations = page.getByRole('switch', { name: 'Supply chain & operations' });
    const legal = page.getByRole('switch', { name: 'Contracts and legal matters' });
    const basic = page.getByRole('switch', { name: 'Basic expressions' });
    for (const topic of [general, operations, legal]) await expect(topic).toHaveAttribute('aria-checked', 'true');
    // Basic is the one choice that starts off (decision 0485)
    await expect(basic).toHaveAttribute('aria-checked', 'false');
    await expect(basic).toBeEnabled();
    await expect(
      page
        .locator('li.row', { has: basic })
        .getByText('Off to start: everyday expressions most professionals already use.')
    ).toBeVisible();
    await expect(
      page.getByText(
        'These topics shape your daily plan and what plays after missed expressions in Listen. Your reviews stay the same. Extra rounds can use other topics when these run out.'
      )
    ).toBeVisible();
    // General cannot go off, and says why beside it instead of looking stuck (decision 0191)
    await expect(general, 'General always stays on').toBeDisabled();
    await expect(
      page.locator('li.row', { has: general }).getByText('Always on: useful to every executive.')
    ).toBeVisible();
    await expect(page.getByText('Always on: useful to every executive.')).toHaveCount(1);
    await operations.click();
    await legal.click();
    await expect(operations).toHaveAttribute('aria-checked', 'false');
    await expect(legal).toHaveAttribute('aria-checked', 'false');
    await expect(general).toHaveAttribute('aria-checked', 'true');
    await settingsSaved(page, { topics: ['general'] });

    // Only General's cards are new now
    await expect
      .poll(async () => (await todaysPlan(page)).map((id) => graded.get(id)?.k ?? 0))
      .toEqual(Array(10).fill(0));

    await page.goto('/settings/study');
    await expect(row).toContainText('1 of 4');

    // Basic switches on after the topics and is kept (decision 0485)
    await row.click();
    await page.waitForURL('**/settings/topics');
    await expect(basic).toHaveAttribute('aria-checked', 'false');
    await basic.click();
    await expect(basic).toHaveAttribute('aria-checked', 'true');
    await settingsSaved(page, { topics: ['general', 'basic'] });
    await page.reload();
    await expect(basic).toHaveAttribute('aria-checked', 'true');
    await expect(general).toHaveAttribute('aria-checked', 'true');
  });
});

test('initials can be changed and cleared offline on just this phone', async ({ learner: { page, email } }) => {
  await offlineReady(page);
  await page.context().setOffline(true);
  await page.goto('/settings');
  const avatar = page.getByRole('button', { name: 'Edit profile picture' });
  const input = page.locator('#initials');
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await expect(avatar).toHaveText(email.charAt(0).toUpperCase());
  await avatar.click();
  await input.fill('1!');
  await expect(save).toBeDisabled();
  await input.fill('éa');
  await save.click();
  await expect(avatar).toHaveText('ÉA');
  await page.reload();
  await expect(avatar).toHaveText('ÉA');
  await avatar.click();
  await input.clear();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(avatar).toHaveText('ÉA');
  await avatar.click();
  await input.clear();
  await save.click();
  await expect(avatar).toHaveText(email.charAt(0).toUpperCase());
  await page.locator('.account').click();
  await expect(page).toHaveURL(/\/settings\/account$/);
});

test('an own photo can be chosen and removed offline on just this phone', async ({ learner: { page, email } }) => {
  await offlineReady(page);
  await page.context().setOffline(true);
  await page.goto('/settings');
  const avatar = page.getByRole('button', { name: 'Edit profile picture' });
  const save = page.getByRole('button', { name: 'Save', exact: true });
  const photo = avatar.locator('img');
  await expect(avatar).toHaveText(email.charAt(0).toUpperCase());
  // A tall picture of 1200 by 1600 pixels, as a phone camera makes.
  const picture = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 1600;
    const context = canvas.getContext('2d')!;
    const paint = context.createLinearGradient(0, 0, 1200, 1600);
    paint.addColorStop(0, '#d33');
    paint.addColorStop(1, '#36c');
    context.fillStyle = paint;
    context.fillRect(0, 0, 1200, 1600);
    const blob = await new Promise<Blob>((done) => canvas.toBlob((b) => done(b!), 'image/png'));
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  });
  await avatar.click();
  await page.locator('input[type=file]').setInputFiles({
    name: 'me.png',
    mimeType: 'image/png',
    buffer: Buffer.from(picture)
  });
  await expect(page.getByRole('button', { name: 'Remove photo' })).toBeVisible();
  await save.click();
  await expect(photo).toBeVisible();
  const src = (await photo.getAttribute('src')) ?? '';
  expect(src.startsWith('data:image/jpeg')).toBe(true);
  expect(src.length).toBeLessThan(40_000);
  const size = await photo.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]);
  expect(size).toEqual([256, 256]);
  await page.reload();
  await expect(photo).toBeVisible();
  await avatar.click();
  await page.getByRole('button', { name: 'Remove photo' }).click();
  await save.click();
  await expect(photo).toHaveCount(0);
  await expect(avatar).toHaveText(email.charAt(0).toUpperCase());
  await page.reload();
  await expect(photo).toHaveCount(0);
});

test(
  'one result and one immediate Undo during feedback, including consecutive answers (R187)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await cardAtRest(page);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    for (const [key, label] of [
      ['2', 'Knew it'],
      ['1', 'Missed it']
    ] as const) {
      await page.keyboard.press(key);
      const notice = page.locator('.toast');
      await expect(notice).toContainText(label, { timeout: 2500 });
      await expect(page.getByRole('status').filter({ hasText: label })).toHaveCount(1);
      await expect(notice.locator('span')).toHaveClass(/visually-hidden/, { timeout: 1200 });
      await expect(notice.getByRole('button', { name: 'Undo' })).toBeVisible();
      await settled(page);
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.keyboard.press('2');
    await expect(page.locator('.toast span')).toHaveText('Knew it');
    await expect(page.locator('.toast span')).not.toHaveClass(/visually-hidden/);
  }
);

test(
  'Back returns to the row and scroll position at both Settings depths (R188)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/settings');
    const about = page.getByRole('button', { name: 'About Fluent' });
    await about.scrollIntoViewIfNeeded();
    const offset = await page
      .locator('.scroll')
      .first()
      .evaluate((el) => el.scrollTop);
    await about.click();
    await expect(page).toHaveTitle(/About Fluent/, { timeout: 2000 });
    await expect(page.getByRole('heading', { name: 'About Fluent' })).toBeFocused();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(about).toBeFocused();
    await settled(page);
    expect(
      await page
        .locator('.scroll')
        .first()
        .evaluate((el) => el.scrollTop)
    ).toBeCloseTo(offset, 0);
    await page.locator('.row', { hasText: 'Study' }).first().click();
    const guide = page.getByRole('button', { name: 'Swipe guide' });
    await guide.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveTitle(/Swipe guide/);
    await page.goBack();
    await expect(guide).toBeFocused();
  }
);

test(
  'Settings uses the account email break and marks native language names (R189)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.goto('/settings');
    await expect(page.locator('.account .email wbr')).toHaveCount(1, { timeout: 2000 });
    for (const path of ['/settings/appearance', '/settings/explanations']) {
      await page.goto(path);
      for (const [name, lang] of [
        ['English', 'en'],
        ['Português', 'pt-BR'],
        ['Español', 'es'],
        ['Français', 'fr']
      ] as const)
        await expect(page.getByText(name, { exact: true }).first()).toHaveAttribute('lang', lang);
    }
  }
);

test(
  'Study explains review load and the century, and the zero summary follows the choice (R190)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.goto('/settings/study');
    await expect(page.getByText('A higher target means more reviews.')).toBeVisible({ timeout: 2000 });
    const century = page.getByRole('radio', { name: '36,500 days, about 100 years' });
    await expect(century).toContainText('100 years');
    await century.click();
    await settingsSaved(page, { maxInterval: 36500 });
    for (const [n, label] of [
      [0, '0 · Reviews only'],
      [10, '10']
    ] as const) {
      await page.goto('/settings/new-cards');
      await page.getByRole('radio', { name: label, exact: true }).click();
      await settingsSaved(page, { newPerDay: n });
      await page.goto('/settings');
      await expect(page.locator('.row', { hasText: 'Study' }).first()).toContainText(
        n ? '10 new a day' : 'Reviews only'
      );
    }
  }
);

test(
  'the four directions align, swap previews name both actions and keyboard help expands (R191)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/settings/swipe-guide');
    // Safari also keeps the installation guide in a closed dialog (0180).
    const keyboard = page.locator('details').filter({ has: page.getByText('Keyboard', { exact: true }) });
    await expect(keyboard.locator('summary')).toHaveText('Keyboard', { timeout: 2000 });
    await keyboard.locator('summary').click();
    await expect(keyboard.getByText('Knew it')).toBeVisible();
    expect(
      await page
        .locator('.pair')
        .evaluateAll((es) =>
          es.every(
            (e) => e.lastElementChild!.getBoundingClientRect().top > e.firstElementChild!.getBoundingClientRect().top
          )
        )
    ).toBe(true);
    await page.getByRole('button', { name: /Swipe left/ }).click();
    const swap = page.getByRole('radio', { name: /^Knew it/ });
    await expect(swap).toContainText('Swipe right');
    await expect(swap).toContainText('Missed it');
  }
);

test(
  'a failed import keeps its explanation and accepts a second file without exposing names (R192)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.goto('/settings/account');
    const input = page.locator('input[type=file]');
    const invalid = { name: 'private.json', mimeType: 'application/json', buffer: Buffer.from('{}') };
    await input.setInputFiles(invalid);
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('Your data hasn’t changed.', { timeout: 1800 });
    await expect(alert).not.toContainText(invalid.name);
    await page.evaluate(() =>
      Object.defineProperty(File.prototype, 'text', {
        value: async () => {
          throw new Error('read');
        }
      })
    );
    await input.setInputFiles(invalid);
    await expect(alert).toContainText('Couldn’t read');
    await expect(page.getByRole('button', { name: 'Choose another file' })).toBeVisible();
  }
);

test(
  'the issue row says who receives reports and a denied Pix copy lets me select or retry (R193)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.goto('/settings');
    await expect(page.getByRole('button', { name: 'Report an issue' })).toHaveAccessibleDescription(
      'Private message to Fluent',
      { timeout: 2000 }
    );
    await page.evaluate(() => {
      let blocked = true;
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async () => {
            if (blocked) {
              blocked = false;
              throw new Error('denied');
            }
          }
        }
      });
    });
    await page.getByRole('button', { name: /Support Fluent/ }).click();
    await page.getByRole('button', { name: 'Copy key' }).click();
    await expect(page.locator('.pix [role=status]')).toContainText('Touch and hold');
    await page.getByRole('button', { name: 'Try again' }).press('Enter');
    await expect(page.getByRole('button', { name: 'Key copied' })).toBeVisible();
  }
);

test(
  'the play note follows both choices and Listen settings names its destination (R194)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.goto('/settings/pronunciation');
    const note = page.locator('p.note').last();
    const manual = 'To listen, tap Play.';
    await expect(note).toHaveText(manual, { timeout: 2000 });
    for (const i of [0, 1, 0]) {
      await page.getByRole('switch').nth(i).click();
      await expect(note).toContainText('once per card');
    }
    await page.getByRole('switch').nth(1).click();
    await expect(note).toHaveText(manual);
    await page.goto('/settings');
    await page.locator('.row', { hasText: 'Listen' }).first().click();
    await expect(page.getByRole('heading', { name: 'Listening settings' })).toBeVisible();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page).toHaveURL(/\/settings$/);
  }
);

test(
  'a Settings heading leaves focus on the control I already reached (R242)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeFocused();
    // A fast keyboard user focuses a row as soon as the lazy screen arrives, before its first frame.
    await page.evaluate(() => {
      const watch = new MutationObserver(() => {
        const guide = document.querySelector<HTMLElement>(
          '.layer:not([inert]) [data-destination="/settings/swipe-guide"]'
        );
        if (!guide) return;
        watch.disconnect();
        guide.focus();
      });
      watch.observe(document.body, { childList: true, subtree: true });
    });
    await page.locator('.row', { hasText: 'Study' }).first().click();
    await expect(page).toHaveTitle(/Study/);
    await settled(page);
    const guide = page.getByRole('button', { name: 'Swipe guide' });
    await expect(guide).toBeFocused({ timeout: 1000 });
    await page.keyboard.press('Enter');
    await expect(page).toHaveTitle(/Swipe guide/);
  }
);

/** Check for updates without a connection, on a small phone with its text three times larger; returns the answer */
async function offlineUpdateNotice(page: Page) {
  await offlineReady(page);
  await page.setViewportSize({ width: 320, height: 568 });
  await useInterface(page, 'Español', 'es');
  await page.goto('/settings/about');
  const check = page.getByRole('button', { name: 'Buscar actualizaciones', exact: true });
  await check.waitFor();
  await page.evaluate(() => (document.documentElement.style.fontSize = '300%'));
  await settled(page);
  await page.context().setOffline(true);
  await check.click();
  const notice = page.locator('.screen [role="status"]');
  await expect(notice).toContainText('sin conexión');
  await settled(page);
  return notice;
}

test(
  'the offline update notice fits with the full Spanish word for updates (R337)',
  { tag: '@regression' },
  async ({ learner: { page }, context }) => {
    try {
      const notice = await offlineUpdateNotice(page);
      const box = await notice.evaluate((el) => {
        const node = el.querySelector('span')!.firstChild!;
        const at = node.textContent!.indexOf('actualizaciones');
        const last = document.createRange();
        last.setStart(node, at);
        last.setEnd(node, at + 'actualizaciones'.length);
        return [...last.getClientRects()]
          .filter((r) => r.width)
          .map((r) => r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight);
      });
      expect(box).toEqual([true]);
    } finally {
      await context.setOffline(false);
    }
  }
);

test(
  'with large text the whole answer of Check for updates stops above the tab bar (R605)',
  { tag: '@regression' },
  async ({ learner: { page }, context }) => {
    try {
      const notice = await offlineUpdateNotice(page);
      const [answer, area] = await notice.evaluate((el) =>
        [el.querySelector('span')!, el.closest('.scroll')!].map((node) => {
          const { top, bottom } = node.getBoundingClientRect();
          return { top: Math.round(top), bottom: Math.round(bottom) };
        })
      );
      expect(answer!.top).toBeGreaterThanOrEqual(area!.top);
      expect(answer!.bottom).toBeLessThanOrEqual(area!.bottom);
    } finally {
      await context.setOffline(false);
    }
  }
);

test(
  'with large text a button keeps its words whole after they change and come back (R606)',
  { tag: '@regression' },
  async ({ learner: { page }, context }) => {
    try {
      // The button said "Comprobando…" while it looked
      await offlineUpdateNotice(page);
      await expect(page.getByRole('button', { name: 'Buscar actualizaciones', exact: true })).toBeEnabled();
      expect(await splitWords(page, '.btn-label')).toEqual([]);
    } finally {
      await context.setOffline(false);
    }
  }
);

test(
  'Settings fits each side of an address without changing a real hyphen (R355)',
  { tag: '@regression' },
  async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const email = uniqueEmail('contact').replace('example.com', 'example-mail.test');
    await signIn(page, email);
    await cardAtRest(page);
    await page.goto('/settings');
    const address = page.locator('.account .email');
    await expect(address).toHaveText(email);
    await page.evaluate(() => document.fonts.ready.then(() => {}));
    for (const [width, factor] of [
      [320, 1],
      [320, 3],
      [390, 2],
      [440, 1],
      [320, 1]
    ] as const) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
      await page.evaluate((n) => (document.documentElement.style.fontSize = n * 100 + '%'), factor);
      await settled(page);
      const result = await address.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        return Array.from(el.querySelectorAll('.part'), (part) => {
          const range = document.createRange();
          range.selectNodeContents(part);
          const boxes = [...range.getClientRects()].filter((b) => b.width > 0);
          return {
            lines: new Set(boxes.map((b) => Math.round(b.top))).size,
            fits: boxes.every((b) => b.left >= rect.left - 1 && b.right <= rect.right + 1)
          };
        });
      });
      expect.soft(result, width + ' at ' + factor + '×').toEqual([
        { lines: 1, fits: true },
        { lines: 1, fits: true }
      ]);
      await expect(address).toHaveText(email);
    }
  }
);

test('each side of a very long address can still wrap inside the account card', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const id = uniqueEmail('full').split('@')[0]!.replace('-', '');
  const email = id.padStart(64, 'w') + '@' + 'w'.repeat(61) + '.test';
  await signIn(page, email);
  await cardAtRest(page);
  await page.goto('/settings');
  const address = page.locator('.account .email');
  await expect(address).toHaveText(email);
  await page.evaluate(() => (document.documentElement.style.fontSize = '300%'));
  await settled(page);
  await expect(address).toHaveText(email);
  expect(await address.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
});

test(
  'Settings aligns the account, report button and other navigation rows at 390 pt in every language (R468)',
  { tag: '@regression' },
  async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const email = uniqueEmail('ux');
    await signIn(page, email);
    await cardAtRest(page);
    for (const [name, code] of LANGUAGES) {
      if (code !== 'en') await useInterface(page, name, code);
      await page.goto('/settings');
      await expect(page.locator('.account .email')).toHaveText(email);
      await page.evaluate(() => document.fonts.ready.then(() => {}));
      await settled(page);
      const issues = await page.locator('.account-card').evaluate((el) => {
        const panel = el.closest('.scroll')!;
        const box = (sel: string) => panel.querySelector(sel)!.getBoundingClientRect();
        const avatar = box('.avatar');
        const title = box('.email');
        const state = box('.state');
        const problems: string[] = [];
        if (getComputedStyle(panel).maskImage === 'none') problems.push('text continues below the edge');
        if (Math.abs(title.left - state.left) > 1 || state.top < title.bottom || title.left < avatar.right + 8)
          problems.push('address and status');
        if (avatar.width < 44 || avatar.height < 44 || box('.account').height < 44) problems.push('profile targets');
        const report = 'button[data-destination="/settings/report-issue"][aria-describedby="report-private"]';
        const label = box(report + ' .grow');
        const note = box(report + ' #report-private');
        const arrow = box(report + ' .chev svg');
        if (note.top <= label.top || Math.abs(note.left - label.left) > 1 || note.bottom > label.bottom + 1)
          problems.push('report caption');
        if (arrow.left < label.right + 8 || Math.abs(arrow.top + arrow.height / 2 - label.top - label.height / 2) > 1)
          problems.push('report chevron');
        const start = box('.group-title').left;
        const end = box('.account .chev').right;
        for (const row of panel.querySelectorAll('.rows .row')) {
          const name = row.querySelector('.grow')!.getBoundingClientRect();
          if (Math.abs(name.left - start) > 1 || row.getBoundingClientRect().height < 44)
            problems.push(row.innerHTML.slice(0, 60));
          const chevron = row.querySelector('.chev');
          if (chevron && Math.abs(chevron.getBoundingClientRect().right - end) > 1) problems.push('trailing edge');
        }
        return problems;
      });
      expect.soft(issues, code).toEqual([]);
    }
  }
);

test(
  'daily preferences fit in the first view and explain when extra cards can use other topics (R372)',
  { tag: '@regression' },
  async ({ learner: { page }, context }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await offlineReady(page);
    await context.setOffline(true);
    await page.goto('/settings/topics');
    await expect.soft(page.getByText(/Extra rounds can use other topics/)).toBeVisible({ timeout: 1800 });
    await page.goto('/settings/new-cards');
    await page.getByRole('radio', { name: '0 · Reviews only' }).click();
    await settingsSaved(page, { newPerDay: 0 });
    await expect.soft(page.getByText(/Even at zero, you can choose “Learn 10 more”/)).toBeVisible({ timeout: 1800 });
    await page.goto('/settings/appearance');
    await screenSettled(page);
    await expect(page.getByRole('radio', { name: 'Français' })).toBeInViewport({ ratio: 1 });
    const room = await page.locator('.screen .scroll').evaluate((el) => el.scrollHeight - el.clientHeight);
    expect(room).toBeLessThanOrEqual(1);
  }
);

test(
  'the result of a manual update check leaves the release number readable and the check within reach (R373)',
  { tag: '@regression' },
  async ({ learner: { page }, context }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await offlineReady(page);
    await page.goto('/settings/about');
    await screenSettled(page);
    const check = page.getByRole('button', { name: 'Check for updates' });
    const release = page.locator('.row .value');
    const number = await release.textContent();
    const position = await check.boundingBox();
    await context.setOffline(true);
    await check.click();
    const answer = page.getByText(/offline.+check for updates/);
    await expect(answer).toBeVisible();
    await settled(page);
    const label = await release.boundingBox();
    const message = await answer.boundingBox();
    expect.soft(message!.y).toBeGreaterThanOrEqual(label!.y + label!.height);
    await expect(release).toHaveText(number!);
    await expect(check).toBeInViewport({ ratio: 1 });
    expect((await check.boundingBox())!.y).toBe(position!.y);
    await expect(page.locator('.screen [role="status"]')).toContainText(/offline/, { timeout: 1500 });
    await context.setOffline(false);
    await expect(answer).toHaveCount(0);
    await check.click();
    await expect(page.locator('.screen [role="status"]')).toContainText(/Fluent is up to date\.|An update is ready/);
  }
);

test(
  'an update check finishing after leaving About never interrupts another screen (R374)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await offlineReady(page);
    await page.goto('/settings/about');
    // Hold only this reply. A missing status is an interrupted check.
    const reply = await page.evaluateHandle(() => {
      const post = ServiceWorker.prototype.postMessage;
      let pending: MessagePort | undefined;
      ServiceWorker.prototype.postMessage = function (message, transfer) {
        if (message.type === 'check-update' && Array.isArray(transfer)) {
          pending = transfer[0] as MessagePort;
          ServiceWorker.prototype.postMessage = post;
        } else Reflect.apply(post, this, [message, transfer]);
      };
      return () => {
        if (!pending) throw Error('The update check did not start');
        pending.postMessage(null);
      };
    });
    await page.getByRole('button', { name: 'Check for updates' }).click();
    await expect(page.getByRole('button', { name: 'Checking…' })).toBeDisabled();
    await page.locator('nav.tabs').getByRole('link', { name: 'Library' }).click();
    await page.waitForURL((url) => url.pathname === '/library');
    await screenSettled(page);
    await reply.evaluate((send) => send());
    await settled(page);
    expect(await page.getByText(en.updateCheckFailed, { exact: true }).count()).toBe(0);
  }
);
