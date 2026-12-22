/**
 * Sign-in and open sign-up (decisions 0008 and 0014): codes, the human check, limits, sign-up modes,
 * blocking, signing out.
 */
import type { Browser, BrowserContext, Page } from '@playwright/test';
import {
  apiCaller,
  codeCount,
  codeLanguage,
  d1,
  DUMMY_TOKEN,
  fakeHumanCheck,
  heroText,
  nextCode,
  openTab,
  screenSettled,
  showMeaning,
  signIn,
  signInByApi,
  swipeCard,
  toCodeSignIn,
  toFirstCard,
  uniqueEmail,
  wait,
  adminAccount
} from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

/** A code request body; pass null for no human-check token */
const request = (email: string, humanCheck: string | null = DUMMY_TOKEN) => ({
  email,
  ...(humanCheck ? { humanCheck } : {})
});

/** Opens the code way in: Sign in, then the text button under Continue with Google */
async function openSignIn(page: Page): Promise<void> {
  await page.goto('/sign-in');
  await toCodeSignIn(page);
  await expect(page.locator('#email')).toBeVisible();
}

async function sendCode(page: Page, email: string): Promise<void> {
  await page.fill('#email', email);
  await page.click('button[type=submit]');
}

/** Requests that carry a test network get the production limits on the local Worker (decision 0014) */
async function limitedAs(context: BrowserContext, network: string): Promise<void> {
  await context.setExtraHTTPHeaders({ 'X-Fluent-Test-Network': network });
}

async function setSignUp(
  call: ReturnType<typeof apiCaller>,
  patch: { signUp?: string; dailyCap?: number }
): Promise<void> {
  const res = await call('PATCH', '/api/v1/admin/settings', patch);
  expect(res.status, res.body).toBe(200);
}

test.describe('open sign-up', () => {
  test('a new address becomes an account by confirming its code, and Your way comes before the first card @smoke @C-SIGNIN-01', async ({
    page
  }) => {
    const email = uniqueEmail('new-learner');
    await openSignIn(page);
    await expect(page.getByText('New sign‑ups are paused')).toHaveCount(0);
    const seen = codeCount(email);
    await sendCode(page, email);
    await page.waitForURL('**/sign-in/code');
    await expect(page.getByText(email)).toBeVisible();
    await page.locator('.hidden-input').fill(await nextCode(email, seen));
    await page.waitForURL('**/your-way');
    await toFirstCard(page);
    const [row] = d1(`SELECT role, status FROM users WHERE email = '${email}'`) as { role: string; status: string }[];
    expect(row).toEqual({ role: 'learner', status: 'active' });
  });

  test('asking for a code creates no account @C-SIGNIN-01', async ({ page }) => {
    const email = uniqueEmail('only-asked');
    await openSignIn(page);
    const call = apiCaller(page);
    const seen = codeCount(email);
    expect((await call('POST', '/api/v1/auth/request', request(email))).status).toBe(200);
    await nextCode(email, seen);
    expect(d1(`SELECT id FROM users WHERE email = '${email}'`)).toEqual([]);
  });

  test('a wrong code is refused, and the fifth wrong guess ends the code @C-SIGNIN-02', async ({ page }) => {
    const email = uniqueEmail('wrong-code');
    await openSignIn(page);
    const seen = codeCount(email);
    await sendCode(page, email);
    await page.waitForURL('**/sign-in/code');
    const code = await nextCode(email, seen);
    const wrong = code === '000000' ? '111111' : '000000';
    await page.locator('.hidden-input').fill(wrong);
    await expect(page.getByRole('alert')).toHaveText('That code isn’t right. Check it and try again.');
    await expect(page.locator('.hidden-input')).toHaveValue('');
    await expect(page.locator('.hidden-input')).toHaveAttribute('aria-invalid', 'true');
    const call = apiCaller(page);
    for (let i = 0; i < 4; i++) await call('POST', '/api/v1/auth/verify', { email, code: wrong });
    const late = await call('POST', '/api/v1/auth/verify', { email, code });
    expect(late.status).toBe(401);
    expect(late.json().error).toBe('CODE_EXPIRED');
  });

  test('a code signs in once @C-SIGNIN-02', async ({ page }) => {
    const email = uniqueEmail('once');
    await openSignIn(page);
    const call = apiCaller(page);
    const seen = codeCount(email);
    await call('POST', '/api/v1/auth/request', request(email));
    const code = await nextCode(email, seen);
    expect((await call('POST', '/api/v1/auth/verify', { email, code })).status).toBe(200);
    expect((await call('POST', '/api/v1/auth/verify', { email, code })).json().error).toBe('CODE_EXPIRED');
  });

  test('an expired code is refused with a clear message @C-SIGNIN-02', async ({ page }) => {
    const email = uniqueEmail('expired');
    await openSignIn(page);
    const seen = codeCount(email);
    await sendCode(page, email);
    await page.waitForURL('**/sign-in/code');
    const code = await nextCode(email, seen);
    d1(`UPDATE otp_challenges SET expires_at = 0 WHERE consumed_at IS NULL AND created_at > ${Date.now() - 60_000}`);
    await page.locator('.hidden-input').fill(code);
    await expect(page.getByRole('alert')).toHaveText('This code has expired. Request a new one.');
  });

  test('Resend waits a minute and either of the last two codes works once', async ({ page }) => {
    await page.clock.install();
    const email = uniqueEmail('resend');
    await openSignIn(page);
    const seen = codeCount(email);
    await sendCode(page, email);
    await page.waitForURL('**/sign-in/code');
    const first = await nextCode(email, seen);
    const resend = page.locator('button.link').first();
    await expect(resend).toBeDisabled();
    await expect(resend).toHaveText(/Resend code in \d+\u00a0s/);
    await page.clock.fastForward(61_000);
    await expect(resend).toHaveText('Resend code');
    await resend.click();
    await expect(page.locator('.toast')).toContainText('A new code is on its way.');
    const second = await nextCode(email, seen + 1);
    const call = apiCaller(page);
    await page.locator('.hidden-input').fill(first);
    await toFirstCard(page);
    expect((await call('POST', '/api/v1/auth/verify', { email, code: second })).status).toBe(401);
  });
});

