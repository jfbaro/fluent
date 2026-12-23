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
  wait,
  adminAccount,
  latestSubmissions,
  waitingSubmissionRow
} from '../support/fluent.ts';
import { screenLoaded } from '../support/screen-loaded.ts';
import { expect, test } from './fixtures.ts';

test.use({ viewport: { width: 1280, height: 900 }, isMobile: false, hasTouch: false });

/** A fact on Overview: its label on the left and its value on the right */
function fact(page: Page, label: string) {
  return page.locator('.facts > div', { has: page.getByRole('term').filter({ hasText: label }) });
}

/** Let a request leave the page. Send an empty success reply only when the test releases it. */
async function holdAnswer(page: Page, path: string) {
  let answer: () => void = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route(
    path,
    async (route) => {
      await held;
      await route.fulfill({ json: {} });
    },
    { times: 1 }
  );
  return { requested: page.waitForRequest(path), answer };
}

// A person's action includes their address, which can itself contain “invite” (0183).
const inviteButton = (page: Page) => page.getByRole('button', { name: 'Invite', exact: true });

/** One person's row under People › Accounts */
function personRow(page: Page, email: string) {
  return page.locator('table.people tbody tr', { hasText: email });
}

/** Chooses which people People › Accounts shows */
async function show(page: Page, choice: 'Everyone' | 'This week' | 'Blocked'): Promise<void> {
  await page.getByRole('radiogroup', { name: 'Show' }).getByRole('radio', { name: choice }).click();
}

test('the owner signs in with Google; the console offers no email code @smoke @C-ADMIN-01', async ({ page }) => {
  await page.goto('/admin/');
  await expect(page.getByLabel('Email address')).toHaveCount(0);
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await page.waitForURL('**/api/v1/auth/google/dev-account**');
  await page.fill('#google-email', OWNER);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('navigation', { name: 'Sections' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Who can join' })).toBeVisible();
  await expect(fact(page, 'Human check').getByRole('definition')).toHaveText('On');
  await expect(fact(page, 'Google sign‑in').getByRole('definition')).toHaveText('On');
});

test(
  'the admin can retry Sign out after going offline (R457)',
  { tag: ['@regression', '@C-ADMIN-02'] },
  async ({ admin: { page, call } }) => {
    await page.reload();
    const signOut = page.getByRole('button', { name: 'Sign out', exact: true });
    await expect(signOut).toBeVisible();
    await page.context().setOffline(true);
    await signOut.click();
    await expect(page.getByRole('alert')).toContainText('You may still be signed in.');
    await expect(page.getByRole('navigation')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Sign in' })).toHaveCount(0);

    await page.context().setOffline(false);
    expect((await call('GET', '/api/v1/me')).status).toBe(200);
    await expect(signOut).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    expect((await call('GET', '/api/v1/me')).status).toBe(401);
  }
);

test(
  'Sign out hides the workspace while waiting and needs a confirmed reply (R458)',
  { tag: ['@regression', '@C-ADMIN-02'] },
  async ({ admin: { page, call } }) => {
    await page.reload();
    const path = '**/api/v1/auth/logout';
    const { requested, answer } = await holdAnswer(page, path);
    try {
      await page.getByRole('button', { name: 'Sign out' }).click();
      await requested;
      await expect(page.getByRole('status')).toHaveText('Signing out…');
      await expect(page.getByRole('navigation')).toHaveCount(0);
      await expect(page.getByText(OWNER, { exact: true })).toHaveCount(0);
      await expect(page.getByRole('button')).toHaveCount(0);
    } finally {
      answer();
    }

    await expect(page.getByRole('alert')).toContainText('You may still be signed in.');
    expect((await call('GET', '/api/v1/me')).status).toBe(200);
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    expect((await call('GET', '/api/v1/me')).status).toBe(401);
  }
);

test(
  'an unavailable session check offers Reload on the same admin section (R459)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    await page.goto('/admin/#users');
    const path = '**/api/v1/me';
    await page.route(path, (route) => route.fulfill({ status: 503, json: { error: 'SESSION_UNAVAILABLE' } }));
    await page.reload();
    const reload = page.getByRole('button', { name: 'Reload' });
    await expect(page.getByRole('alert')).toContainText('We couldn’t check your session.');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toHaveCount(0);
    await expect(page.getByRole('navigation')).toHaveCount(0);
    await expect(reload).toBeFocused();
    await page.unroute(path);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'People', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('alert')).toHaveCount(0);
  }
);

for (const [title, expired] of [
  ['an invitation confirmation with an address leaves with the admin (R460)', false],
  ['an invitation confirmation disappears when the admin session expires (R462)', true]
] as const) {
  test(title, { tag: '@regression' }, async ({ admin: { page } }) => {
    await page.goto('/admin/#users');
    await page.reload();
    if (expired) {
      await page.route('**/api/v1/admin/usage?*', (route) =>
        route.fulfill({ status: 401, json: { error: 'SIGNED_OUT' } })
      );
    }
    const email = uniqueEmail('confirmation');
    await page.getByRole('textbox', { name: 'Email address' }).fill(email);
    await inviteButton(page).click();
    const notice = page.getByText(`${email} can now sign in.`);
    await expect(notice).toBeVisible();
    if (expired) {
      await page.getByRole('button', { name: 'Usage', exact: true }).click();
    } else {
      await page.getByRole('button', { name: 'Sign out' }).click();
    }
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    // Check at once, before the usual confirmation timeout.
    expect(await notice.count()).toBe(0);
  });
}

test(
  'a late invitation reply cannot reopen People after Sign out (R463)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    await page.goto('/admin/#users');
    await page.reload();
    const path = '**/api/v1/admin/users';
    const { requested, answer } = await holdAnswer(page, path);
    await page.getByRole('textbox', { name: 'Email address' }).fill(uniqueEmail('late'));
    await inviteButton(page).click();
    await requested;
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();

    const reads: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/api/v1/admin/')) reads.push(request.method());
    });
    const sent = page.waitForResponse(path);
    answer();
    await (await sent).finished();
    await page.waitForTimeout(500);
    expect(reads).toEqual([]);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByRole('status')).toHaveCount(0);
  }
);

