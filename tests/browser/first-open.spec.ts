/**
 * The first open of Fluent on a phone (decision 0079): a welcome with a card to try, Add to Home Screen first in
 * Safari on an iPhone, Your way after the first sign-in on the phone, then the gesture demonstration on the first card (gestures.spec.ts).
 */
import type { Page } from '@playwright/test';
import {
  codeCount,
  LANGUAGES,
  speaks,
  fakeHumanCheck,
  screenSettled,
  localCount,
  nextCode,
  cardAtRest,
  settingsSaved,
  showMeaning,
  signOutInApp,
  toCodeSignIn,
  uniqueEmail
} from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

/** Safari 26 reports iOS 18.6 whatever the system is; its own Version says 26 */
const IPHONE_SAFARI_26_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const IPHONE_CHROME_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/138.0.7204.119 Mobile/15E148 Safari/604.1';
const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

const card = (page: Page) => page.locator('.welcome .card');

/**
 * Records what is heard: the seconds of each recording that starts, and what the phone's voice is asked to say (on the
 * prototype: WebKit can replace the speechSynthesis object)
 */
async function recordSound(page: Page): Promise<void> {
  await page.context().addInitScript(() => {
    const said: string[] = [];
    const played: number[] = [];
    Object.assign(window, { __said: said, __played: played });
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      this.addEventListener('playing', () => played.push(this.duration), { once: true });
      return play.call(this);
    };
    if (!('speechSynthesis' in window)) return;
    const speak = SpeechSynthesis.prototype.speak;
    SpeechSynthesis.prototype.speak = function (this: SpeechSynthesis, u: SpeechSynthesisUtterance) {
      if (u.text) said.push(u.text);
      speak.call(this, u);
    };
  });
}

/** Signs a new email in with a code from Sign in, and waits for the screen after it */
async function signInWithCode(page: Page, email: string): Promise<void> {
  await toCodeSignIn(page);
  await page.fill('#email', email);
  const seen = codeCount(email);
  await page.click('button[type=submit]');
  await page.waitForURL('**/sign-in/code');
  await page.locator('.hidden-input').fill(await nextCode(email, seen));
}