/** Opens the code screen for a new address and returns the code the Worker sent it */
async function codeScreen(page: Page, name: string): Promise<string> {
  const email = uniqueEmail(name);
  await openSignIn(page);
  const seen = codeCount(email);
  await sendCode(page, email);
  await page.waitForURL('**/sign-in/code');
  return nextCode(email, seen);
}

test.describe('the code field', () => {
  test('opens the phone’s number keyboard, never zooms in on iOS and keeps only digits', async ({ page }) => {
    await codeScreen(page, 'digits-only');
    const field = page.locator('.hidden-input');
    await expect(field).toHaveAttribute('inputmode', 'numeric');
    await expect(field).toHaveAttribute('autocomplete', 'one-time-code');
    await expect(field).toHaveAttribute('enterkeyhint', 'done');
    // iOS zooms into a field whose text is under 16px
    expect(await field.evaluate((input) => parseFloat(getComputedStyle(input).fontSize))).toBeGreaterThanOrEqual(16);
    // An Android keyboard's dash and dot keys, and a letter from a hardware keyboard, put nothing in the field
    await field.pressSequentially('4-a8.2 b');
    await expect(field).toHaveValue('482');
    await expect(page.locator('.box.filled')).toHaveCount(3);
  });

  test(
    'the field stays a real, visible input under the boxes, so iPhone shows Paste on a long press (R285)',
    { tag: '@regression' },
    async ({ page }) => {
      await codeScreen(page, 'paste-menu');
      const field = page.locator('.hidden-input');
      await field.scrollIntoViewIfNeeded();
      // iOS Safari offers its Paste callout only for an input it paints and lets be selected: not opacity 0,
      // not pointer-events or user-select none. The digits hide through a transparent colour instead.
      const style = await field.evaluate((input) => {
        const s = getComputedStyle(input);
        const box = input.getBoundingClientRect();
        const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return {
          opacity: s.opacity,
          visibility: s.visibility,
          pointerEvents: s.pointerEvents,
          userSelect: s.userSelect || s.webkitUserSelect,
          color: s.color,
          caret: s.caretColor,
          onTop: top === input
        };
      });
      expect(style.opacity).toBe('1');
      expect(style.visibility).toBe('visible');
      expect(style.pointerEvents).not.toBe('none');
      expect(style.userSelect).not.toBe('none');
      expect(style.color).toBe('rgba(0, 0, 0, 0)');
      expect(style.caret).toBe('rgba(0, 0, 0, 0)');
      // A tap or long press lands on the input itself, never on a box beside it
      expect(style.onTop).toBe(true);
    }
  );
});

test.describe('pasting a code', () => {
  test(
    'a code pasted with Ctrl or Cmd+V signs in as copied from the email: with its space, among other words, over digits already typed (R111)',
    { tag: ['@regression', '@C-SIGNIN-03'] },
    async ({ page, context, browserName }) => {
      const code = await codeScreen(page, 'paste-code');
      const field = page.locator('.hidden-input');
      await field.pressSequentially('99');
      await expect(page.locator('.box.filled')).toHaveCount(2);
      // A code shown as two groups of three, copied with the line around it, which brings words and other numbers
      const copied = `Your verification code: ${code.slice(0, 3)} ${code.slice(3)}\n\nIt expires in 10 minutes and works once.`;
      if (browserName === 'chromium') {
        await context.grantPermissions(['clipboard-read', 'clipboard-write']);
        await page.evaluate((text) => navigator.clipboard.writeText(text), copied);
        await field.press('ControlOrMeta+V');
      } else {
        // WebKit's test browser cannot reach the system clipboard: the page gets the same paste event Safari sends
        await field.evaluate((input, text) => {
          const data = new DataTransfer();
          data.setData('text/plain', text);
          input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
        }, copied);
      }
      await page.waitForURL('**/your-way');
    }
  );

  test('a code a keyboard or the phone fills in at once signs in, with a dash or spaces in it @C-SIGNIN-03', async ({
    page
  }) => {
    const code = await codeScreen(page, 'autofill-code');
    // Android keyboards offer a copied code as a suggestion, and iOS offers a code from Mail or Messages above the
    // keyboard: either inserts the whole text in one go, as it was copied
    await page.locator('.hidden-input').focus();
    await page.keyboard.insertText(` ${code.slice(0, 3)}-${code.slice(3)} `);
    await page.waitForURL('**/your-way');
  });
});

test.describe('sign-in email language', () => {
  test.use({ locale: 'pt-BR' });

  test('follows the language the sign-in screen shows, which follows the browser', async ({ page }) => {
    await openSignIn(page);
    await expect(page.getByRole('button', { name: 'Enviar código' })).toBeVisible();
    const email = uniqueEmail('portugues');
    const seen = codeCount(email);
    await sendCode(page, email);
    await nextCode(email, seen);
    expect(codeLanguage(email)).toBe('pt-BR');
  });

  test('without a language from the screen, the browser’s Accept-Language decides', async ({ page }) => {
    await openSignIn(page);
    const email = uniqueEmail('espanol');
    const seen = codeCount(email);
    await apiCaller(page)('POST', '/api/v1/auth/request', request(email), { 'Accept-Language': 'es-MX,es;q=0.9' });
    await nextCode(email, seen);
    expect(codeLanguage(email)).toBe('es');
  });
});