test.describe('break glass', () => {
  test.afterEach(() => {
    d1(`DELETE FROM app_settings WHERE key = 'adminCodesUntil'`);
  });

  test('an administrator signed in with a code is sent to Google, unless the window is open @C-ADMIN-01', async ({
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
      page.getByText(`The admin takes Google sign‑in only. Continue with Google as ${OWNER}.`)
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Break‑glass sign‑in' })).toHaveCount(0);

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
    await expect(page.getByRole('heading', { name: 'Who can join' })).toBeVisible();
  });
});

test('a learner who opens the console is told it needs an administrator @C-ADMIN-01', async ({ page, context }) => {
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

  test('the red button pauses sign-ups after a confirmation, says who and when, and resumes them @C-ADMIN-03', async ({
    admin: { page }
  }) => {
    await page.goto('/admin/#overview');
    await page.reload();
    const card = page.locator('section.sign-ups');
    await expect(card.locator('.sign-ups-state')).toHaveText('Open');
    const pause = card.getByRole('button', { name: 'Pause sign‑ups' });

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
    await expect(page.getByText('Sign‑ups are paused.')).toBeVisible();
    await expect(card.locator('.sign-ups-state')).toHaveText('Paused');
    await expect(card.getByText('New people are told, kindly, to try again later.', { exact: false })).toBeVisible();
    await expect(card.getByText(new RegExp(`^Paused .+\\sUTC by ${OWNER}\\.$`))).toBeVisible();
    await expect(card.getByRole('button', { name: 'Pause sign‑ups' })).toHaveCount(0);

    page.once('dialog', (d) => void d.accept());
    await card.getByRole('button', { name: 'Resume sign‑ups' }).click();
    await expect(page.getByText('Sign‑ups are open again.')).toBeVisible();
    await expect(card.locator('.sign-ups-state')).toHaveText('Open');
    await expect(card.getByText(new RegExp(`^Opened .+\\sUTC by ${OWNER}\\.$`))).toBeVisible();
  });

  test('the sign-up switch refuses the legacy relay value', async ({ admin }) => {
    const res = await admin.call('PATCH', '/api/v1/admin/settings', { signUp: 'invite' });
    expect(res.status).toBe(400);
  });

  test(
    'setting the daily cap beside Save rules and reading sign-in activity (R235)',
    { tag: '@regression' },
    async ({ admin: { page }, browser }) => {
      // Seed a new address even when this journey runs first against an empty Worker.
      const learner = await browser.newPage();
      await learner.goto('/');
      try {
        expect((await signInByApi(apiCaller(learner), uniqueEmail('cap'))).status).toBe(200);
      } finally {
        await learner.close();
      }
      await page.goto('/admin/#overview');
      await page.reload();
      const cap = page.getByLabel('Daily cap on codes to new addresses');
      const save = page.getByRole('button', { name: 'Save', exact: true });
      await expect(page.getByRole('button', { name: 'Save rules', exact: true })).toBeVisible();
      // An empty field asks for a number and sends nothing; 0 asks first, and Cancel keeps the cap (R141, 0185)
      let saves = 0;
      page.on('request', (r) => void (r.method() === 'PATCH' && r.url().endsWith('/admin/settings') && saves++));
      await cap.fill('');
      await save.click();
      await expect(page.getByRole('alert')).toHaveText('Enter a daily cap.');
      await expect(cap).toBeFocused();
      let question = '';
      page.once('dialog', (d) => ((question = d.message()), void d.dismiss()));
      await cap.fill('0');
      await save.click();
      await expect.poll(() => question).toContain('Set the daily cap to 0?');
      expect(saves).toBe(0);
      await cap.fill('250');
      await save.click();
      await expect(page.getByText('Daily cap set to 250.')).toBeVisible();
      await expect(fact(page, 'Codes to new addresses today').getByRole('definition')).toHaveText(/^\d+ of 250$/);
      // One row per event, one column per UTC day, today last
      const table = page.locator('table.activity');
      await expect(table.getByRole('rowheader', { name: 'Codes to new addresses', exact: true })).toBeVisible();
      await expect(table.locator(`thead time[datetime="${new Date().toISOString().slice(0, 10)}"]`)).toBeVisible();
      await expect(table.locator('thead').getByRole('columnheader').last()).toHaveText('Total');
    }
  );
});

/** Let the actual answer through after the check, including on a failed assertion. */
async function whileReading(page: Page, path: string, open: () => Promise<void>, check: () => Promise<void>) {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(
    path,
    async (route) => {
      await held;
      await route.fallback();
    },
    { times: 1 }
  );
  try {
    await Promise.all([page.waitForRequest(path), open()]);
    await check();
  } finally {
    release();
  }
}

test(
  'Overview and Catalog give a slow read a visible place until the panel arrives (R505)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    await page.goto('/admin/#users');
    await page.reload();
    const nav = page.getByRole('navigation', { name: 'Sections' });
    await expect(page.getByLabel('Search people')).toBeVisible();
    for (const [name, path, title] of [
      ['Overview', '**/api/v1/admin/overview', 'Who can join'],
      ['Catalog', new URL('/', page.url()).href, 'Published cards']
    ] as const) {
      const progress = page.locator('.panel').getByRole('status');
      await whileReading(
        page,
        path,
        () => nav.getByRole('button', { name }).click(),
        async () => {
          await expect(progress).toHaveText('Loading…');
          await expect(progress).toBeVisible();
          await expect(page.getByRole('heading', { name: title })).toBeVisible();
        }
      );
      // Overview keeps a status of its own in a panel (High load mode), so only the loading one must go
      await expect(progress.filter({ hasText: 'Loading…' })).toHaveCount(0);
      await expect(page.getByRole('heading', { name: title })).toBeVisible();
    }
  }
);