test.describe('someone new on Android who put off installation', () => {
  test.use({ userAgent: ANDROID_UA });

  test('opens on the welcome: a card to try, then Get started leads to Sign in and Back returns', async ({ page }) => {
    await recordSound(page);
    await page.goto('/');
    await page.waitForURL('**/welcome');
    await expect(page.getByRole('heading', { name: 'Advanced English', exact: true })).toBeVisible();
    await expect(card(page)).toContainText('in the same breath');
    await expect(
      page.getByText('Free. No ads. Sign in on another phone to restore your saved progress.')
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Add to Home Screen' }),
      'an installation the learner put off stays out of the way'
    ).toHaveCount(0);

    // The card turns over like a coin to its meaning and back, as a study card does (0127): a turn of the whole card
    const turned = page.evaluate(
      () =>
        new Promise<string[]>((resolve) => {
          const frames: string[] = [];
          const animate = Element.prototype.animate;
          Element.prototype.animate = function (this: Element, ...args: Parameters<Element['animate']>) {
            if (this.matches('.deck .card')) frames.push(...(args[0] as Keyframe[]).map((f) => String(f.transform)));
            if (frames.length >= 4) setTimeout(() => resolve(frames));
            return animate.apply(this, args);
          };
        })
    );
    await card(page).getByRole('button', { name: 'Show meaning' }).click();
    await expect(card(page).locator('.meaning')).toBeVisible();
    await expect(card(page).locator('.meaning')).toHaveText('Immediately after saying almost the opposite.');
    const example = card(page).locator('.example[lang="en"]');
    await expect(example).toHaveText(
      'She called the deadline unrealistic and, in the same breath, asked us to deliver early.'
    );
    await expect(example.locator('strong')).toHaveText('in the same breath');
    expect((await turned).join(' '), 'it turned away to edge-on and in again').toMatch(
      /rotateY\(90deg\).*rotateY\(-90deg\)/
    );
    await card(page).getByRole('button', { name: 'Show expression' }).click();
    await expect(card(page).locator('.front')).toBeVisible();
    // Its play button plays Fluent's own recording: the first English heard is never the phone's voice (decision 0092)
    const heard = () =>
      page.evaluate(() => {
        const { __said: said, __played: played } = window as unknown as { __said: string[]; __played: number[] };
        return { said, recordings: played.filter((seconds) => seconds > 1).length };
      });
    await card(page).getByRole('button', { name: 'Play pronunciation' }).click();
    await expect.poll(heard).toEqual({ said: [], recordings: 1 });

    await page.getByRole('button', { name: 'Get started' }).click();
    await page.waitForURL('**/sign-in');
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
    await page.getByRole('button', { name: 'Back' }).click();
    await page.waitForURL('**/welcome');
  });

  test('Your way comes once, after the first sign-in, and its choices shape the first day @smoke', async ({ page }) => {
    const email = uniqueEmail('your way');
    await page.goto('/');
    await page.getByRole('button', { name: 'Get started' }).click();
    await page.waitForURL('**/sign-in');
    await signInWithCode(page, email);
    await page.waitForURL('**/your-way');
    await expect(page.getByRole('heading', { name: 'Study plan' })).toBeVisible();
    // English meanings and 10 new cards a day are chosen at first, as in Settings
    await expect(page.getByRole('radio', { name: 'English', exact: true })).toBeChecked();
    await expect(page.getByRole('radio', { name: '10', exact: true })).toBeChecked();
    // The browser lists Portuguese after English: the other choice is Portuguese.
    // In English, Translate waits for Translation assistance, so the note says where to turn it on (decision 0118).
    await expect(
      page.getByText('To see translations, turn on Translation assistance in Settings.', { exact: false })
    ).toBeVisible();
    // The number of new cards comes on top of the day's reviews (decision 0188)
    await expect(
      page.getByText('10 new cards in addition to your reviews. You can keep going after that.', { exact: false })
    ).toBeVisible();

    await page.getByRole('radio', { name: 'Portuguese', exact: true }).click();
    await expect(
      page.getByText('The meaning is translated. Audio and examples stay in English.', { exact: false })
    ).toBeVisible();
    await page.getByRole('radio', { name: '20', exact: true }).click();
    await expect(
      page.getByText('20 new cards in addition to your reviews. Expect more reviews in the days ahead.', {
        exact: false
      })
    ).toBeVisible();
    await page.getByRole('button', { name: 'Start studying' }).click();
    await page.waitForURL((url) => url.pathname === '/');
    await expect(page.locator('article.card .hero')).toBeVisible();
    await expect(page.locator('.count .plan')).toHaveAttribute('aria-label', /^0 of 20 cards done today/);
    await settingsSaved(page, { explanations: 'pt-BR', newPerDay: 20, choicesMade: true });
    await expect.poll(() => localCount(page, 'yourWay.chosen')).toBe(1);

    // Signing out and back in on this phone goes straight to Sign in, and on to the card: no welcome, no Your way
    await signOutInApp(page);
    await signInWithCode(page, email);
    await page.waitForURL((url) => url.pathname === '/');
    await expect(page.locator('article.card .hero')).toBeVisible();
  });

  test('Skip on Your way keeps the defaults and goes to the first card', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Get started' }).click();
    await signInWithCode(page, uniqueEmail('skip your way'));
    await page.waitForURL('**/your-way');
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    await page.waitForURL((url) => url.pathname === '/');
    await expect(page.locator('article.card .hero')).toBeVisible();
    await expect(page.locator('.count .plan')).toHaveAttribute('aria-label', /^0 of 10 cards done today/);
    await settingsSaved(page, { choicesMade: true });
    await expect.poll(() => localCount(page, 'yourWay.skipped')).toBe(1);
  });
});

