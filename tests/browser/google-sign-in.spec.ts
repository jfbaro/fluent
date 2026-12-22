/**
 * Sign in with Google (decision 0022). The local Worker has no Google client, so it serves a stand-in for
 * Google's account chooser at /api/v1/auth/google/dev-account and treats the address typed there as the account
 * Google confirmed. Everything on Fluent's side (the attempt, the handoff, the session) is the production code.
 */
import type { Page } from '@playwright/test';
import {
  LANGUAGES,
  speaks,
  screenSettled,
  apiCaller,
  offlineReady,
  toFirstCard,
  uniqueEmail,
  type Call,
  adminAccount
} from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

const google = (page: Page) => page.getByRole('button', { name: 'Continue with Google' });

/** On Google's (stand-in) account chooser, picks `email` */
async function chooseAccount(page: Page, email: string): Promise<void> {
  await page.waitForURL('**/api/v1/auth/google/dev-account**');
  await page.fill('#google-email', email);
  await page.getByRole('button', { name: 'Continue' }).click();
}

async function setSignUp(call: Call, signUp: string): Promise<void> {
  const res = await call('PATCH', '/api/v1/admin/settings', { signUp });
  expect(res.status, res.body).toBe(200);
}

async function userRow(email: string, admin: Call): Promise<{ id: string; status: string } | undefined> {
  return adminAccount(admin, email);
}