test.describe('human check', () => {
  test('runs invisibly and sends one token per code', async ({ page }) => {
    const email = uniqueEmail('check-ok');
    await openSignIn(page);
    const tokens: string[] = [];
    page.on(
      'request',
      (r) => r.url().endsWith('/api/v1/auth/request') && tokens.push(JSON.parse(r.postData() ?? '{}').humanCheck)
    );
    await sendCode(page, email);
    await page.waitForURL('**/sign-in/code');
    expect(tokens).toEqual([DUMMY_TOKEN]);
    expect(
      await page.evaluate(() => (window as unknown as { __humanChecks: number }).__humanChecks)
    ).toBeGreaterThanOrEqual(1);
  });

  test(
    'once the service worker controls the page, the check still runs and the code is sent (R8)',
    {
      tag: '@regression'
    },
    async ({ page }) => {
      await openSignIn(page);
      await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: 20_000 });
      await page.reload();
      await expect(page.locator('#email')).toBeVisible();
      const email = uniqueEmail('check-controlled');
      const seen = codeCount(email);
      await sendCode(page, email);
      await page.waitForURL('**/sign-in/code', { timeout: 20_000 });
      await nextCode(email, seen);
      expect(
        await page.evaluate(() => (window as unknown as { __humanChecks: number }).__humanChecks)
      ).toBeGreaterThanOrEqual(1);
    }
  );

  test('a failed check sends no code and says why', async ({ page, context }) => {
    await fakeHumanCheck(context, { fail: true });
    const email = uniqueEmail('check-fails');
    await openSignIn(page);
    await sendCode(page, email);
    await expect(page.getByRole('alert')).toHaveText(
      'We couldn’t confirm this request. Check your connection and try again.',
      { timeout: 40_000 }
    );
    expect(codeCount(email)).toBe(0);
  });

  test(
    'a check that cannot load sends no code and says why beside the button, without marking the address wrong (R150)',
    { tag: '@regression' },
    async ({ page, context }) => {
      await fakeHumanCheck(context, { unreachable: true });
      const email = uniqueEmail('check-blocked');
      await openSignIn(page);
      await sendCode(page, email);
      const failure = page.getByRole('alert');
      await expect(failure).toHaveText('We couldn’t confirm this request. Check your connection and try again.');
      expect(codeCount(email)).toBe(0);
      // The address was fine: it stays, unmarked, and the message sits above the button that tries again
      const field = page.locator('#email');
      await expect(field).toHaveValue(email);
      await expect(field).toHaveAttribute('aria-invalid', 'false');
      await expect(field).not.toHaveAttribute('aria-describedby');
      const [said, button] = await Promise.all([
        failure.boundingBox(),
        page.locator('button[type=submit]').boundingBox()
      ]);
      expect(said!.y).toBeLessThan(button!.y);
      expect(said!.y).toBeGreaterThan((await field.boundingBox())!.y);
    }
  );

  test('the Worker refuses requests without a valid token, the same for every address @C-SIGNIN-10', async ({
    page,
    admin
  }) => {
    await openSignIn(page);
    const call = apiCaller(page);
    for (const email of [uniqueEmail('no-token'), 'owner@example.com']) {
      for (const token of [null, 'forged-token']) {
        const res = await call('POST', '/api/v1/auth/request', request(email, token));
        expect(res.status).toBe(403);
        expect(res.json().error).toBe('HUMAN_CHECK_FAILED');
      }
    }
    const report = (await admin.call('GET', '/api/v1/admin/security')).json();
    expect(report.humanCheck).toBe(true);
    expect(report.days[0].events['code.refusedByCheck']).toBeGreaterThanOrEqual(4);
  });
});

test.describe('limits', () => {
  test('one code a minute per address, shown with the wait @C-SIGNIN-10', async ({ page, context }) => {
    await limitedAs(context, `minute-${Date.now()}`);
    const email = uniqueEmail('minute');
    await openSignIn(page);
    await sendCode(page, email);
    await page.waitForURL('**/sign-in/code');
    await page.getByText('Change email').click();
    await page.waitForURL('**/sign-in/email');
    await page.click('button[type=submit]');
    await expect(page.getByRole('alert')).toHaveText(/^Too many codes for now\. Try again in \d+\u00a0s\.$/);
    const res = await apiCaller(page)('POST', '/api/v1/auth/request', request(email));
    expect(res.status).toBe(429);
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });

  test('ten new addresses an hour from one network, even from fresh browsers @C-SIGNIN-10', async ({
    page,
    context
  }) => {
    await limitedAs(context, `new-${Date.now()}`);
    await openSignIn(page);
    const call = apiCaller(page);
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      await context.clearCookies(); // a script throws its browser key away every time
      statuses.push((await call('POST', '/api/v1/auth/request', request(uniqueEmail(`burst${i}`)))).status);
    }
    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(200));
    expect(statuses[10]).toBe(429);
  });

  test(
    'two addresses per browser, then a 15-minute wait for a third; resending to either still works (R6)',
    { tag: '@regression' },
    async ({ page, context }) => {
      const started = Date.now();
      await limitedAs(context, `browser-${started}`);
      await openSignIn(page);
      const [first, second, third] = [uniqueEmail('first'), uniqueEmail('second'), uniqueEmail('third')];
      for (const email of [first, second]) {
        await page.fill('#email', email);
        const seen = codeCount(email);
        await page.click('button[type=submit]');
        await page.waitForURL('**/sign-in/code');
        await nextCode(email, seen);
        await page.getByText('Change email').click();
        await page.waitForURL('**/sign-in/email');
      }
      expect((await context.cookies()).some((c) => c.name.endsWith('fluent_browser') && c.httpOnly)).toBe(true);
      await sendCode(page, third);
      await expect(page.getByRole('alert')).toHaveText(
        'This browser already asked for codes for two addresses. Sign in with one of them, or try a new address in 15 min.'
      );
      expect(codeCount(third)).toBe(0);
      // Forward to the code screen of the second address: its Resend keeps the usual one-minute countdown.
      await page.goForward();
      await page.waitForURL('**/sign-in/code');
      await expect(page.locator('button.link').first()).toHaveText(/^Resend code( in \d+\u00a0s)?$/);
      // A minute later, resending to an address this browser already used is allowed; a third address is not.
      d1(
        `UPDATE rate_limits SET window_start = window_start - 61000 WHERE bucket LIKE 'code-address-minute:%' AND window_start >= ${started}`
      );
      const call = apiCaller(page);
      const seen = codeCount(second);
      expect((await call('POST', '/api/v1/auth/request', request(second))).status).toBe(200);
      await nextCode(second, seen);
      const refused = await call('POST', '/api/v1/auth/request', request(third));
      expect(refused.status).toBe(429);
      expect(refused.json().error).toBe('BROWSER_LIMIT');
      expect(refused.json().retryAfter).toBeGreaterThan(14 * 60);
    }
  );

  test('the wait ends 15 minutes after the second address, and another browser is not held back', async ({
    page,
    context,
    browser
  }) => {
    const network = `browser-wait-${Date.now()}`;
    await limitedAs(context, network);
    await openSignIn(page);
    const call = apiCaller(page);
    const started = Date.now();
    expect((await call('POST', '/api/v1/auth/request', request(uniqueEmail('w1')))).status).toBe(200);
    expect((await call('POST', '/api/v1/auth/request', request(uniqueEmail('w2')))).status).toBe(200);
    expect((await call('POST', '/api/v1/auth/request', request(uniqueEmail('w3')))).json().error).toBe('BROWSER_LIMIT');

    const other = await browser.newContext();
    await fakeHumanCheck(other);
    await limitedAs(other, network);
    const otherPage = await other.newPage();
    await otherPage.goto('/sign-in');
    expect((await apiCaller(otherPage)('POST', '/api/v1/auth/request', request(uniqueEmail('elsewhere')))).status).toBe(
      200
    );
    await other.close();

    // Fifteen minutes pass for this browser
    d1(
      `UPDATE rate_limits SET window_start = window_start - 900000 WHERE bucket LIKE 'code-browser:%' AND window_start >= ${started}`
    );
    expect((await call('POST', '/api/v1/auth/request', request(uniqueEmail('w4')))).status).toBe(200);
  });

  test('a browser key the Worker did not sign counts as a new browser, which needs the human check', async ({
    page,
    context
  }) => {
    await limitedAs(context, `forged-${Date.now()}`);
    await openSignIn(page);
    const call = apiCaller(page);
    const forged = 'fluent_browser=00000000-0000-4000-8000-000000000000.' + '0'.repeat(32);
    const noCheck = await call('POST', '/api/v1/auth/request', request(uniqueEmail('forged'), null), {
      Cookie: forged
    });
    expect(noCheck.status).toBe(403);
    await context.addCookies([
      { name: 'fluent_browser', value: forged.split('=')[1]!, url: test.info().project.use.baseURL! }
    ]);
    const withCheck = await call('POST', '/api/v1/auth/request', request(uniqueEmail('forged-ok')));
    expect(withCheck.status).toBe(200);
    const key = (await context.cookies()).find((c) => c.name === 'fluent_browser')!.value;
    expect(key).not.toBe(forged.split('=')[1]);
  });

  test('sixty code checks an hour from one network, counted in the database @C-SIGNIN-10', async ({
    page,
    context
  }) => {
    const started = Date.now();
    await limitedAs(context, `verify-${started}`);
    await openSignIn(page);
    const call = apiCaller(page);
    for (let i = 0; i < 3; i++)
      expect((await call('POST', '/api/v1/auth/verify', { email: uniqueEmail('guess'), code: '123456' })).status).toBe(
        401
      );
    const rows = d1(
      `SELECT bucket, count FROM rate_limits WHERE bucket LIKE 'verify-network-hour:%' AND window_start >= ${started}`
    ) as { bucket: string; count: number }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]!.count).toBe(3);
    // Fast-forward the hour's count instead of making sixty requests (the edge limiter would stop them first).
    d1(`UPDATE rate_limits SET count = 60 WHERE bucket = '${rows[0]!.bucket}'`);
    const refused = await call('POST', '/api/v1/auth/verify', { email: uniqueEmail('guess'), code: '123456' });
    expect(refused.status).toBe(429);
    expect(refused.json().retryAfter).toBeGreaterThan(3500);
  });

  test('a flood is turned away at the edge, before it reaches the database', async ({ context }) => {
    await limitedAs(context, `flood-${Date.now()}`);
    const statuses: number[] = [];
    for (let i = 0; i < 30; i++) {
      const res = await context.request.post('/api/v1/auth/request', {
        headers: { Origin: new URL(test.info().project.use.baseURL!).origin },
        data: {}
      });
      statuses.push(res.status());
    }
    // Malformed requests get 400 while the edge limiter lets them through (20 a minute), then 429.
    expect(statuses.slice(0, 20)).toEqual(Array(20).fill(400));
    expect(statuses.slice(20)).toEqual(Array(10).fill(429));
  });
});