test.describe('people', () => {
  test(
    'People shows a result only after the current search answers (R504)',
    { tag: '@regression' },
    async ({ admin: { page } }) => {
      await page.goto('/admin/#overview');
      await page.reload();
      const nav = page.getByRole('navigation', { name: 'Sections' });
      const rows = page.locator('table.people tbody tr');
      const empty = page.getByText('No accounts match these filters.');
      const pending = async () => {
        await expect(page.locator('.panel').getByRole('status')).toHaveText('Loading…');
        await expect(page.getByText(/^0 accounts/)).toHaveCount(0);
        await expect(empty).toHaveCount(0);
        await expect(rows).toHaveCount(0);
      };
      const path = '**/api/v1/admin/users?*';
      await whileReading(page, path, () => nav.getByRole('button', { name: 'People' }).click(), pending);
      await expect(rows.first()).toBeVisible();
      await whileReading(page, path, () => page.getByLabel('Search people').fill(uniqueEmail('absent')), pending);
      await expect(empty).toBeVisible();
      await expect(rows).toHaveCount(0);
    }
  );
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
    await show(page, 'This week');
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

  test('Block asks first, and nothing changes when the admin cancels @C-ADMIN-04', async ({
    admin: { page, call }
  }) => {
    const email = uniqueEmail('kept');
    await call('POST', '/api/v1/admin/users', { email, role: 'learner' });
    await page.goto('/admin/#users');
    await page.reload();
    const row = personRow(page, email);
    page.once('dialog', (d) => d.dismiss());
    await row.getByRole('button', { name: 'Block' }).click();
    await expect(row.locator('.badge').first()).toHaveText('Invited');
  });

  test(
    'inviting someone and changing their role when their address contains invite (R217)',
    { tag: '@regression' },
    async ({ admin: { page } }) => {
      const email = uniqueEmail('invitee');
      await page.goto('/admin/#users');
      await page.reload();
      await page.getByRole('textbox', { name: 'Email address' }).fill(email);
      await inviteButton(page).click();
      await expect(page.getByText(`${email} can now sign in.`)).toBeVisible();
      const row = personRow(page, email);
      await expect(row.locator('.badge').first()).toHaveText('Invited');
      await expect(row).toContainText('Learner');
      page.once('dialog', (d) => void d.accept());
      await row.getByRole('button', { name: 'Make admin' }).click();
      await expect(row).toContainText('Administrator');
      page.once('dialog', (d) => void d.accept());
      await row.getByRole('button', { name: 'Make learner' }).click();
      await expect(row).not.toContainText('Administrator');
      await page.getByRole('textbox', { name: 'Email address' }).fill(email);
      await inviteButton(page).click();
      await expect(page.getByRole('alert')).toHaveText('This address already has an account.');
    }
  );

  test(
    'Make admin says what an administrator can do and changes nothing when the admin cancels (R142)',
    { tag: ['@regression', '@C-ADMIN-04'] },
    async ({ admin: { page, call } }) => {
      const email = uniqueEmail('not-admin');
      await call('POST', '/api/v1/admin/users', { email, role: 'learner' });
      await page.goto('/admin/#users');
      await page.reload();
      const row = personRow(page, email);
      let question = '';
      page.once('dialog', (d) => ((question = d.message()), void d.dismiss()));
      await row.getByRole('button', { name: 'Make admin' }).click();
      await expect.poll(() => question).toContain(`Make ${email} an administrator?`);
      expect(question).toContain('publish');
      await expect(row).not.toContainText('Administrator');
      expect((await adminAccount(call, email))?.role).toBe('learner');

      // Inviting someone straight in as an administrator asks too
      const invitee = uniqueEmail('invited-admin');
      await page.getByRole('textbox', { name: 'Email address' }).fill(invitee);
      await page.getByRole('radio', { name: 'Administrator' }).click();
      page.once('dialog', (d) => ((question = d.message()), void d.dismiss()));
      await inviteButton(page).click();
      await expect.poll(() => question).toContain(`Invite ${invitee} as an administrator?`);
      await expect(personRow(page, invitee)).toHaveCount(0);
    }
  );

  test('on a test site, accounts start as new only after a question that names each one, and the audit says who asked (0402) @C-ADMIN-04', async ({
    admin: { page, call }
  }) => {
    const [first, second] = [uniqueEmail('new-first'), uniqueEmail('new-second')];
    for (const email of [first, second]) await call('POST', '/api/v1/admin/users', { email, role: 'learner' });
    await page.goto('/admin/#users');
    await page.reload();
    const go = page.getByRole('button', { name: 'Start as new', exact: true });
    await expect(personRow(page, first)).toBeVisible();
    await expect(go, 'nobody is picked').toHaveCount(0);

    // One picked, and the admin cancels: nothing happens and the choice stays
    await page.getByRole('checkbox', { name: `Start as new ${first}` }).check();
    let question = '';
    page.once('dialog', (d) => ((question = d.message()), void d.dismiss()));
    await go.click();
    expect(question).toContain(first);
    expect(question).toContain('This cannot be undone.');
    await expect(page.getByText('1 selected')).toBeVisible();

    await page.getByRole('checkbox', { name: `Start as new ${second}` }).check();
    page.once('dialog', (d) => ((question = d.message()), void d.accept()));
    await go.click();
    await expect(page.getByText('2 accounts start as new.')).toBeVisible();
    for (const email of [first, second]) expect(question).toContain(email);
    await expect(go).toHaveCount(0);

    const audit = await call('GET', '/api/v1/admin/audit');
    const asked = (audit.json().events as { action: string; detail: string }[])
      .filter((e) => e.action === 'user.startAsNew')
      .map((e) => e.detail)
      .join('\n');
    for (const email of [first, second]) expect(asked).toContain(email);
  });
});

test(
  'Submissions show the shared words but never who sent them (R140)',
  { tag: ['@regression', '@C-ADMIN-05'] },
  async ({ admin: { page, call }, browser }) => {
    const email = uniqueEmail('author');
    const term = `draw on our experience ${Date.now()}`;
    {
      const ctx = await browser.newContext();
      await fakeHumanCheck(ctx);
      const p = await ctx.newPage();
      await p.goto('/admin/');
      const learner = apiCaller(p);
      expect((await signInByApi(learner, email)).status).toBe(200);
      const sent = await learner('POST', '/api/v1/submissions', {
        clientId: `u-${Date.now()}`,
        term,
        meaning: 'Use what we have learned',
        explanationLanguage: 'en'
      });
      expect(sent.status).toBe(201);
      await ctx.close();
    }
    const mine = (await latestSubmissions(call)).find((s) => s.term === term);
    expect(mine).toBeDefined();
    expect(JSON.stringify(mine)).not.toContain(email);
    expect(Object.keys(mine!)).not.toContain('email');
    await page.goto('/admin/#submissions');
    await page.reload();
    const row = await waitingSubmissionRow(page, term);
    await expect(row).toContainText('Use what we have learned');
    await expect(row).not.toContainText(email);
  }
);

test(
  'every section shows that it is loading, Invitations and Releases too, and stops when the server does not answer (R584)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    const nav = page.getByRole('navigation', { name: 'Sections' });
    const loading = page.locator('.panel').getByRole('status').filter({ hasText: 'Loading…' });
    for (const [name, path] of [
      ['Overview', '**/api/v1/admin/overview'],
      ['Catalog', new URL('/', page.url()).href],
      ['Invitations', '**/api/v1/admin/invitations'],
      ['Releases', '**/api/v1/admin/publications']
    ] as const) {
      const open = () => nav.getByRole('button', { name, exact: true }).click();
      await page.goto('/admin/#users');
      await page.reload();
      await whileReading(page, path, open, () => expect(loading, name).toBeVisible());
      await expect(loading, name).toHaveCount(0);
      await page.route(path, (r) => r.abort('connectionreset'));
      await page.reload();
      await expect(page.getByRole('alert'), name).toHaveText(/try again|did not answer/i);
      await expect(loading, name).toHaveCount(0);
      await page.unroute(path);
    }
  }
);