test.describe('sign in with Google', () => {
  test.afterEach(async ({ admin }) => {
    await setSignUp(admin.call, 'open');
  });

  test('a new person continues with Google, chooses Your way and lands on their first card @smoke', async ({
    page,
    admin
  }) => {
    const email = uniqueEmail('google-new');
    await page.goto('/sign-in');
    await google(page).click();
    await chooseAccount(page, email);
    await page.waitForURL('**/sign-in/google');
    await page.waitForURL('**/your-way', { timeout: 20_000 });
    await toFirstCard(page);
    expect((await apiCaller(page)('GET', '/api/v1/me')).json().user.email).toBe(email);
    expect((await userRow(email, admin.call))?.status).toBe('active');
  });

  test('an existing account signs in with Google to the same account @C-SIGNIN-05', async ({
    learner,
    browser,
    admin
  }) => {
    const before = await userRow(learner.email, admin.call);
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto('/sign-in');
    await google(page).click();
    await chooseAccount(page, learner.email);
    await toFirstCard(page);
    expect((await apiCaller(page)('GET', '/api/v1/me')).json().user.id).toBe(before!.id);
    await ctx.close();
  });

  test(
    'closing Google without choosing an account comes back to the ways in, with no error and Google in focus (R149)',
    { tag: ['@regression', '@C-SIGNIN-06'] },
    async ({ page }) => {
      await page.goto('/sign-in');
      await google(page).click();
      await page.waitForURL('**/api/v1/auth/google/dev-account**');
      await page.getByRole('button', { name: 'Cancel' }).click();
      // Not a failure: no alert and no Try again page, the ways in again with a quiet line (decision 0188)
      await expect(page).toHaveURL(/\/sign-in$/);
      await expect(page.getByText('No account chosen. Try again, or use a code instead.')).toHaveAttribute(
        'role',
        'status'
      );
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(google(page)).toBeFocused();
      await expect(page.getByRole('button', { name: 'Sign in with an email code' })).toBeVisible();
    }
  );

  test.describe('with a failing answer from the server', () => {
    // Once the service worker controls the page, Safari's requests to /api no longer pass the test's route (R72)
    test.use({ serviceWorkers: 'block' });
    test(
      'a Google sign-in that fails offers Try again and the email code (R218)',
      { tag: ['@regression', '@C-SIGNIN-06'] },
      async ({ page }) => {
        await page.route('**/api/v1/auth/google/collect', (route) =>
          route.fulfill({ status: 400, json: { error: 'GOOGLE_FAILED', message: 'Google sign-in did not work.' } })
        );
        await page.goto('/sign-in');
        await google(page).click();
        await chooseAccount(page, uniqueEmail('google-failed'));
        await expect(page.getByRole('alert')).toHaveText('Google sign‑in didn’t work. Try again.');
        await page.getByRole('button', { name: 'Sign in with an email code' }).click();
        await expect(page).toHaveURL(/\/sign-in\/email$/);
      }
    );
  });

  test(
    'when Google finishes in another browser view, the app that started it is signed in (R464)',
    { tag: '@regression' },
    async ({ page, browser }) => {
      // An installed iPhone app opens Google in a sheet that does not share the app's storage or cookies.
      const email = uniqueEmail('google-sheet');
      await page.goto('/sign-in');
      // Loading the local chooser leaves the attempt open. Aborting it let Chrome's error page interrupt the return.
      await google(page).click();
      await page.waitForURL('**/api/v1/auth/google/dev-account**');
      const googleUrl = page.url();
      await page.goto('/sign-in');
      expect((await apiCaller(page)('GET', '/api/v1/me')).status).toBe(401);

      const sheetContext = await browser.newContext();
      const sheet = await sheetContext.newPage();
      await sheet.goto(googleUrl);
      await chooseAccount(sheet, email);
      await sheet.waitForURL('**/sign-in/google');
      await expect(sheet.getByText('You’re signed in with Google')).toBeVisible();
      expect((await apiCaller(sheet)('GET', '/api/v1/me')).status).toBe(401);
      await sheetContext.close();

      // Back in the app: it collects the sign-in when it is shown again.
      await page.evaluate(() => dispatchEvent(new Event('focus')));
      await toFirstCard(page);
      expect((await apiCaller(page)('GET', '/api/v1/me')).json().user.email).toBe(email);
    }
  );

  test('Google answering twice signs in once and breaks nothing', async ({ page }) => {
    const email = uniqueEmail('google-twice');
    await page.goto('/sign-in');
    await google(page).click();
    await page.waitForURL('**/api/v1/auth/google/dev-account**');
    await page.fill('#google-email', email);
    const answered = page.waitForRequest('**/api/v1/auth/google/callback**');
    await page.getByRole('button', { name: 'Continue' }).click();
    const callback = (await answered).url();
    await toFirstCard(page);
    const repeat = await page.request.get(callback, { maxRedirects: 0 });
    expect(repeat.status()).toBe(303);
    expect(repeat.headers().location).toMatch(/\/sign-in\/google$/);
    expect((await apiCaller(page)('GET', '/api/v1/me')).json().user.email).toBe(email);
  });

  test('only the app that started a sign-in can collect it @C-SIGNIN-05', async ({ page, browser }) => {
    await page.goto('/sign-in');
    const call = apiCaller(page);
    const handoff = [...crypto.getRandomValues(new Uint8Array(32))]
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    const started = await call('POST', '/api/v1/auth/google/start', { handoff });
    expect(started.status).toBe(200);
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await otherPage.goto('/sign-in');
    const otherCall = apiCaller(otherPage);
    expect((await otherCall('POST', '/api/v1/auth/google/collect', { handoff: 'b'.repeat(64) })).status).toBe(410);
    await other.close();
    // Not answered yet: the app that started it is told to wait.
    expect((await call('POST', '/api/v1/auth/google/collect', { handoff })).status).toBe(202);
  });

  test('while sign-up is paused, a new Google account gets a kind no and an existing one signs in @C-SIGNIN-07', async ({
    learner,
    browser,
    admin
  }) => {
    await setSignUp(admin.call, 'paused');
    const fresh = uniqueEmail('google-paused');
    for (const [email, signsIn] of [
      [fresh, false],
      [learner.email, true]
    ] as const) {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      await page.goto('/sign-in');
      await expect(page.getByText('New sign‑ups are paused for now.', { exact: false })).toBeVisible();
      await google(page).click();
      await chooseAccount(page, email);
      if (signsIn) await toFirstCard(page);
      else {
        await expect(page.getByRole('heading', { name: 'New sign‑ups are paused' })).toBeVisible();
        await expect(page).toHaveURL(/\/sign-in$/);
        await expect(
          page.getByText(
            'Fluent isn’t opening new accounts for now, so we couldn’t create yours. Nothing went wrong on your side. Please try again later.'
          )
        ).toBeVisible();
        await expect(page.getByText('Already use Fluent? Sign in with the account you used before.')).toBeVisible();
        await page.getByRole('button', { name: 'Use another account' }).click();
        await expect(google(page)).toBeVisible();
      }
      await ctx.close();
    }
    expect(await userRow(fresh, admin.call)).toBeUndefined();
  });

  test(
    'paused sign-ups use the browser language and fall back to English (R219)',
    { tag: '@regression' },
    async ({ browser, admin }) => {
      await setSignUp(admin.call, 'paused');
      for (const [locale, title, existing] of [
        ['pt-BR', 'Novos cadastros estão pausados', 'Já usa o Fluent?'],
        ['es-MX', 'Los registros nuevos están en pausa', '¿Ya usas Fluent?'],
        ['fr-CA', 'Les inscriptions sont en pause', 'Vous utilisez déjà Fluent'],
        ['de-DE', 'New sign‑ups are paused', 'Already use Fluent?']
      ] as const) {
        const ctx = await browser.newContext({ locale });
        const page = await ctx.newPage();
        await page.goto('/sign-in');
        await page.locator('button.google').click();
        await chooseAccount(page, uniqueEmail(`google-paused-${locale}`));
        await expect(page.getByRole('heading', { name: title })).toBeVisible();
        await expect(page.getByText(existing, { exact: false })).toBeVisible();
        // A plain no, with no joke (decision 0188)
        await expect(page.getByText('rain', { exact: false })).toHaveCount(0);
        await ctx.close();
      }
    }
  );

  test('a blocked account cannot sign in with Google @C-SIGNIN-09', async ({ learner, browser, admin }) => {
    const { id } = (await userRow(learner.email, admin.call))!;
    expect((await admin.call('PATCH', `/api/v1/admin/users/${id}`, { status: 'blocked' })).status).toBe(200);
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto('/sign-in');
    await google(page).click();
    await chooseAccount(page, learner.email);
    await expect(page.getByRole('alert')).toHaveText('This account can’t sign in to Fluent.');
    await ctx.close();
    expect((await admin.call('PATCH', `/api/v1/admin/users/${id}`, { status: 'active' })).status).toBe(200);
  });

  test('an address Google has not confirmed is refused', async ({ page }) => {
    await page.goto('/sign-in');
    await google(page).click();
    await chooseAccount(page, uniqueEmail('unverified'));
    await expect(page.getByRole('alert')).toHaveText(
      'Google hasn’t confirmed this account’s email address. Use a code by email instead.'
    );
  });

  test('an administrator signs in to the admin with Google', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    await page.goto('/admin/');
    await page.getByRole('button', { name: 'Continue with Google' }).click();
    await chooseAccount(page, 'owner@example.com');
    await page.waitForURL('**/admin/**');
    await expect(page.getByRole('heading', { name: 'Who can join' })).toBeVisible({ timeout: 15_000 });
    await ctx.close();
  });
});