/**
 * Production's sign-in options while an administrator relays codes (OTP_DELIVERY admin-relay): email codes are by
 * invitation only. The local Worker logs codes instead, so the answer is changed on the way to the page.
 */
async function codesRelayed(context: BrowserContext): Promise<void> {
  await context.route('**/api/v1/auth/options', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), signUp: 'invite' } });
  });
}

test.describe('codes relayed by an administrator', () => {
  // Safari lets no test change an answer once the service worker controls the page, and each sign-in screen asks
  // for the options again, so the routed answer would reach only the first screen.
  test.use({ serviceWorkers: 'block' });

  test(
    'Sign in leads with Google, and a new address learns the code comes from whoever invited it, not by email (R72)',
    { tag: '@regression' },
    async ({ page, context }) => {
      await codesRelayed(context);
      await page.goto('/sign-in');
      await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
      await expect(page.locator('#email'), 'no email field that promises a code by email').toHaveCount(0);
      await expect(page.locator('.to-email svg'), 'a relayed invitation never suggests checking email').toHaveCount(0);
      await page.getByRole('button', { name: 'I have an invitation code' }).click();
      await page.waitForURL('**/sign-in/email');
      await expect(page.getByRole('heading', { name: 'Invitation code' })).toBeVisible();
      await expect(page.getByText('The person who invited you will give you a 6‑digit code.')).toBeVisible();
      await expect(page.getByText('No invitation? Use Continue with Google on the previous screen.')).toBeVisible();
      await page.fill('#email', uniqueEmail('not-invited'));
      await page.click('button[type=submit]');
      await page.waitForURL('**/sign-in/code');
      await expect(page.getByRole('heading', { name: 'Enter your code' })).toBeVisible();
      await expect(page.getByText('Check your email')).toHaveCount(0);
      await expect(page.getByText('The person who invited you will give you the 6‑digit code for')).toBeVisible();
      await expect(page.getByText('No invitation? Go back and use Continue with Google.')).toBeVisible();
    }
  );
  test(
    'where Google sign-ups are paused too, the invitation screens send no one to Google: they say sign-ups are paused (R79)',
    { tag: '@regression' },
    async ({ page, context }) => {
      await context.route('**/api/v1/auth/options', async (route) => {
        const response = await route.fetch();
        const options = await response.json();
        await route.fulfill({ response, json: { ...options, signUp: 'invite', google: { signUp: 'paused' } } });
      });
      await page.goto('/sign-in');
      await page.getByRole('button', { name: 'I have an invitation code' }).click();
      await page.waitForURL('**/sign-in/email');
      await expect(page.getByRole('heading', { name: 'Invitation code' })).toBeVisible();
      await expect(page.getByText('No invitation? New sign‑ups are paused for now.')).toBeVisible();
      await expect(page.getByText('Continue with Google', { exact: false })).toHaveCount(0);
      await page.fill('#email', uniqueEmail('paused-not-invited'));
      await page.click('button[type=submit]');
      await page.waitForURL('**/sign-in/code');
      await screenSettled(page);
      await expect(page.getByText('No invitation? New sign‑ups are paused for now.')).toBeVisible();
      await expect(page.getByText('Continue with Google', { exact: false })).toHaveCount(0);
    }
  );
});