test(
  'Catalog gives up on a published file that never arrives, says so and can load it again (R589)',
  { tag: ['@regression', '@C-ADMIN-09'] },
  async ({ admin: { page } }) => {
    await page.clock.install();
    await page.goto('/admin/#users');
    await page.reload();
    const loading = page.locator('.panel').getByRole('status').filter({ hasText: 'Loading…' });
    // Both files stay silent: one that arrived just now would give the other fifteen seconds more (0592)
    const files = '**/content/*.json';
    await page.route(files, () => {});
    await Promise.all([
      page.waitForRequest(files),
      page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Catalog', exact: true }).click()
    ]);
    await expect(loading).toBeVisible();
    await page.clock.fastForward(16_000);
    const alert = page.getByRole('alert');
    await expect(alert).toHaveText('The server did not answer. Check the connection and try again.');
    await expect(loading).toHaveCount(0);
    await page.unroute(files);
    await page.getByRole('button', { name: 'Reload' }).click();
    await expect(alert).toHaveCount(0);
    await expect(page.getByLabel('Search catalog')).toBeVisible();
  }
);

test(
  'a panel’s title sits at the same height with a note under it or without one (R585)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/admin/#health');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Issue reports' })).toBeVisible();
    // Beside a button the title is centred on it, so only the titles that stand alone are compared
    const heights = await page
      .locator('.panel-head:not(:has(> :nth-child(2))) .panel-title')
      .evaluateAll((titles) =>
        titles.map((t) => Math.round(t.getBoundingClientRect().top - t.closest('.panel')!.getBoundingClientRect().top))
      );
    expect(heights.length).toBeGreaterThan(2);
    expect(new Set(heights).size, `${heights}`).toBe(1);
  }
);

test(
  'Submissions says a list is empty only once the server has said so, for the filter on screen (R580)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    const row = { id: 'r580', status: 'with_editor', term: 'park the idea', explanationLanguage: 'en' };
    const list = '**/api/v1/admin/submissions?*';
    const answer = (submissions: object[]) => ({ json: { submissions, next: null, total: submissions.length } });
    const status = page.locator('.panel').getByRole('status');
    const empty = page.getByText('No submissions in this list.');
    const choose = (name: string) =>
      page.getByRole('radiogroup', { name: 'Status' }).getByRole('radio', { name }).click();
    await page.route(list, (r) =>
      r.fulfill(answer(r.request().url().includes('with_editor') ? [{ ...row, createdAt: Date.now() }] : []))
    );
    const pending = async () => {
      await expect(status).toHaveText('Loading…');
      await expect(page.getByText(/^0 submissions/)).toHaveCount(0);
      await expect(page.getByText(row.term)).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Accept', exact: true })).toHaveCount(0);
    };
    await page.goto('/admin/#overview');
    await page.reload();
    const open = page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Submissions' });
    await whileReading(page, list, () => open.click(), pending);
    await expect(page.getByText(row.term)).toBeVisible();
    // Another filter: the rows of the one before never stand under its title
    await whileReading(page, list, () => choose('Rejected'), pending);
    await expect(empty).toBeVisible();
    // No answer is not an empty list
    await page.route(list, (r) => r.abort('connectionreset'));
    await choose('Accepted');
    await expect(page.getByRole('alert')).toHaveText('The server did not answer. Check the connection and try again.');
    await expect(empty).toHaveCount(0);
    await expect(page.getByText(/^0 submissions/)).toHaveCount(0);
    await page.unroute(list);
  }
);

test('a list longer than a page shows the next one under it, and asks once however often it is tapped', async ({
  admin: { page }
}) => {
  const row = (id: string, term: string) => ({
    id,
    status: 'with_editor',
    term,
    explanationLanguage: 'en',
    createdAt: Date.now()
  });
  let reads = 0;
  await page.route('**/api/v1/admin/submissions?*', (r) => {
    const last = r.request().url().includes('before=2%7Cfirst');
    if (last) reads++;
    return r.fulfill({
      json: last
        ? { submissions: [row('second', 'table the motion')], next: null, total: null }
        : { submissions: [row('first', 'park the idea')], next: '2|first', total: 2 }
    });
  });
  await page.goto('/admin/?pages#submissions');
  const more = page.getByRole('button', { name: 'Show more', exact: true });
  await more.dblclick();
  await expect(page.locator('.term')).toHaveText(['park the idea', 'table the motion']);
  await expect(more).toHaveCount(0);
  await expect(page.getByText('2 submissions, the oldest first')).toBeVisible();
  expect(reads).toBe(1);
});

test('the catalog: search, audio coverage and a card’s details', async ({ admin: { page } }) => {
  await page.goto('/admin/#catalog');
  await page.reload();
  await expect(page.getByText(/^[\d,]+\scards?\s·\s[\d,]+\saudio clips?$/)).toBeVisible();
  // The list shows a page at a time
  const cards = page.locator('.cards li');
  await expect(cards).toHaveCount(50);
  await page.getByRole('button', { name: 'Show 50 more' }).click();
  await expect(cards).toHaveCount(100);
  await page.getByLabel('Search catalog').fill('circle back');
  await page.locator('.cards li', { hasText: 'circle back' }).first().getByRole('button').click();
  await expect(page.locator('.detail')).toContainText('Priority');
});

test(
  'a search that leaves out the open card closes it, and one that keeps it keeps it open (R143)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    await page.goto('/admin/#catalog');
    await page.reload();
    const search = page.getByLabel('Search catalog');
    await search.fill('circle back');
    await page.locator('.cards li', { hasText: 'circle back' }).first().getByRole('button').click();
    await expect(page.locator('.detail')).toContainText('circle back');
    await search.fill('circle');
    await expect(page.locator('.detail')).toContainText('circle back');
    await search.fill('zzqx no card says this');
    await expect(page.getByText('No card matches')).toBeVisible();
    await expect(page.locator('.detail')).toHaveCount(0);
    await expect(search).toBeFocused();
  }
);