test.describe('someone new on a phone that speaks only English (decision 0093)', () => {
  test.use({ userAgent: ANDROID_UA, languages: ['en-US'] });

  test('Your way asks only for new cards a day, and no card offers a translation', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Get started' }).click();
    await signInWithCode(page, uniqueEmail('english only'));
    await page.waitForURL('**/your-way');
    await expect(page.getByText('You can change your plan in Settings.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Meaning language' })).toHaveCount(0);
    await expect(page.getByRole('radiogroup')).toHaveCount(1);
    await expect(page.getByText('your language', { exact: false })).toHaveCount(0);
    await page.getByRole('radio', { name: '5', exact: true }).click();
    await expect(
      page.getByText('5 new cards in addition to your reviews. You can keep going after that.')
    ).toBeVisible();
    await page.getByRole('button', { name: 'Start studying' }).click();
    await page.waitForURL((url) => url.pathname === '/');
    await settingsSaved(page, { explanations: 'en', newPerDay: 5, choicesMade: true, translateToChosen: false });
    await cardAtRest(page);
    await showMeaning(page);
    await expect(page.getByRole('button', { name: 'Translate' })).toHaveCount(0);
  });
});

test.describe('someone new in Safari on an iPhone', () => {
  test.use({ userAgent: IPHONE_SAFARI_26_UA });

  test('the welcome recommends Add to Home Screen before signing in, and Continue in Safari still signs in @smoke', async ({
    page
  }) => {
    await page.goto('/');
    await page.waitForURL('**/welcome');
    await expect(page.getByText('Open Fluent like an app and study downloaded cards offline.')).toBeVisible();
    await page.getByRole('button', { name: 'Add to Home Screen' }).click();
    const sheet = page.locator('dialog[open]');
    await expect(sheet.getByText('Install Fluent')).toBeVisible();
    await sheet.getByRole('button', { name: 'Got it' }).click();
    await expect(sheet).toHaveCount(0);
    await page.getByRole('button', { name: 'Continue in Safari' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Continue in Safari anyway' }).click();
    await page.waitForURL('**/sign-in');
  });

  test('Continue in Safari first says, in plain words, what Safari can’t do, and either way on still works', async ({
    page
  }) => {
    await page.goto('/');
    await page.waitForURL('**/welcome');
    // A step quieter than Add to Home Screen, still a text button a finger can hit
    const onward = page.getByRole('button', { name: 'Continue in Safari', exact: true });
    const look = await onward.evaluate((el) => {
      const s = getComputedStyle(el);
      return { color: s.color, size: parseFloat(s.fontSize), height: el.getBoundingClientRect().height };
    });
    const ink2 = await page.evaluate(() => {
      const probe = document.createElement('span');
      probe.style.color = 'var(--ink-2)';
      document.body.append(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    });
    expect(look.color).toBe(ink2);
    expect(look.size).toBeLessThan(21);
    expect(look.height).toBeGreaterThanOrEqual(44);

    await onward.click();
    const warning = page.getByRole('dialog', { name: 'Better on your Home Screen' });
    await expect(warning.getByText('In Safari, Fluent can’t remind you to study.', { exact: false })).toBeVisible();
    await expect(
      warning.getByText('sign in to get the progress saved in your account.', { exact: false })
    ).toBeVisible();
    // Add to Home Screen: the warning goes, and the steps take its place
    await warning.getByRole('button', { name: 'Add to Home Screen' }).click();
    const steps = page.getByRole('dialog', { name: 'Install Fluent' });
    await expect(steps).toBeVisible();
    await expect(warning).toHaveCount(0);
    await steps.getByRole('button', { name: 'Got it' }).click();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await expect(page).toHaveURL(/\/welcome$/);
    // Asked again, the warning comes back; Escape keeps the welcome
    await onward.click();
    await expect(warning).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(warning).toHaveCount(0);
    await expect(page).toHaveURL(/\/welcome$/);
    // Continue in Safari anyway: Sign in
    await onward.click();
    await warning.getByRole('button', { name: 'Continue in Safari anyway' }).click();
    await page.waitForURL('**/sign-in');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
  });
});

test(
  'in Safari on a short iPhone the welcome shows both ways on without scrolling, in every language (R83)',
  { tag: '@regression' },
  async ({ browser }) => {
    // Safari's own bars leave 659 pt of a 15 Pro and 667 pt of an SE; 568 pt is the smallest phone Fluent supports.
    for (const [width, height] of [
      [393, 659],
      [375, 667],
      [320, 568]
    ] as const) {
      for (const locale of ['en-US', 'pt-BR', 'es-ES', 'fr-FR']) {
        const context = await browser.newContext({
          viewport: { width, height },
          locale,
          userAgent: IPHONE_SAFARI_26_UA,
          hasTouch: true
        });
        const page = await context.newPage();
        await page.goto('/');
        await page.waitForURL('**/welcome');
        await page.locator('.welcome .btn-primary').waitFor();
        await page.waitForTimeout(350);
        for (const button of await page.locator('.welcome .actions button').all())
          await expect(button, `${width}x${height} ${locale}: ${await button.textContent()}`).toBeInViewport({
            ratio: 1
          });
        await context.close();
      }
    }
  }
);

test.describe('someone new in another browser on an iPhone', () => {
  test.use({ userAgent: IPHONE_CHROME_UA });

  test('the welcome names the browser, not Safari, for going on without the Home Screen', async ({ page }) => {
    await page.goto('/');
    await page.waitForURL('**/welcome');
    await expect(page.getByRole('button', { name: 'Continue in Safari' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Continue in the browser' }).click();
    const warning = page.getByRole('dialog', { name: 'Better on your Home Screen' });
    await expect(
      warning.getByText('In the browser, Fluent can’t remind you to study.', { exact: false })
    ).toBeVisible();
    await warning.getByRole('button', { name: 'Continue in the browser anyway' }).click();
    await page.waitForURL('**/sign-in');
  });
});

test.describe('a new account on an iPhone', () => {
  test.use({ userAgent: IPHONE_SAFARI_26_UA });
  test(
    'installation and sign-in explain where a new account saves progress (R333)',
    { tag: '@regression' },
    async ({ page }) => {
      await page.goto('/');
      await page.waitForURL('**/welcome');
      await expect
        .soft(page.locator('.welcome .note').first())
        .toHaveText('Open Fluent like an app and study downloaded cards offline.');
      await page.getByRole('button', { name: 'Continue in Safari' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Continue in Safari anyway' }).click();
      await page.waitForURL('**/sign-in');
      await expect
        .soft(page.locator('p.privacy'))
        .toHaveText(
          'Your email identifies your account. When you’re online, Fluent saves your progress there by default.'
        );
      await signInWithCode(page, uniqueEmail('where'));
      await page.getByRole('button', { name: 'Start studying' }).click();
      await expect(page.locator('article.card .hero')).toBeVisible();
      await page.goto('/settings/account');
      await expect(page.getByRole('switch', { name: 'Save automatically' })).toBeChecked();
      await page.getByRole('button', { name: 'Sign out' }).click();
      await expect(page.getByRole('dialog')).toContainText(
        'This phone keeps a copy of your progress. Sign in with the same email to continue.'
      );
    }
  );
});

test(
  'a tap on the Welcome waveform plays the example and leaves its question in place (R339)',
  { tag: '@regression' },
  async ({ page }) => {
    await recordSound(page);
    await page.goto('/welcome');
    const wave = card(page).locator('.wave');
    await expect(wave).toBeVisible();
    const b = (await wave.boundingBox())!;
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    await expect
      .poll(() =>
        page.evaluate(
          () => (window as unknown as { __played: number[] }).__played.filter((seconds) => seconds > 1).length
        )
      )
      .toBe(1);
    await expect(card(page).getByRole('button', { name: 'Show meaning' })).toBeVisible();
    await expect(card(page)).not.toHaveClass(/turned/);
    await card(page)
      .locator('.hint')
      .evaluate((el) => {
        el.scrollIntoView({ block: 'nearest' });
      });
    const hint = (await card(page).locator('.hint').boundingBox())!;
    await page.touchscreen.tap(hint.x + hint.width / 2, hint.y + hint.height / 2);
    await expect(card(page)).toHaveClass(/turned/);
  }
);

test('the first expression and both ways forward share an edge and fit above Safari’s toolbar', async ({ browser }) => {
  for (const locale of ['en-US', 'pt-BR', 'es-ES', 'fr-FR']) {
    const context = await browser.newContext({
      userAgent: IPHONE_SAFARI_26_UA,
      locale,
      hasTouch: true,
      viewport: { width: 390, height: 844 }
    });
    try {
      const page = await context.newPage();
      await page.goto('/welcome');
      await page.locator('.welcome .btn-primary').waitFor();
      await page.evaluate(() => document.fonts.ready.then(() => {}));
      for (const [height, colorScheme] of [
        [844, 'light'],
        [746, 'dark']
      ] as const) {
        await page.emulateMedia({ colorScheme });
        await page.setViewportSize({ width: 390, height });
        await expect
          .poll(
            () =>
              page.locator('.welcome').evaluate((root) => {
                const rect = (selector: string) => root.querySelector(selector)!.getBoundingClientRect();
                const title = rect('h1'),
                  intro = rect('.screen-lead'),
                  sample = rect('.card'),
                  action = rect('.btn-primary');
                return {
                  sameColumn: [intro, sample, action].every(
                    (r) => Math.abs(r.left - title.left) < 1 && Math.abs(r.right - title.right) < 1
                  ),
                  spaceAbove: sample.top - intro.bottom >= 15,
                  layersClear: rect('.scroll').bottom >= sample.bottom + 16,
                  below: action.top > sample.bottom,
                  bothVisible: rect('.actions button:last-of-type').bottom <= innerHeight
                };
              }),
            { message: locale + ' at ' + height }
          )
          .toEqual({ sameColumn: true, spaceAbove: true, layersClear: true, below: true, bothVisible: true });
      }
    } finally {
      await context.close();
    }
  }
});

test(
  'on a new phone changing the meaning language keeps the daily plan buttons still (R357)',
  { tag: '@regression' },
  async ({ browser }) => {
    for (const [, locale] of LANGUAGES) {
      const context = await browser.newContext({ locale, viewport: { width: 390, height: 844 } });
      try {
        await speaks(context, locale === 'en' ? ['en', 'pt-BR'] : [locale]);
        await fakeHumanCheck(context);
        const page = await context.newPage();
        await page.goto('/sign-in');
        await signInWithCode(page, uniqueEmail('choices'));
        await page.waitForURL('**/your-way');
        await expect(page.locator('html')).toHaveAttribute('lang', locale);
        const choices = page.getByRole('radiogroup').first().getByRole('radio');
        await expect(choices).toHaveCount(2);
        const count = page.getByRole('radio', { name: '10', exact: true });
        await expect(count).toBeChecked();
        await page.evaluate(() => document.fonts.ready.then(() => {}));
        await screenSettled(page);
        const y = async () => count.evaluate((e) => e.getBoundingClientRect().top);
        const before = await y();
        for (const choice of [choices.last(), choices.first()]) {
          await choice.click();
          await expect(choice).toBeChecked();
          await expect(count).toBeChecked();
          expect.soft(Math.abs((await y()) - before), locale).toBeLessThanOrEqual(1);
          await expect(page.locator('.your-way .btn-primary')).toBeInViewport({ ratio: 1 });
        }
      } finally {
        await context.close();
      }
    }
  }
);