test(
  'the code screen keeps me in Fluent for every email provider (R135)',
  { tag: '@regression' },
  async ({ browser }) => {
    for (const domain of ['gmail.com', 'outlook.com', 'yahoo.com', 'icloud.com', 'proton.me']) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      try {
        await fakeHumanCheck(context);
        const page = await context.newPage();
        await openSignIn(page);
        const email = uniqueEmail('code').replace('@example.com', '@' + domain);
        await sendCode(page, email);
        await page.waitForURL('**/sign-in/code');
        await expect(page.getByText(email)).toBeVisible();
        // Never a website. On Android (Chrome's tests run as a Pixel) a main provider's address gets a button that opens
        // its mail app, an intent and not an address (0492); an iPhone, and iCloud everywhere, get nothing
        const links = await page.locator('form a').evaluateAll((all) => all.map((a) => a.getAttribute('href')));
        for (const href of links) expect(href).toMatch(/^intent:\/\//);
        if (domain === 'icloud.com') expect(links).toEqual([]);
        await expect(page.locator('input[autocomplete=one-time-code]')).toBeVisible();
      } finally {
        await context.close();
      }
    }
  }
);

const ANDROID_PHONE =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';

/** The code screen for an address on `domain`, in a browser that says it is `userAgent` */
async function codeScreenAs(browser: Browser, userAgent: string, domain: string): Promise<BrowserContext> {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent });
  await fakeHumanCheck(context);
  const page = await context.newPage();
  await openSignIn(page);
  await sendCode(page, uniqueEmail('mailapp').replace('@example.com', '@' + domain));
  await page.waitForURL('**/sign-in/code');
  return context;
}

test.describe('the mail app button on Android (0492)', () => {
  test('Gmail, Outlook, Yahoo and Proton addresses get a button that opens the app, never a website', async ({
    browser
  }) => {
    for (const [domain, name] of [
      ['gmail.com', 'Gmail'],
      ['hotmail.com', 'Outlook'],
      ['yahoo.com', 'Yahoo Mail'],
      ['proton.me', 'Proton Mail']
    ] as const) {
      const context = await codeScreenAs(browser, ANDROID_PHONE, domain);
      try {
        const button = context.pages()[0]!.locator('form a.mail-app');
        await expect(button).toHaveText(`Open the ${name} app`);
        const href = await button.getAttribute('href');
        expect(href, name).toMatch(/^intent:\/\/[a-z]*#Intent;scheme=[a-z-]+;package=[a-z.]+;end$/);
        expect(href).not.toContain('http');
      } finally {
        await context.close();
      }
    }
  });

  test('an iPhone, and an address on another domain or on iCloud, get no button', async ({ browser }) => {
    for (const [userAgent, domain] of [
      [IPHONE_SAFARI, 'gmail.com'],
      [ANDROID_PHONE, 'icloud.com'],
      [ANDROID_PHONE, 'company.example']
    ] as const) {
      const context = await codeScreenAs(browser, userAgent, domain);
      try {
        const page = context.pages()[0]!;
        await expect(page.locator('input[autocomplete=one-time-code]')).toBeVisible();
        await expect(page.locator('form a')).toHaveCount(0);
      } finally {
        await context.close();
      }
    }
  });
});

test.describe('a site without a Google client', () => {
  // Safari lets no test change an answer once the service worker controls the page, and each sign-in screen asks
  // for the options again, so the routed answer would reach only the first screen.
  test.use({ serviceWorkers: 'block' });

  test('Sign in goes straight to the code way in, its only one, with no way back to a Google button', async ({
    page,
    context
  }) => {
    await context.route('**/api/v1/auth/options', async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...(await response.json()), google: null } });
    });
    await page.goto('/sign-in');
    await page.waitForURL('**/sign-in/email');
    await expect(page.locator('#email')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Back' })).toHaveCount(0);
  });
});

test.describe('sign-up modes', () => {
  test.afterEach(async ({ admin }) => {
    await setSignUp(admin.call, { signUp: 'open', dailyCap: 100_000 });
  });

  test('paused: new addresses get no code, accounts still sign in, and the screen says so @C-SIGNIN-07', async ({
    page,
    admin,
    browser
  }) => {
    const existing = uniqueEmail('before-pause');
    {
      const ctx = await browser.newContext();
      await fakeHumanCheck(ctx);
      const p = await ctx.newPage();
      await p.goto('/sign-in');
      const call = apiCaller(p);
      const seen = codeCount(existing);
      await call('POST', '/api/v1/auth/request', request(existing));
      await call('POST', '/api/v1/auth/verify', { email: existing, code: await nextCode(existing, seen) });
      await ctx.close();
    }
    await setSignUp(admin.call, { signUp: 'paused' });
    await openSignIn(page);
    await expect(
      page.getByText('New sign‑ups are paused for now. If you already use Fluent, sign in as usual.')
    ).toBeVisible();
    const fresh = uniqueEmail('while-paused');
    await sendCode(page, fresh);
    await page.waitForURL('**/sign-in/code');
    // The answer is the same for every address (decision 0014), so the code screen says why a code may not come.
    await expect(
      page.getByText(
        'No code? While new sign‑ups are paused, codes go only to addresses that already have a Fluent account.'
      )
    ).toBeVisible();
    await wait(1500);
    expect(codeCount(fresh)).toBe(0);
    const seen = codeCount(existing);
    expect((await apiCaller(page)('POST', '/api/v1/auth/request', request(existing))).status).toBe(200);
    await nextCode(existing, seen);
  });

  test(
    'a code sent just before sign-ups were paused creates no account, and the person is told why (R32)',
    { tag: '@regression' },
    async ({ page, admin }) => {
      const email = uniqueEmail('code-then-pause');
      await openSignIn(page);
      const seen = codeCount(email);
      await sendCode(page, email);
      await page.waitForURL('**/sign-in/code');
      const code = await nextCode(email, seen);
      await setSignUp(admin.call, { signUp: 'paused' });
      await page.locator('.hidden-input').fill(code);
      await expect(page.getByRole('heading', { name: 'New sign‑ups are paused' })).toBeVisible();
      expect(d1(`SELECT id FROM users WHERE email = '${email}'`)).toEqual([]);
    }
  );

  test('paused: people added under People still sign in, others get no code', async ({ page, admin }) => {
    const invited = uniqueEmail('invited');
    expect((await admin.call('POST', '/api/v1/admin/users', { email: invited, role: 'learner' })).status).toBe(201);
    await setSignUp(admin.call, { signUp: 'paused' });
    await openSignIn(page);
    const stranger = uniqueEmail('stranger');
    await apiCaller(page)('POST', '/api/v1/auth/request', request(stranger));
    await signIn(page, invited);
    expect(codeCount(stranger)).toBe(0);
  });

  test('daily cap: new addresses wait, accounts are not affected, the Overview counts it', async ({ page, admin }) => {
    const before = (await admin.call('GET', '/api/v1/admin/security')).json();
    await setSignUp(admin.call, { dailyCap: before.newAddressCodesToday });
    await openSignIn(page);
    const call = apiCaller(page);
    const over = uniqueEmail('over-cap');
    expect((await call('POST', '/api/v1/auth/request', request(over))).status).toBe(200);
    await wait(1200);
    expect(codeCount(over)).toBe(0);
    const seen = codeCount('owner@example.com');
    await call('POST', '/api/v1/auth/request', request('owner@example.com'));
    await nextCode('owner@example.com', seen);
    const after = (await admin.call('GET', '/api/v1/admin/security')).json();
    expect(after.days[0].events['code.newAddressCapReached']).toBeGreaterThanOrEqual(1);
  });
});