test.describe('privacy policy', () => {
  test('opens without signing in, at the address Google links to', async ({ page }) => {
    const res = await page.goto('/privacy');
    expect(res?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: 'Fluent privacy policy' })).toBeVisible();
    await expect(page.getByText('Your study progress lives on your phone first', { exact: false })).toBeVisible();
    await expect(page.getByText('the editor never sees it', { exact: false })).toBeVisible();
  });

  test('opens from a phone where the app is installed, instead of the app', async ({ learner: { page } }) => {
    await offlineReady(page);
    await page.goto('/privacy');
    await expect(page.getByRole('heading', { name: 'Fluent privacy policy' })).toBeVisible();
  });
});

test('the Google button keeps its own Day and Night colours and a local mark on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/sign-in');
  const button = google(page);
  for (const [colorScheme, fill, line, ink] of [
    ['light', 'rgb(255, 255, 255)', 'rgb(116, 119, 117)', 'rgb(31, 31, 31)'],
    ['dark', 'rgb(19, 19, 20)', 'rgb(142, 145, 143)', 'rgb(227, 227, 227)']
  ] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(button).toHaveCSS('background-color', fill);
    await expect(button).toHaveCSS('border-top-color', line);
    await expect(button).toHaveCSS('color', ink);
    await expect(button).toHaveCSS('font-size', '14px');
    await expect(button.locator('img')).toHaveJSProperty('complete', true);
    expect(
      await button
        .locator('img')
        .evaluate((img: HTMLImageElement) => img.naturalWidth > 0 && new URL(img.src).origin === location.origin)
    ).toBe(true);
    await expect(page.locator('.to-email')).toBeVisible();
  }
});