test('releases: the history, and republishing an earlier generation as a new one @smoke @C-ADMIN-07', async ({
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
    .getByRole('button', { name: `Republish generation ${target.generation}`, exact: true })
    .click();
  await expect(page.getByText(`Generation ${latest + 1} is now live.`)).toBeVisible();
  // Put the newest build back on top so later tests run on it.
  const newest = before.find((p) => p.generation === latest)!;
  expect((await call('POST', `/api/v1/admin/publications/${newest.generation}/republish`)).status).toBe(201);
});

test('releases on staging: Publish to production says what is missing, asks first, then waits for approval on GitHub @C-ADMIN-08', async ({
  admin: { page }
}) => {
  // The local Worker has no GitHub token, like production: no button
  await page.goto('/admin/#releases');
  await page.reload();
  await expect(page.locator('table.releases tbody tr').first()).toBeVisible();
  const title = page.getByRole('heading', { name: 'Publish to production' });
  await expect(title).toHaveCount(0);

  // Staging's Worker answers with its checks (worker/src/release/promotion.test.ts covers how it reaches them)
  const commit = 'c'.repeat(40);
  const check = (label: string, detail: string | null = null) => ({ label, ok: !detail, detail });
  const checks = (green: boolean) => [
    check('Staging passed its outside check'),
    check('Staging passed its security check'),
    check('Staging runs like production'),
    check('The commit is on main'),
    check(
      'Every check on GitHub is green, with every journey and the update rehearsal in Chrome and Safari',
      green ? null : 'Every journey / safari, part 2: failure.'
    ),
    check('Production does not serve this release yet')
  ];
  const view = (green: boolean) => ({
    available: true,
    repository: 'jfbaro/fluent',
    staging: { generation: 7, releaseId: '9072f32ccaf70758', publishedAt: Date.now() },
    pass: { commit, releaseId: '9072f32ccaf70758', at: Date.now() },
    production: null,
    checks: checks(green),
    ready: green,
    run: null
  });
  let answer = view(false);
  let asked: unknown;
  await page.route('**/api/v1/admin/promotion', async (route) => {
    if (route.request().method() !== 'POST') return route.fulfill({ json: answer });
    asked = route.request().postDataJSON();
    answer = {
      ...answer,
      ready: false,
      run: { state: 'waiting', commit, startedAt: Date.now(), url: 'https://github.com/jfbaro/fluent/actions' }
    } as unknown as typeof answer;
    return route.fulfill({ status: 202, json: answer });
  });
  await page.reload();
  const panel = page.locator('section.panel', { has: title });
  const button = panel.getByRole('button', { name: 'Ask to publish to production' });
  await expect(panel.getByText('Every journey / safari, part 2: failure.')).toBeVisible();
  await expect(panel.getByText('Not yet')).toHaveCount(1);
  await expect(button).toBeDisabled();

  answer = view(true);
  await page.reload();
  await expect(button).toBeEnabled();
  await expect(panel.getByRole('link', { name: 'ccccccc' })).toHaveAttribute(
    'href',
    `https://github.com/jfbaro/fluent/commit/${commit}`
  );
  // The confirmation names exactly what production gets; cancelling sends nothing
  let question = '';
  page.once('dialog', (dialog) => ((question = dialog.message()), dialog.dismiss()));
  await button.click();
  await expect.poll(() => question).toContain('Production would get release 9072f32ccaf70758 from commit ccccccc');
  expect(question).toContain('This only asks. GitHub then asks you to approve');
  expect(asked).toBeUndefined();

  page.once('dialog', (dialog) => dialog.accept());
  await button.click();
  await expect(page.getByText('Asked GitHub. Approve the publish there.')).toBeVisible();
  expect(asked).toEqual({ commit });
  await expect(panel.getByText(/^Waiting for GitHub to start publishing ccccccc, asked /)).toBeVisible();
  await expect(panel.getByRole('link', { name: 'See it on GitHub' })).toHaveAttribute(
    'href',
    'https://github.com/jfbaro/fluent/actions'
  );
  await expect(button).toBeDisabled();

  // Once GitHub holds the run for the owner's approval, the panel says so and links to where to approve
  answer = {
    ...answer,
    run: { state: 'approval', commit, startedAt: Date.now(), url: 'https://github.com/jfbaro/fluent/actions/runs/1' }
  } as unknown as typeof answer;
  await page.reload();
  await expect(panel.getByText(/^Waiting for your approval on GitHub to publish ccccccc, asked /)).toBeVisible();
  await expect(panel.getByRole('link', { name: 'Approve on GitHub' })).toHaveAttribute(
    'href',
    'https://github.com/jfbaro/fluent/actions/runs/1'
  );
  await expect(button).toBeDisabled();

  // It fits a 320 pt phone: nothing runs off the side
  await page.setViewportSize({ width: 320, height: 700 });
  await expect(button).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const outside = await panel.evaluate((root) => {
    const edge = root.getBoundingClientRect().right;
    return [...root.querySelectorAll('*')]
      .filter((el) => el.getBoundingClientRect().right > edge + 1)
      .map((el) => el.textContent?.trim().slice(0, 40));
  });
  expect(outside).toEqual([]);
});

test('every section fits a 320 pt phone: nothing runs off the side and no label is cut @C-ADMIN-11', async ({
  admin: { page }
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  for (const tab of ['overview', 'invitations', 'usage', 'health', 'users', 'submissions', 'catalog', 'releases']) {
    await page.goto(`/admin/#${tab}`);
    await page.reload();
    await screenLoaded(page);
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
      // No words run past the right edge of their panel (a long address breaks instead)
      for (const panel of document.querySelectorAll<HTMLElement>('.main .panel')) {
        const edge = panel.getBoundingClientRect().right;
        for (const el of panel.querySelectorAll<HTMLElement>('*')) {
          if (el.closest('.table-wrap') || !el.offsetParent) continue;
          const right = el.getBoundingClientRect().right;
          if (right > edge + 1)
            problems.push(
              `“${el.textContent?.trim().slice(0, 40)}” runs ${Math.round(right - edge)} px out of its panel`
            );
        }
      }
      return problems;
    });
    expect(found, tab).toEqual([]);
  }
});

test(
  'on a phone the brand, the first tab, the page title and the panels start on one edge; on a computer the brand and the sections do (R498)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/admin/#users');
    await page.reload();
    await screenLoaded(page);
    const left = (selector: string) =>
      page
        .locator(selector)
        .first()
        .evaluate((el) => Math.round(el.getBoundingClientRect().left));
    /** Where the words of a button start, inside its padding */
    const textLeft = (selector: string) =>
      page
        .locator(selector)
        .first()
        .evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return Math.round(range.getBoundingClientRect().left);
        });
    const edge = await left('.brand img');
    expect(edge).toBeGreaterThanOrEqual(12);
    // The row centres the open tab whenever it or a tab changes size, as when the fonts arrive, so it goes back to its
    // start and the first tab is read in one step: no centring can come in between (R498)
    const firstTab = await page.getByRole('navigation', { name: 'Sections' }).evaluate((nav) => {
      nav.scrollLeft = 0;
      const range = document.createRange();
      range.selectNodeContents(nav.querySelector('button')!);
      return Math.round(range.getBoundingClientRect().left);
    });
    expect(firstTab).toBe(edge);
    expect(await left('.page-title')).toBe(edge);
    expect(await left('.main .panel')).toBe(edge);
    // The open tab stays in view, with the tabs on either side showing too
    await page.goto('/admin/#catalog');
    await page.reload();
    const tab = page.getByRole('button', { name: 'Catalog', exact: true });
    await expect(tab).toHaveAttribute('aria-current', 'page');
    const box = (await tab.boundingBox())!;
    expect(box.x).toBeGreaterThan(40);
    expect(box.x + box.width).toBeLessThan(390 - 40);

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.reload();
    await screenLoaded(page);
    const icon = await left('.brand img');
    for (const name of ['Overview', 'Usage', 'People', 'Releases'])
      expect(await textLeft(`nav button:has-text("${name}")`)).toBe(icon);
    expect(await left('.page-title')).toBe(await left('.main .panel'));
  }
);