test.describe('blocking', () => {
  test('a blocked learner is signed out everywhere, gets no codes, and can be unblocked @C-SIGNIN-09', async ({
    learner,
    admin
  }) => {
    const { page, email } = learner;
    const call = apiCaller(page);
    expect((await call('GET', '/api/v1/me')).status).toBe(200);
    const id = (await adminAccount(admin.call, email))!.id;
    expect((await admin.call('PATCH', `/api/v1/admin/users/${id}`, { status: 'blocked' })).status).toBe(200);
    expect((await call('GET', '/api/v1/me')).status).toBe(401);
    // Studying keeps working on the phone: learning history never depended on the server.
    await showMeaning(page);
    await swipeCard(page, 260, 0);
    await expect(page.locator('.toast')).toContainText('Knew it');
    const seen = codeCount(email);
    expect((await call('POST', '/api/v1/auth/request', request(email))).status).toBe(200);
    await wait(1200);
    expect(codeCount(email)).toBe(seen);
    expect((await admin.call('PATCH', `/api/v1/admin/users/${id}`, { status: 'active' })).status).toBe(200);
    await call('POST', '/api/v1/auth/request', request(email));
    expect((await call('POST', '/api/v1/auth/verify', { email, code: await nextCode(email, seen) })).status).toBe(200);
  });

  test('an administrator cannot block themselves', async ({ admin }) => {
    const me = (await admin.call('GET', '/api/v1/me')).json().user;
    const res = await admin.call('PATCH', `/api/v1/admin/users/${me.id}`, { status: 'blocked' });
    expect(res.status).toBe(409);
  });
});

test.describe('signing out', () => {
  test(
    'signing in again restores the next card and the count after landing (R420)',
    { tag: '@regression' },
    async ({ learner }) => {
      const { page, email } = learner;
      const first = await heroText(page);
      await showMeaning(page);
      await swipeCard(page, 260, 0);
      // Knew it finishes a new card for today, so the next card shows and the plan count goes up.
      await expect.poll(() => heroText(page)).not.toBe(first);
      const next = await heroText(page);
      await expect(page.locator('button.count')).toHaveAccessibleName(/^Today’s plan: 1 of /);
      const count = (await page.locator('button.count').getAttribute('aria-label'))!;
      await page.goto('/settings/account');
      await page.locator('button.signout').click();
      await page.locator('dialog[open] .btn-primary').click();
      await page.waitForURL('**/sign-in');
      await toCodeSignIn(page);
      await expect(page.locator('#email')).toHaveValue(email);
      expect((await apiCaller(page)('GET', '/api/v1/me')).status).toBe(401);
      await signIn(page, email);
      await expect(page.locator('button.count')).toHaveAttribute('aria-label', count);
      expect(await heroText(page)).toBe(next);
    }
  );

  test(
    'Back after signing out shows Sign in, not a blank screen (R19)',
    { tag: ['@regression', '@C-SIGNIN-11'] },
    async ({ learner }) => {
      const { page } = learner;
      await openTab(page, 'Settings');
      await page.locator('.account').click();
      await page.waitForURL('**/settings/account');
      await wait(450);
      await page.locator('button.signout').click();
      await page.locator('dialog[open] .btn-primary').click();
      await page.waitForURL('**/sign-in');
      await page.goBack();
      await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
      expect(new URL(page.url()).pathname).toBe('/sign-in');
    }
  );

  test('signing out everywhere ends every session of the account', async ({ learner, browser }) => {
    const { page, email } = learner;
    const other = await browser.newContext();
    await fakeHumanCheck(other);
    const second = await other.newPage();
    await second.goto('/sign-in');
    const call2 = apiCaller(second);
    const seen = codeCount(email);
    await call2('POST', '/api/v1/auth/request', request(email));
    await call2('POST', '/api/v1/auth/verify', { email, code: await nextCode(email, seen) });
    expect((await call2('GET', '/api/v1/me')).status).toBe(200);
    expect((await apiCaller(page)('POST', '/api/v1/auth/logout-all')).status).toBe(200);
    expect((await call2('GET', '/api/v1/me')).status).toBe(401);
    await other.close();
  });
});

/** A phone keyboard can shrink the visible area without resizing the app. The toolbar floats above it. */
async function keyboardArea(page: Page, height: number, top = 0) {
  await page.evaluate(
    ({ height, top }) => {
      const viewport = window.visualViewport!;
      const resized = viewport.height !== height;
      Object.defineProperties(viewport, {
        height: { configurable: true, value: height },
        offsetTop: { configurable: true, value: top }
      });
      viewport.dispatchEvent(new Event(resized ? 'resize' : 'scroll'));
    },
    { height, top }
  );
}

