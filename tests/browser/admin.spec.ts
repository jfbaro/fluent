/** The admin console (requirements: Admin console; decision 0014): sign-in, sign-up controls, people, catalog, releases. */
import type { Page } from '@playwright/test';
import {
  OWNER,
  apiCaller,
  codeCount,
  d1,
  fakeHumanCheck,
  nextCode,
  signInByApi,
  uniqueEmail,
  wait
} from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

test.use({ viewport: { width: 1280, height: 900 }, isMobile: false, hasTouch: false });

/** A fact on Overview: its label on the left and its value on the right */
function fact(page: Page, label: string) {
  return page.locator('.facts > div', { has: page.getByRole('term').filter({ hasText: label }) });
}

/** One person's row under People › Everyone */
function personRow(page: Page, email: string) {
  return page.locator('table.people tbody tr', { hasText: email });
}

/** Chooses which people People › Everyone shows */
async function show(page: Page, choice: 'Everyone' | 'Joined this week' | 'Blocked'): Promise<void> {
  await page.getByRole('radiogroup', { name: 'Show' }).getByRole('radio', { name: choice }).click();
}

test('the owner signs in with Google; the console offers no email code @smoke', async ({ page }) => {
  await page.goto('/admin/');
  await expect(page.getByLabel('Email address')).toHaveCount(0);
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await page.waitForURL('**/api/v1/auth/google/dev-account**');
  await page.fill('#google-email', OWNER);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('navigation', { name: 'Sections' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sign-ups' })).toBeVisible();
  await expect(fact(page, 'Human check').getByRole('definition')).toHaveText('On (Cloudflare Turnstile)');
});

test.describe('a site without a Google client', () => {
  // Safari lets no test change an answer once the service worker controls the page, and each sign-in screen asks
  // for the options again, so the routed answer would reach only the first screen.
  test.use({ serviceWorkers: 'block' });

  test(
    'the admin says so in plain words, never a bare error code, and the learner offers only the code (R74)',
    { tag: '@regression' },
    async ({ page, context }) => {
      await context.route('**/api/v1/auth/options', async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, json: { ...(await response.json()), google: null } });
      });
      await page.goto('/admin/');
      await expect(page.getByText('Sign in with Google is not set up on this site yet.')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Continue with Google' })).toHaveCount(0);
      await expect(page.getByText('NOT_FOUND')).toHaveCount(0);
      // The learner app goes straight to the code way in, its only one.
      await page.goto('/sign-in');
      await page.waitForURL('**/sign-in/email');
      await expect(page.locator('#email')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Continue with Google' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Back' })).toHaveCount(0);
    }
  );
});