test(
  'a long address keeps its domain whole: it moves to the next line, never breaks at a hyphen of its own (R76)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    // People on a phone, with an address whose domain has hyphens (universidade-federal.edu.br, say)
    const local = uniqueEmail('maria').split('@')[0];
    const email = `${local}@a-longer-domain.example.com`;
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/admin/#users');
    await page.reload();
    await page.getByRole('textbox', { name: 'Email address' }).fill(email);
    await inviteButton(page).click();
    const address = personRow(page, email).locator('.email');
    await expect(address).toHaveText(email);
    const lines = await address.evaluate((el) => {
      const lineOf = (node: Text, i: number) => {
        const range = document.createRange();
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        return Math.round(range.getClientRects()[0]?.top ?? -1);
      };
      const tops = { local: new Set<number>(), domain: new Set<number>() };
      let seenAt = false;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null)
        for (let i = 0; i < node.length; i++) {
          if (node.data[i] === '@') seenAt = true;
          else tops[seenAt ? 'domain' : 'local'].add(lineOf(node, i));
        }
      return {
        local: tops.local.size,
        domain: tops.domain.size,
        apart: Math.min(...tops.domain) > Math.max(...tops.local)
      };
    });
    // The address is too long for one line, so it breaks after its @ and the domain sits whole on the next line
    expect(lines).toEqual({ local: 1, domain: 1, apart: true });
  }
);

test(
  'the sign-in screen says in words that Google sign-in is not set up on this server, never a code such as NOT_FOUND (R75)',
  { tag: '@regression' },
  async ({ page, consoleErrors }) => {
    // A new staging: the Worker has no Google client, so it answers the start of a Google sign-in with 404 NOT_FOUND
    await page.route('**/api/v1/auth/google/start', (route) =>
      route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: '{"error":"NOT_FOUND","message":"NOT_FOUND"}'
      })
    );
    await page.goto('/admin/');
    await page.getByRole('button', { name: 'Continue with Google' }).click();
    const panel = page.locator('.panel', { has: page.getByRole('heading', { name: 'Sign in' }) });
    await expect(panel).toContainText('Google sign‑in is not set up on this server yet');
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText('NOT_FOUND');

    // The screen also knows from the sign-in options before anything is pressed
    await page.route('**/api/v1/auth/options', async (route) => {
      const res = await route.fetch();
      await route.fulfill({ response: res, json: { ...(await res.json()), google: null } });
    });
    await page.reload();
    await expect(panel).toContainText('Google sign‑in is not set up on this server yet');
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toHaveCount(0);
    // The failed start left nothing pending, so coming back does not try to finish it
    await expect(panel.getByRole('alert')).toHaveCount(0);

    // Any other failure says what happened in words, inside the panel
    await page.unroute('**/api/v1/auth/options');
    await page.unroute('**/api/v1/auth/google/start');
    await page.route('**/api/v1/auth/google/start', (route) =>
      route.fulfill({ status: 502, contentType: 'text/html', body: '<h1>Bad gateway</h1>' })
    );
    await page.reload();
    await page.getByRole('button', { name: 'Continue with Google' }).click();
    await expect(panel.getByRole('alert')).toHaveText('The server had a problem. Try again in a moment.');
    const gateway = (e: string) => e.includes('502 (Bad Gateway)');
    consoleErrors.splice(0, consoleErrors.length, ...consoleErrors.filter((e) => !gateway(e)));
  }
);

test(
  'a narrow catalog detail fits and gives focus back on Escape (R213)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/admin/#catalog');
    await page.reload();
    const entry = page.locator('.cards .entry').first();
    await entry.press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const close = dialog.getByRole('button', { name: 'Close' });
    await expect(close).toBeFocused();
    await page.evaluate(() => document.documentElement.style.setProperty('--text-unit', '2px'));
    await dialog.evaluate((el) => (el.scrollTop = el.scrollHeight));
    await expect(close).toBeInViewport();
    const copy = dialog.getByRole('button', { name: 'Copy ID' });
    await expect(copy).toBeInViewport({ ratio: 1 });
    const id = dialog.locator('.facts > div:last-child dd');
    expect((await id.boundingBox())!.y).toBeGreaterThan(
      (await close.boundingBox())!.y + (await close.boundingBox())!.height
    );
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(entry).toBeFocused();
  }
);

test(
  'account actions identify the person and field hints stay legible (R214)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    const email = uniqueEmail('address');
    await page.goto('/admin/#users');
    await page.reload();
    const field = page.getByLabel('Email address');
    await field.fill(email);
    await inviteButton(page).click();
    const row = personRow(page, email);
    await expect(row).toBeVisible();
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      for (const action of ['Block', 'Make admin'])
        await expect.soft(row.getByRole('button', { name: action })).toHaveAccessibleName(action + ' ' + email);
    }
    for (const colorScheme of ['dark', 'light'] as const) {
      await page.emulateMedia({ colorScheme });
      expect(
        await field.evaluate((el) => {
          const s = getComputedStyle(el, '::placeholder');
          const probe = document.createElement('span');
          el.after(probe);
          probe.style.color = 'var(--ink-2)';
          const matches = s.color === getComputedStyle(probe).color && s.opacity === '1';
          probe.remove();
          return matches;
        })
      ).toBe(true);
    }
  }
);