test(
  'typing an address or code keeps the whole field above the keyboard toolbar (R228)',
  { tag: '@regression' },
  async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openSignIn(page);
    await screenSettled(page);
    const email = page.locator('#email');
    const field = page.locator('.field');
    const before = await field.boundingBox();
    await email.tap();
    // A hardware keyboard leaves the whole screen available.
    await expect(email).toHaveAttribute('autocomplete', 'email');
    await expect(field).toBeInViewport({ ratio: 1 });
    expect(await field.boundingBox()).toEqual(before);
    const address = uniqueEmail('keyboard');
    await email.fill(address);
    const visible = async (selector: string, top: number, bottom: number) => {
      await expect
        .poll(() =>
          page.locator(selector).evaluate(
            (el, { top, bottom }) => {
              const rect = el.getBoundingClientRect();
              return (
                rect.top >= Math.max(top, el.closest('form')!.getBoundingClientRect().top) && rect.bottom <= bottom - 60
              );
            },
            { top, bottom }
          )
        )
        .toBe(true);
    };
    // Even the first keyboard height leaves the address behind the floating navigation row.
    const keyboard = Math.round(before!.y + before!.height) + 4;
    await keyboardArea(page, keyboard);
    await visible('.field', 0, keyboard);
    await visible('.submit', 0, keyboard);
    await keyboardArea(page, 326, 80);
    await visible('.field', 80, 406);
    await keyboardArea(page, 326);
    await visible('.field', 0, 326);
    await visible('.submit', 0, 326);
    await expect(email).toBeFocused();
    await expect(email).toHaveValue(address);
    await keyboardArea(page, 844);
    await expect.poll(() => field.boundingBox()).toEqual(before);
    // Open it again and send without dismissing the keyboard first.
    await keyboardArea(page, keyboard);
    await visible('.submit', 0, keyboard);
    await page.locator('.submit').tap();
    await page.waitForURL('**/sign-in/code');
    await screenSettled(page);
    const code = page.locator('.hidden-input');
    await code.focus();
    await keyboardArea(page, 310);
    await code.fill('123');
    await visible('.boxes', 0, 310);
    await expect(code).toBeFocused();
    await expect(code).toHaveValue('123');
  }
);

for (const [motion, width, height, available, title] of [
  ['no-preference', 390, 844, 440, 'the code field slides into place once as the email keyboard closes (R305)'],
  ['reduce', 390, 844, 440, 'with Reduce Motion the code opens in its final position on the first frame (R306)'],
  [
    'no-preference',
    320,
    640,
    378,
    'the code stays still on a short phone when the disabled button falls below the keyboard (R311)'
  ],
  ['reduce', 360, 780, 421, 'with reduced motion a narrow phone keeps the code steady when the keyboard closes (R312)']
] as const) {
  test(title, { tag: '@regression' }, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await page.setViewportSize({ width, height });
    await openSignIn(page);
    await screenSettled(page);
    // A short address stays on one line at 320 points. A longer one breaks after its @ (R31), the field then no longer
    // fits above the keyboard and the form scrolls, as it should: in about 1 in 10 CI runs the old 'code-slide'
    // address was just long enough, in Safari and Chrome alike.
    const address = uniqueEmail('cs');
    await page.locator('#email').fill(address);
    await keyboardArea(page, available);
    await expect(page.locator('form.typing')).toBeVisible();
    // Follow the actual push, including the frame where the old screen leaves.
    const samples = await page.evaluateHandle(() => {
      const stack = document.querySelector('.stack')!;
      const rows: { scroll: number; email?: number; code?: number }[] = [];
      const top = (selector: string) => stack.querySelector(selector)?.getBoundingClientRect().top;
      const sample = () => {
        const email = top('.field');
        const code = top('.boxes');
        rows.push({ scroll: stack.scrollLeft, email, code });
        if (email !== undefined || code === undefined) requestAnimationFrame(sample);
      };
      sample();
      return rows;
    });
    await page.locator('.submit').tap();
    await expect(page.locator('.hidden-input')).toBeFocused();
    await page.waitForFunction((rows) => rows.some((r) => r.code !== undefined), samples);
    const bottom = await page.locator('.boxes').evaluate((el) => el.getBoundingClientRect().bottom);
    expect(bottom).toBeLessThanOrEqual(available - 60);
    await keyboardArea(page, height);
    await screenSettled(page);
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
    const frames = await samples.jsonValue();
    const boxes = page.locator('.boxes');
    const codeTops = frames.flatMap((row) => (row.code === undefined ? [] : [row.code]));
    const emailTops = frames.flatMap((row) => (row.email === undefined ? [] : [row.email]));
    expect.soft(Math.max(...frames.map((row) => Math.abs(row.scroll)))).toBe(0);
    expect.soft(new Set(emailTops).size).toBe(1);
    expect(codeTops.length).toBeGreaterThan(0);
    const finalTop = await boxes.evaluate((e) => e.getBoundingClientRect().top);
    for (const top of codeTops) expect(top).toBeCloseTo(finalTop, 0);
    await expect(page.locator('.hidden-input')).toBeFocused();
    await expect(page.locator('.box')).toHaveCount(6);
    await page.getByRole('button', { name: 'Change email' }).click();
    await expect(page.locator('#email')).toHaveValue(address);
    await screenSettled(page);
    await expect(page.locator('.field')).toBeInViewport({ ratio: 1 });
  });
}

test('without a visual viewport the email form keeps its ordinary scrolling and focus', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'visualViewport', { value: null }));
  await openSignIn(page);
  await screenSettled(page);
  const field = page.locator('#email');
  await field.tap();
  await page.keyboard.insertText('alex@example.com');
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('alex@example.com');
  await expect(page.locator('form')).toHaveCSS('margin-bottom', '0px');
});

test('a tap on the edge or icon of the email field starts typing (R173)', { tag: '@regression' }, async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openSignIn(page);
  await screenSettled(page);
  const input = page.locator('#email');
  for (const position of [
    { x: 5, y: 5 },
    { x: 30, y: 31 },
    { x: 250, y: 55 }
  ]) {
    await input.blur();
    await page.locator('.field').tap({ position });
    await expect(input).toBeFocused({ timeout: 1500 });
  }
});