test.describe('break glass', () => {
  test.afterEach(() => {
    d1(`DELETE FROM app_settings WHERE key = 'adminCodesUntil'`);
  });

  test('an administrator signed in with a code is sent to Google, unless the window is open', async ({
    page,
    context
  }) => {
    await fakeHumanCheck(context);
    await page.goto('/admin/');
    const call = apiCaller(page);
    expect((await signInByApi(call, OWNER)).status).toBe(200);
    expect((await call('GET', '/api/v1/admin/security')).json().error).toBe('ADMIN_NEEDS_GOOGLE');
    await page.reload();
    await expect(
      page.getByText(`The admin takes Google sign-in only. Continue with Google as ${OWNER}.`)
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Break-glass sign-in' })).toHaveCount(0);

    // npm run admin:break-glass sets this on the production database.
    d1(
      `INSERT INTO app_settings (key, value, updated_at) VALUES ('adminCodesUntil', '${Date.now() + 3_600_000}', ${Date.now()})
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    );
    await page.reload();
    await expect(page.getByRole('navigation', { name: 'Sections' })).toBeVisible();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByLabel('Email address').fill(OWNER);
    const seen = codeCount(OWNER);
    await page.getByRole('button', { name: 'Send code' }).click();
    await page.getByLabel('Code').fill(await nextCode(OWNER, seen));
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'Sign-ups' })).toBeVisible();
  });
});

test('a learner who opens the console is told it needs an administrator', async ({ page, context }) => {
  await fakeHumanCheck(context);
  await page.goto('/admin/');
  const res = await signInByApi(apiCaller(page), uniqueEmail('not-admin'));
  expect(res.status).toBe(200);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Administrator access required' })).toBeVisible();
});

test.describe('sign-up and protection', () => {
  test.afterEach(async ({ admin }) => {
    await admin.call('PATCH', '/api/v1/admin/settings', { signUp: 'open', dailyCap: 100_000 });
  });

  test('the red button pauses sign-ups after a confirmation, says who and when, and resumes them', async ({
    admin: { page }
  }) => {
    await page.goto('/admin/#overview');
    await page.reload();
    const card = page.locator('section.sign-ups');
    await expect(card.locator('.sign-ups-state')).toHaveText('Open');
    const pause = card.getByRole('button', { name: 'Pause sign-ups' });

    // Cancelling the confirmation changes nothing.
    page.once('dialog', (d) => {
      expect(d.message()).toContain('Everyone with an account keeps signing in and studying.');
      void d.dismiss();
    });
    await pause.click();
    await expect(card.locator('.sign-ups-state')).toHaveText('Open');
    expect(d1(`SELECT value FROM app_settings WHERE key = 'signUp'`)).toEqual([{ value: 'open' }]);

    page.once('dialog', (d) => void d.accept());
    await pause.click();
    await expect(page.getByText('Sign-ups are paused.')).toBeVisible();
    await expect(card.locator('.sign-ups-state')).toHaveText('Paused');
    await expect(card.getByText('New people are told, kindly, to try again later.', { exact: false })).toBeVisible();
    await expect(card.getByText(new RegExp(`^Paused .+ UTC by ${OWNER}\\.$`))).toBeVisible();
    await expect(card.getByRole('button', { name: 'Pause sign-ups' })).toHaveCount(0);

    page.once('dialog', (d) => void d.accept());
    await card.getByRole('button', { name: 'Resume sign-ups' }).click();
    await expect(page.getByText('Sign-ups are open again.')).toBeVisible();
    await expect(card.locator('.sign-ups-state')).toHaveText('Open');
    await expect(card.getByText(new RegExp(`^Opened .+ UTC by ${OWNER}\\.$`))).toBeVisible();
  });

  test('the switch takes open or paused, nothing else', async ({ admin }) => {
    const res = await admin.call('PATCH', '/api/v1/admin/settings', { signUp: 'invite' });
    expect(res.status).toBe(400);
  });

  test('setting the daily cap, and the sign-in activity table', async ({ admin: { page } }) => {
    await page.goto('/admin/#overview');
    await page.reload();
    const cap = page.getByLabel('Daily cap on codes to new addresses');
    await cap.fill('250');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Daily cap set to 250.')).toBeVisible();
    await expect(fact(page, 'Codes to new addresses today').getByRole('definition')).toHaveText(/^\d+ of 250$/);
    // One row per event, one column per UTC day, today last
    const table = page.locator('table.activity');
    await expect(table.getByRole('rowheader', { name: 'Codes to new addresses', exact: true })).toBeVisible();
    await expect(table.locator(`thead time[datetime="${new Date().toISOString().slice(0, 10)}"]`)).toBeVisible();
    await expect(table.locator('thead').getByRole('columnheader').last()).toHaveText('Total');
  });
});

test.describe('people', () => {
  test('search, the new-this-week filter, block and unblock', async ({ admin: { page }, browser }) => {
    const email = uniqueEmail('person');
    {
      const ctx = await browser.newContext();
      await fakeHumanCheck(ctx);
      const p = await ctx.newPage();
      await p.goto('/admin/');
      expect((await signInByApi(apiCaller(p), email)).status).toBe(200);
      await ctx.close();
    }
    await page.goto('/admin/#users');
    await page.reload();
    await page.getByLabel('Search people').fill(email);
    const row = personRow(page, email);
    await expect(row).toContainText('Learner');
    await expect(row.locator('.badge').first()).toHaveText('Active');
    await show(page, 'Joined this week');
    await expect(row).toBeVisible();
    page.once('dialog', (d) => d.accept());
    await row.getByRole('button', { name: 'Block' }).click();
    await expect(row.locator('.badge').first()).toHaveText('Blocked');
    await show(page, 'Blocked');
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: 'Unblock' }).click();
    await show(page, 'Everyone');
    await expect(row.locator('.badge').first()).toHaveText('Active');
  });

  test('Block asks first, and nothing changes when the admin cancels', async ({ admin: { page, call } }) => {
    const email = uniqueEmail('kept');
    await call('POST', '/api/v1/admin/users', { email, role: 'learner' });
    await page.goto('/admin/#users');
    await page.reload();
    const row = personRow(page, email);
    page.once('dialog', (d) => d.dismiss());
    await row.getByRole('button', { name: 'Block' }).click();
    await expect(row.locator('.badge').first()).toHaveText('Invited');
  });

  test('inviting someone and changing their role', async ({ admin: { page } }) => {
    const email = uniqueEmail('invitee');
    await page.goto('/admin/#users');
    await page.reload();
    await page.getByRole('textbox', { name: 'Email address' }).fill(email);
    await page.getByRole('button', { name: 'Invite' }).click();
    await expect(page.getByText(`${email} can now sign in.`)).toBeVisible();
    const row = personRow(page, email);
    await expect(row.locator('.badge').first()).toHaveText('Invited');
    await expect(row).toContainText('Learner');
    await row.getByRole('button', { name: 'Make admin' }).click();
    await expect(row).toContainText('Administrator');
    await row.getByRole('button', { name: 'Make learner' }).click();
    await expect(row).not.toContainText('Administrator');
    await page.getByRole('textbox', { name: 'Email address' }).fill(email);
    await page.getByRole('button', { name: 'Invite' }).click();
    await expect(page.getByRole('alert')).toHaveText('This address already has an account.');
  });
});

test('the catalog: search, audio coverage and a card’s details', async ({ admin: { page } }) => {
  await page.goto('/admin/#catalog');
  await page.reload();
  await expect(page.getByText(/\d+\scards?\s·\s[\d,]+\saudio clips?\s·\srelease/)).toBeVisible();
  await page.getByLabel('Search catalog').fill('circle back');
  await page.locator('.cards li', { hasText: 'circle back' }).first().getByRole('button').click();
  await expect(page.locator('.detail')).toContainText('Priority');
});

test('releases: the history, and republishing an earlier generation as a new one @smoke', async ({
  admin: { page, call }
}) => {
  await page.goto('/admin/#releases');
  await page.reload();
  const rows = page.locator('table.releases tbody tr');
  await expect(rows.first()).toBeVisible();
  type Publication = { generation: number; current: boolean };
  const publications = async () =>
    (await call('GET', '/api/v1/admin/publications')).json().publications as Publication[];
  let before = await publications();
  // A fresh database (CI) has one generation; republishing it gives the test an earlier one to go back to.
  if (!before.some((p) => !p.current)) {
    const only = before.find((p) => p.current)!;
    expect((await call('POST', `/api/v1/admin/publications/${only.generation}/republish`)).status).toBe(201);
    before = await publications();
    await page.reload();
  }
  const latest = Math.max(...before.map((p) => p.generation));
  const target = before.find((p) => !p.current)!;
  page.once('dialog', (d) => d.accept());
  await rows
    .filter({ has: page.locator('td.generation', { hasText: new RegExp(`^${target.generation}$`) }) })
    .getByRole('button', { name: 'Republish' })
    .click();
  await expect(page.getByText(`Generation ${latest + 1} is now live.`)).toBeVisible();
  // Put the newest build back on top so later tests run on it.
  const newest = before.find((p) => p.generation === latest)!;
  expect((await call('POST', `/api/v1/admin/publications/${newest.generation}/republish`)).status).toBe(201);
});

test('every section fits a 320 pt phone: nothing runs off the side and no label is cut', async ({
  admin: { page }
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  for (const tab of ['overview', 'usage', 'users', 'submissions', 'catalog', 'releases']) {
    await page.goto(`/admin/#${tab}`);
    await page.reload();
    await page.locator('.main .panel').first().waitFor();
    await wait(400);
    const found = await page.evaluate(() => {
      const problems: string[] = [];
      if (document.documentElement.scrollWidth > innerWidth)
        problems.push(`page ${document.documentElement.scrollWidth} wide`);
      // A wide table scrolls inside its panel; anything else wider than its box is cut
      for (const el of document.querySelectorAll<HTMLElement>(
        'button, [role=radio] .label, .badge, h1, h2, h3, dt, dd'
      )) {
        if (el.closest('.table-wrap') || !el.offsetParent) continue;
        if (el.scrollWidth > el.clientWidth + 1) problems.push(`${el.tagName} “${el.textContent?.trim()}” is cut`);
      }
      return problems;
    });
    expect(found, tab).toEqual([]);
  }
});