test(
  'a request that gets no answer is not called offline: a read offers Reload, a change says to check before repeating it (R144)',
  { tag: ['@regression', '@C-ADMIN-09'] },
  async ({ admin: { page, call } }) => {
    const email = uniqueEmail('unanswered');
    await call('POST', '/api/v1/admin/users', { email, role: 'learner' });
    await page.goto('/admin/#overview');
    await page.reload();
    const nav = page.getByRole('navigation', { name: 'Sections' });
    const alert = page.getByRole('alert');

    // The browser is online but the server never answers a read
    await page.route('**/api/v1/admin/users?*', (route) => route.abort('connectionreset'));
    await nav.getByRole('button', { name: 'People' }).click();
    await expect(alert).toHaveText('The server did not answer. Check the connection and try again.');
    await page.unroute('**/api/v1/admin/users?*');
    await page.getByRole('button', { name: 'Reload' }).click();
    await expect(alert).toHaveCount(0);
    await expect(personRow(page, email)).toBeVisible();

    // A change that gets no answer may have been made: it says to check, never "offline"
    await page.route('**/api/v1/admin/users/*', (route) => route.abort('connectionreset'));
    page.once('dialog', (d) => void d.accept());
    await personRow(page, email).getByRole('button', { name: 'Block' }).click();
    await expect(alert).toHaveText('We could not confirm the change. Reload to check it before trying again.');
    await page.unroute('**/api/v1/admin/users/*');
    await page.getByRole('button', { name: 'Reload' }).click();
    await expect(alert).toHaveCount(0);

    // Truly offline says so
    await page.context().setOffline(true);
    await nav.getByRole('button', { name: 'Overview' }).click();
    await expect(alert).toHaveText('You are offline. The admin needs a connection.');
    await page.context().setOffline(false);
    await page.getByRole('button', { name: 'Reload' }).click();
    await expect(alert).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Sign‑in protection' })).toBeVisible();
  }
);

test(
  'a section left while its request was still out never takes over Reload from the section on screen (R316)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    await page.goto('/admin/#overview');
    await page.reload();
    const nav = page.getByRole('navigation', { name: 'Sections' });
    const alert = page.getByRole('alert');

    // People's first read gets no answer, and its Reload is still out when the person moves to Overview offline
    let answer: () => void = () => {};
    const answered = new Promise<void>((resolve) => (answer = resolve));
    let reads = 0;
    await page.route('**/api/v1/admin/users?*', async (route) => {
      if (++reads > 1) await answered;
      await route.abort('connectionreset');
    });
    await nav.getByRole('button', { name: 'People' }).click();
    await expect(alert).toHaveText('The server did not answer. Check the connection and try again.');
    await page.getByRole('button', { name: 'Reload' }).click();
    await expect.poll(() => reads).toBe(2);
    await page.context().setOffline(true);
    await nav.getByRole('button', { name: 'Overview' }).click();
    await expect(alert).toHaveText('You are offline. The admin needs a connection.');
    // People's answer arrives late, after the section changed
    answer();
    await page.waitForTimeout(500);
    await page.unroute('**/api/v1/admin/users?*');
    await page.context().setOffline(false);

    // Reload loads Overview, the section on screen
    await page.getByRole('button', { name: 'Reload' }).click();
    await expect(alert).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Sign‑in protection' })).toBeVisible();
  }
);

test(
  'a section left between two of its reads never takes over Reload from the section on screen (R599)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    await page.goto('/admin/#overview');
    await page.reload();
    const nav = page.getByRole('navigation', { name: 'Sections' });
    const alert = page.getByRole('alert');

    // People's first read is answered only after the person moved to Overview, and its second one goes out then
    let answer: () => void = () => {};
    const left = new Promise<void>((resolve) => (answer = resolve));
    let asked = false;
    await page.route('**/api/v1/admin/users?*', async (route) => {
      const response = await route.fetch();
      asked = true;
      await left;
      await route.fulfill({ response });
    });
    await nav.getByRole('button', { name: 'People' }).click();
    await expect.poll(() => asked).toBe(true);
    await page.context().setOffline(true);
    await nav.getByRole('button', { name: 'Overview' }).click();
    await expect(alert).toHaveText('You are offline. The admin needs a connection.');
    answer();
    await page.waitForTimeout(500);
    await page.unroute('**/api/v1/admin/users?*');
    await page.context().setOffline(false);

    await page.getByRole('button', { name: 'Reload' }).click();
    await expect(page.getByRole('heading', { name: 'Sign‑in protection' })).toBeVisible();
    await expect(alert).toHaveCount(0);
  }
);

test(
  'a change that gets no answer after its section was left still says so, with no Reload of the section on screen',
  { tag: '@C-ADMIN-09' },
  async ({ admin: { page, call } }) => {
    const email = uniqueEmail('left');
    await call('POST', '/api/v1/admin/users', { email, role: 'learner' });
    await page.goto('/admin/#users');
    await page.reload();
    let answer: () => void = () => {};
    const left = new Promise<void>((resolve) => (answer = resolve));
    await page.route('**/api/v1/admin/users/*', async (route) => {
      await left;
      await route.abort('connectionreset');
    });
    page.once('dialog', (d) => void d.accept());
    await personRow(page, email).getByRole('button', { name: 'Block' }).click();
    await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Overview' }).click();
    await expect(page.getByRole('heading', { name: 'Sign‑in protection' })).toBeVisible();
    answer();
    await expect(page.getByRole('alert')).toHaveText(
      'We could not confirm the change. Reload to check it before trying again.'
    );
    await expect(page.getByRole('button', { name: 'Reload' })).toHaveCount(0);
  }
);

test(
  'pressing the tab of the section on screen keeps its error and its Reload (R600)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    await page.goto('/admin/#users');
    await page.reload();
    const overview = page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Overview' });
    const alert = page.getByRole('alert');
    const noAnswer = 'The server did not answer. Check the connection and try again.';

    // Pressed again while its first read is out
    let answer: () => void = () => {};
    const pressed = new Promise<void>((resolve) => (answer = resolve));
    await page.route('**/api/v1/admin/overview', async (route) => {
      await pressed;
      await route.abort('connectionreset');
    });
    await overview.click();
    await overview.click();
    answer();
    await expect(alert).toHaveText(noAnswer);

    // Pressed again with the error on screen
    await overview.click();
    await expect(alert).toHaveText(noAnswer);
    await page.unroute('**/api/v1/admin/overview');
    await page.getByRole('button', { name: 'Reload' }).click();
    await expect(page.getByRole('heading', { name: 'Sign‑in protection' })).toBeVisible();
  }
);