test('privacy explains retention in the chosen language at 200% text', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  for (const [lang, retention] of [
    ['en', 'a sent report for 13 months and a tap for three calendar months'],
    ['pt-BR', 'cada relato enviado por 13 meses e cada toque por três meses'],
    ['es', 'cada informe enviado durante 13 meses y cada toque durante tres meses'],
    ['fr', 'chaque signalement envoyé 13 mois et chaque appui trois mois']
  ] as const) {
    const reply = await page.goto('/privacy?lang=' + lang);
    expect(reply?.headers()['content-language']).toBe(lang);
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    await expect(page.locator('main')).toContainText(retention);
    await expect(page.locator('main')).toContainText('35');
    expect(
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
        return document.documentElement.scrollWidth;
      })
    ).toBe(320);
  }
});

test('a busy Google returns to Fluent with a way to use an email code @C-SIGNIN-06', async ({ page }) => {
  await page.goto('/sign-in');
  await google(page).click();
  await page.waitForURL('**/api/v1/auth/google/dev-account**');
  const state = new URL(page.url()).searchParams.get('state');
  await page.goto('/api/v1/auth/google/callback?error=rate_limit_exceeded&state=' + state);
  await expect(page.getByText('Google is busy. You can use an email code instead.')).toBeVisible();
  await page.locator('.actions .btn-text').click();
  await expect(page.locator('#email')).toBeVisible();
});

test('at 390 points both sign-in options and the saving notice read together in every language', async ({
  browser
}) => {
  for (const [, locale] of LANGUAGES) {
    const context = await browser.newContext({ locale, viewport: { width: 390, height: 844 } });
    try {
      await speaks(context, [locale]);
      const page = await context.newPage();
      await page.goto('/sign-in');
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      const email = page.locator('.to-email');
      await expect(email).toBeInViewport({ ratio: 1 });
      await page.evaluate(() => document.fonts.ready.then(() => {}));
      await screenSettled(page);
      const issues = await page.locator('.ways').evaluate((el) => {
        const box = (sel: string) => el.querySelector(sel)!.getBoundingClientRect();
        const title = box('h1');
        const google = box('.google');
        const email = box('.to-email');
        const note = box('.privacy');
        const messages: string[] = [];
        if ([google, email, note].some((r) => Math.abs(r.left - title.left) > 1)) messages.push('leading edge');
        if (Math.abs(google.right - email.right) > 1 || Math.min(google.height, email.height) < 44)
          messages.push('targets');
        const gap = email.top - google.bottom;
        if (gap < 8 || gap > 16 || note.top - email.bottom > 32 || note.top < email.bottom || note.bottom > innerHeight)
          messages.push('grouping');
        if (getComputedStyle(el.querySelector('.privacy')!).textAlign === 'center') messages.push('notice alignment');
        return messages;
      });
      expect.soft(issues, locale).toEqual([]);
      await expect(email.locator('svg')).toHaveAttribute('aria-hidden', 'true');
      await email.click();
      await expect(page.locator('#email')).toHaveAttribute('autocomplete', 'email');
    } finally {
      await context.close();
    }
  }
});