test(
  'all six digits fit with larger text and the entire code row accepts taps (R174)',
  { tag: '@regression' },
  async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await codeScreen(page, 'fit-six');
    const field = page.locator('.hidden-input');
    await field.fill('48291');
    await screenSettled(page);
    const boxes = page.locator('.boxes');
    const rect = await boxes.boundingBox();
    expect.soft(rect!.height).toBeGreaterThanOrEqual(44);
    await field.blur();
    await boxes.tap({ position: { x: rect!.width - 4, y: 4 } });
    await expect(field).toBeFocused();
    await page.evaluate(() => {
      const root = document.documentElement;
      const styles = getComputedStyle(root);
      for (const key of Array.from(styles).filter((key) => key.startsWith('--fs-'))) {
        const size = styles.getPropertyValue(key);
        root.style.setProperty(key, 'calc(2 * ' + size + ')');
      }
    });
    await expect(page.locator('.box.filled')).toHaveCount(5);
    const bounds = await boxes.boundingBox();
    const cells = await page.locator('.box').evaluateAll((nodes) =>
      nodes.map((node) => {
        const { left, right } = node.getBoundingClientRect();
        return { left, right, fits: node.scrollWidth <= node.clientWidth };
      })
    );
    expect(cells).toHaveLength(6);
    for (const cell of cells) {
      expect(cell.left).toBeGreaterThanOrEqual(bounds!.x - 1);
      expect(cell.right).toBeLessThanOrEqual(bounds!.x + bounds!.width + 1);
      expect(cell.fits).toBe(true);
    }
    const links = page.locator('form .link');
    const first = await links.first().boundingBox();
    expect(first!.y + first!.height).toBeLessThanOrEqual((await links.nth(1).boundingBox())!.y);
  }
);

test(
  'a network failure lets me try the same code again without retyping (R175)',
  { tag: ['@regression', '@C-SIGNIN-04'] },
  async ({ page, context, consoleErrors }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const code = await codeScreen(page, 'retry-code');
    // Disconnect for verification only, after WebKit has loaded the screen's icon.
    await screenSettled(page);
    await page.evaluate(() => Promise.all(Array.from(document.images, (image) => image.decode())));
    const field = page.locator('.hidden-input');
    await context.setOffline(true);
    await field.fill(code);
    await expect(page.locator('#code-error')).toBeVisible();
    expect(await field.inputValue()).toBe(code);
    await expect(page.locator('.box.filled')).toHaveCount(6);
    await expect(field).toHaveAttribute('aria-invalid', 'false');
    // WebKit reports the one offline request we deliberately caused as an internal error.
    const failed = consoleErrors.indexOf(
      `Failed to load resource: WebKit encountered an internal error (${new URL('/api/v1/auth/verify', page.url())})`
    );
    if (failed !== -1) consoleErrors.splice(failed, 1);
    await context.setOffline(false);
    await page.getByRole('button', { name: 'Try again' }).click();
    await toFirstCard(page);
  }
);

test('a signed-in phone routes its own saves and cannot reuse its cookie after sign-out', async ({
  learner: { page },
  context
}) => {
  const call = apiCaller(page);
  const { user } = (await call('GET', '/api/v1/me')).json();
  const old = (await context.cookies()).find((c) => c.name.endsWith('fluent_session'))!;
  expect(old.httpOnly).toBe(true);
  expect(old.value.split('.')[0]).toBe(user.id);
  expect((await call('POST', '/api/v1/auth/logout')).status).toBe(200);
  await context.addCookies([old]);
  expect((await call('POST', '/api/v1/progress/sync', { accountId: user.id, cursor: 0, push: [] })).status).toBe(401);
  expect((await call('GET', '/api/v1/me')).status).toBe(401);
});

test('Overview can slow resends, Google stays first and returning to Automatic restores normal timing', async ({
  admin,
  page
}) => {
  const settings = admin.page;
  await settings.reload();
  const mode = settings.getByRole('combobox', { name: 'High load mode' });
  try {
    await mode.selectOption('on');
    await expect(settings.getByText(/High load mode is on/)).toBeVisible();
    await page.goto('/sign-in');
    await expect(page.getByText(/Google is the quickest/)).toBeVisible();
    await toCodeSignIn(page);
    await sendCode(page, uniqueEmail('wave'));
    await expect(page.getByText(/Your code may take/)).toBeVisible();
    await expect(page.getByRole('button', { name: /Resend code in 2/ })).toBeDisabled();
    await mode.selectOption('off');
    await expect(settings.getByText(/High load mode is off/)).toBeVisible();
    await mode.selectOption('automatic');
    await expect(mode).toHaveValue('automatic');
  } finally {
    await admin.call('PATCH', '/api/v1/admin/settings', { highLoad: 'automatic' });
  }
});

test('Overview can pace new accounts and a verified newcomer can retry the same code', async ({
  admin,
  page,
  browser
}) => {
  const existing = await browser.newPage();
  await existing.goto('/');
  const member = uniqueEmail('existing');
  expect((await signInByApi(apiCaller(existing), member)).status).toBe(200);
  const settings = admin.page;
  await settings.reload();
  const pace = settings.getByRole('spinbutton', { name: 'Accounts per minute' });
  const email = uniqueEmail('paced');
  await expect(pace).toHaveValue('0');
  try {
    await pace.fill('1');
    await settings.getByRole('button', { name: 'Save limit' }).click();
    await expect(settings.getByText(/Sign[-‑]up limit saved\./)).toBeVisible();
    expect((await apiCaller(existing)('GET', '/api/v1/me')).json().user.email).toBe(member);
    await openSignIn(page);
    await sendCode(page, email);
    await page.waitForURL('**/sign-in/code');
    const code = await nextCode(email, 0);
    await page.locator('.hidden-input').fill(code);
    await expect(page.getByText(/Lots of people are joining/)).toBeVisible();
    await expect(page.locator('.hidden-input')).toHaveValue(code);
    await admin.call('PATCH', '/api/v1/admin/settings', { signUpPace: 0 });
    await page.getByRole('button', { name: 'Try again' }).click();
    await page.waitForURL('**/your-way');
    expect(codeCount(email)).toBe(1);
  } finally {
    await existing.close();
    await admin.call('PATCH', '/api/v1/admin/settings', { signUpPace: 0 });
  }
});