test('Back and Forward move between the sections opened, and each names its browser tab', async ({
  admin: { page }
}) => {
  await page.goto('/admin/#overview');
  await page.reload();
  await expect(page).toHaveTitle('Overview · Fluent Admin');
  const nav = page.getByRole('navigation', { name: 'Sections' });
  await nav.getByRole('button', { name: 'People' }).click();
  await expect(page).toHaveTitle('People · Fluent Admin');
  await expect(page.getByRole('heading', { level: 1, name: 'People' })).toBeFocused();
  await nav.getByRole('button', { name: 'Health' }).click();
  await expect(page).toHaveURL(/#health$/);
  await page.goBack();
  await expect(page).toHaveURL(/#users$/);
  await expect(page.getByRole('heading', { level: 1, name: 'People' })).toBeVisible();
  await expect(nav.getByRole('button', { name: 'People' })).toHaveAttribute('aria-current', 'page');
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole('heading', { level: 1, name: 'People' })).toBeVisible();
  await expect(page).toHaveTitle('People · Fluent Admin');
});

test(
  'at 320 pt with 130% text the Submissions filter keeps Accepted and Rejected whole: its options stand one under another (R155)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto('/admin/#submissions');
    await page.reload();
    await page.locator('.main .panel').first().waitFor();
    await page.evaluate(() => (document.documentElement.style.zoom = '1.3'));
    await wait(400);
    const filter = page.locator('.main .seg').first();
    await expect(filter).toHaveAttribute('data-overfull', '');
    // No word of any option is split over two lines
    const split = await filter.evaluate((seg) =>
      [...seg.querySelectorAll<HTMLElement>('[role=radio] .label')].flatMap((label) => {
        const text = label.firstChild!;
        const range = document.createRange();
        range.selectNodeContents(text);
        return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1 ? [label.textContent] : [];
      })
    );
    expect(split).toEqual([]);
  }
);

test(
  'Copy ID stays fully visible when the catalog font finishes loading at double text size (R241)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/admin/#catalog');
    await page.reload();
    await page.locator('.cards .entry').first().press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await page.evaluate(async () => {
      document.documentElement.style.setProperty('--text-unit', '2px');
      await document.fonts.ready;
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
    });
    const distance = await dialog.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      document.fonts.dispatchEvent(new Event('loadingdone'));
      return el.scrollHeight - el.scrollTop - el.clientHeight;
    });
    expect(distance).toBeLessThanOrEqual(1);
    await expect(dialog.getByRole('button', { name: 'Copy ID' })).toBeInViewport({ ratio: 1 });
  }
);

test(
  'Usage and Health keep the period chosen last when an earlier choice answers later (R496)',
  { tag: ['@regression', '@C-ADMIN-09'] },
  async ({ admin: { page } }) => {
    /** Holds the answer for `slow` days until `chosen` days is shown, then lets it arrive */
    async function lateAnswer(section: 'usage' | 'health', slow: number, chosen: number, shows: () => Promise<void>) {
      await page.goto(`/admin/#${section}`);
      await page.reload();
      await expect(page.getByRole('radio', { name: `${slow} days` })).toBeVisible();
      let answer: () => void = () => {};
      const held = new Promise<void>((resolve) => (answer = resolve));
      const path = new RegExp(`/api/v1/admin/${section}\\?days=${slow}$`);
      await page.route(path, async (route) => {
        const response = await route.fetch();
        await held;
        await route.fulfill({ response });
      });
      await page.getByRole('radio', { name: `${slow} days` }).click();
      await page.getByRole('radio', { name: `${chosen} days` }).click();
      await shows();
      const arrived = page.waitForResponse(path);
      answer();
      await arrived;
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      await expect(page.getByRole('radio', { name: `${chosen} days` })).toHaveAttribute('aria-checked', 'true');
      await shows();
      await page.unroute(path);
    }
    // Both screens say this for a period over 30 days, with or without data in it
    const recent = page.getByText('Account details, phone counts and exports cover the last 30 days.');
    await lateAnswer('usage', 7, 90, () => expect(recent).toBeVisible());
    await lateAnswer('health', 30, 90, () => expect(recent).toBeVisible());
  }
);

test(
  'Copy ID stays in view while an unusually long catalog word wraps at full size (R266)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/admin/#catalog');
    await page.reload();
    await page.locator('.cards .entry').first().press('Enter');
    const dialog = page.getByRole('dialog');
    await dialog.locator('.meaning').evaluate(async (paragraph) => {
      document.documentElement.style.setProperty('--text-unit', '2px');
      // A compound too long even at the minimum size wraps at its original size.
      paragraph.textContent = 'state‑of‑the‑art‑long‑term‑decision‑making‑process‑improvements';
      await document.fonts.ready;
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
    });
    const gap = await dialog.evaluate((el) => {
      // A browser may repair the jump on its own. The panel must also work without that help.
      el.style.setProperty('overflow-anchor', 'none');
      el.scrollTop = el.scrollHeight;
      document.fonts.dispatchEvent(new Event('loadingdone'));
      return el.scrollHeight - el.clientHeight - el.scrollTop;
    });
    expect(gap).toBeLessThanOrEqual(1);
    await expect(dialog.getByRole('button', { name: 'Copy ID' })).toBeInViewport({ ratio: 1 });
  }
);

test(
  'on a short desktop the sidebar can scroll to Sign out without moving the page (R243)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    await page.setViewportSize({ width: 1200, height: 360 });
    await page.goto('/admin/?short#overview');
    const signOut = page.getByRole('button', { name: 'Sign out' });
    await signOut.evaluate((button) => button.scrollIntoView({ block: 'nearest' }));
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await expect(signOut).toBeInViewport({ ratio: 1 });
    await page.getByRole('navigation').getByRole('button', { name: 'Overview' }).click();
    await expect(page.locator('.sign-ups')).toBeVisible();
    const counts = await page
      .locator('.sign-ups .totals')
      .evaluateAll((rows) => rows.map((row) => Math.round(row.getBoundingClientRect().width)));
    expect(counts).toHaveLength(2);
    expect(Math.abs(counts[0]! - counts[1]!)).toBeLessThanOrEqual(1);
  }
);

test(
  'Health uses the English Admin labels on a Brazilian browser (R244)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'language', { value: 'pt-BR' }));
    await page.route('**/admin/health?*', (route) =>
      route.fulfill({
        json: {
          releases: [],
          reports: { reports: [], next: null },
          attempts: [{ at: Date.UTC(2026, 11, 18), total: 3 }]
        }
      })
    );
    await page.goto('/admin/?language#health');
    await expect(page.getByText('2026-12-18')).toBeVisible();
    for (const name of ['Issue reports', 'Issue report attempts'])
      await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByRole('cell', { name: 'Anonymous × 3' })).toBeVisible();
  }
);

test('Health offers the owner a separate switch and the Admin worker only handles notifications', async ({ admin }) => {
  const { page, call } = admin;
  await page.goto('/admin/?alerts#health');
  await expect(page.getByRole('switch', { name: 'Alerts on this iPhone' })).toHaveAttribute('aria-checked', 'false');
  const health = await call('GET', '/api/v1/health');
  expect(health.status).toBe(200);
  expect(JSON.parse(health.body)).toEqual({ ok: true });
  const script = await page.request.get('/admin/alerts.js');
  expect(script.ok()).toBe(true);
  expect(await script.text()).toContain('notificationclick');
  expect(await script.text()).not.toMatch(/addEventListener\(['"]fetch|caches\./);
});
