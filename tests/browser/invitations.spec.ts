import jsQR from 'jsqr';
import { expect, test } from './fixtures.ts';
import {
  apiCaller,
  codeCount,
  nextCode,
  uniqueEmail,
  offlineReady,
  signIn,
  openTab,
  cardAtRest,
  toFirstCard,
  type Call,
  adminAccount
} from '../support/fluent.ts';

async function configure(call: Call, signUp: string) {
  const answer = await call('PATCH', '/api/v1/admin/settings', { signUp });
  expect(answer.status, answer.body).toBe(200);
}
async function make(call: Call, seats = 1) {
  const response = await call('POST', '/api/v1/admin/invitations', { language: 'en', seats });
  expect(response.status, response.body).toBe(201);
  const result = response.json();
  return result.items.find((i: { id: string }) => i.id === result.created);
}

test('an invitation link discloses who sees the email and uses one seat only after confirmation @smoke @C-SIGNIN-08', async ({
  page,
  admin
}) => {
  const { call } = admin;
  await configure(call, 'invitations');
  try {
    const item = await make(call);
    const email = uniqueEmail('personal');
    const seen = codeCount(email);
    await page.goto('/invite#' + item.code);
    await expect(page.getByText(/will see the email address/)).toBeVisible();
    await expect(page.getByText(/only to sign you in/)).toHaveCount(0);
    await expect(page.getByText(/Your email identifies your account/)).toHaveCount(0);
    expect(new URL(page.url()).hash).toBe('');
    await page.getByRole('button', { name: 'Sign in with an email code' }).click();
    await page.fill('#email', email);
    await page.click('button[type=submit]');
    await page.waitForURL('**/sign-in/code');
    const inspect = async () =>
      (await apiCaller(page)('POST', '/api/v1/auth/invitation', { invitation: item.code })).json().status;
    expect(await inspect()).toBe('valid');
    await page.locator('.hidden-input').fill(await nextCode(email, seen));
    await toFirstCard(page);
    expect(await inspect()).toBe('used');
    const list = (await call('GET', '/api/v1/admin/invitations')).json().items;
    expect(list.find((i: { id: string }) => i.id === item.id).people[0].email).toEqual(email);
    await page.goto('/invite#' + item.code);
    await expect(page.getByText(/You already use Fluent/)).toBeVisible();
  } finally {
    await configure(call, 'open');
  }
});
test('a spoken invitation accepts grouped digits and joins through Google @C-SIGNIN-08', async ({ page, admin }) => {
  const { call } = admin;
  await configure(call, 'invitations');
  try {
    const item = await make(call, 2);
    await page.goto('/sign-in');
    await page.getByRole('button', { name: 'I have an invitation' }).click();
    const field = page.getByLabel('Invitation code');
    await expect(field).toBeVisible();
    expect(await field.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
    expect(await field.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
    await page.getByLabel('Invitation code').fill(item.code.match(/.{4}/g).join('-'));
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByText(/Places are limited/)).toBeVisible();
    await page.getByRole('button', { name: 'Continue with Google' }).click();
    await page.fill('#google-email', uniqueEmail('seats'));
    await page.getByRole('button', { name: 'Continue' }).click();
    await toFirstCard(page);
    const result = await call('GET', '/api/v1/admin/invitations');
    expect(result.json().items.find((i: { id: string }) => i.id === item.id).taken).toBe(1);
  } finally {
    await configure(call, 'open');
  }
});
test('a cancelled code offers a new invitation and ordinary sign-in', async ({ page, admin }) => {
  const item = await make(admin.call);
  await admin.call('DELETE', '/api/v1/admin/invitations/' + item.id);
  await page.goto('/invite#' + item.code);
  await expect(page.getByText('This invitation was cancelled.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'I have another invitation' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
});

test(
  'a refused or mistyped invitation keeps its buttons in line and clear of the text above them (R582)',
  { tag: '@regression' },
  async ({ page, admin }) => {
    /** Space above the main button, and how far the words of Sign in are from the middle of the screen */
    const layout = (above: string) =>
      page.evaluate((selector) => {
        const button = document.querySelector('.screen-intro .btn-primary')!.getBoundingClientRect();
        const words = document.createRange();
        words.selectNodeContents(document.querySelector('.screen-intro .btn-text')!);
        const { left, width } = words.getBoundingClientRect();
        return {
          space: Math.round(button.top - document.querySelector(selector)!.getBoundingClientRect().bottom),
          offCentre: Math.round(Math.abs(left + width / 2 - innerWidth / 2))
        };
      }, above);
    const item = await make(admin.call);
    await admin.call('DELETE', '/api/v1/admin/invitations/' + item.id);
    await page.goto('/invite#' + item.code);
    await expect(page.getByText('This invitation was cancelled.')).toBeVisible();
    expect(await layout('h1')).toEqual({ space: 32, offCentre: 0 });
    await page.getByRole('button', { name: 'I have another invitation' }).click();
    await page.getByLabel('Invitation code').fill('1234');
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    expect(await layout('[role="alert"]')).toEqual({ space: 12, offCentre: 0 });
  }
);

test('a member shares once, reopens digits and QR offline, then cancels and recovers the place @smoke', async ({
  page,
  admin,
  context
}) => {
  const email = uniqueEmail('offline-invitations');
  const { call } = admin;
  await configure(call, 'invitations');
  try {
    expect((await call('POST', '/api/v1/admin/users', { email })).status).toBe(201);
    await signIn(page, email);
    await cardAtRest(page);
    await offlineReady(page);
    await openTab(page, 'Settings');
    await page.getByRole('button', { name: /Invite\s*3/ }).click();
    await page.evaluate(() =>
      Object.defineProperty(navigator, 'share', {
        value: async (d: ShareData) => sessionStorage.setItem('sent', JSON.stringify(d))
      })
    );
    await page.getByRole('button', { name: 'Invite someone' }).click();
    await expect(page.getByText(/Available invitations: 2/)).toBeVisible();
    const sent = await page.evaluate(() => JSON.parse(sessionStorage.getItem('sent') ?? '{}'));
    expect(sent.url).toMatch(/\/invite#\d{12}$/);
    const code = sent.url.split('#')[1];
    expect(sent.text.replaceAll(' ', '')).toContain(code);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Invite someone' })).toBeDisabled();
    await page.getByRole('button', { name: 'Show code' }).click();
    await expect(page.getByRole('dialog').locator('strong')).toHaveText(code.match(/.{4}/g).join(' '));
    await page.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: 'QR code' }).click();
    await expect(page.getByRole('dialog').locator('canvas')).toHaveAttribute('width', /^[4-9]\d\d$/);
    const { width, pixels } = await page.locator('dialog canvas').evaluate((canvas: HTMLCanvasElement) => {
      const ctx = canvas.getContext('2d')!;
      const width = canvas.width / 3;
      const pixels = [];
      for (let y = 1; y < canvas.height; y += 3) {
        const row = ctx.getImageData(0, y, canvas.width, 1).data;
        for (let x = 1; x < canvas.width; x += 3) pixels.push(row[x * 4]!);
      }
      return { width, pixels };
    });
    expect(jsQR(new Uint8ClampedArray(pixels.flatMap((v) => [v, v, v, 255])), width, width)?.data).toBe(sent.url);
    await page.getByRole('button', { name: 'Close' }).click();
    await context.setOffline(false);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.getByRole('button', { name: 'Cancel invitation' }).click();
    await expect(page.getByText(/Available invitations: 3/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Show code' })).toHaveCount(0);
  } finally {
    await context.setOffline(false);
    await configure(call, 'open');
  }
});

test('phone Admin opens on Invitations, changes the three positions both ways and sets a zero starting grant @C-ADMIN-06', async ({
  admin
}) => {
  const { page, call } = admin;
  const settings = '/api/v1/admin/settings';
  const read = async () => (await call('GET', '/api/v1/admin/security')).json();
  const before = await read();
  try {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/admin/?phone');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Invitations');
    await expect(page.locator('nav button').first()).toHaveText('Invitations');
    await page.getByRole('button', { name: 'Overview', exact: true }).click();
    const change = async (button: string, state: string) => {
      page.once('dialog', (d) => void d.accept());
      await page.locator('section.sign-ups').getByRole('button', { name: button }).click();
      await expect(page.locator('.sign-ups-state')).toHaveText(state);
    };
    await change('By invitation', 'By invitation');
    await change('Pause sign‑ups', 'Paused');
    await change('By invitation', 'By invitation');
    await change('Open to everyone', 'Open');
    await change('By invitation', 'By invitation');
    const values = { initial: 0, days: 40, window: 90, award: 2, cap: 5 };
    const save = page.getByRole('button', { name: 'Save rules' });
    await page.locator('[name=window]').fill('91');
    await expect(save).toBeDisabled();
    for (const [name, value] of Object.entries(values))
      await page.locator('input[name=' + name + ']').fill(String(value));
    await save.click();
    await expect.poll(async () => (await read()).invitationRules).toEqual(values);
    const email = uniqueEmail('starts-zero');
    expect((await call('POST', '/api/v1/admin/users', { email })).status).toBe(201);
    const id = (await adminAccount(call, email))!.id;
    const history = async () => (await call('GET', '/api/v1/admin/users/' + id + '/invitations')).json();
    expect((await history()).available).toBe(0);
    await call('PATCH', settings, { invitationRules: before.invitationRules });
    expect((await history()).available).toBe(0);
    await page.getByRole('button', { name: 'People', exact: true }).click();
    await page.getByLabel('Search people').fill(email);
    const row = page.getByRole('row').filter({ hasText: email });
    // A row also holds the person's last 7 days (0482)
    await row.locator('summary', { hasText: 'Invitations' }).click();
    await expect(row.getByText('Added by an administrator')).toBeVisible();
  } finally {
    await call('PATCH', settings, { signUp: before.signUp, invitationRules: before.invitationRules });
  }
});

test('Admin sends a seats code in Portuguese, revokes access without a refund and ends new joins @smoke @C-ADMIN-06', async ({
  admin,
  page: guest
}) => {
  const { page, call } = admin;
  const email = uniqueEmail('public-seat');
  const note = 'Reading group ' + Date.now();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/admin/?seats');
  await page.getByRole('button', { name: 'New invitation' }).click();
  const modal = page.locator('dialog[open]').first();
  await modal.getByRole('button', { name: 'Seats', exact: true }).click();
  await modal.getByLabel(/Where will you share/).fill(note);
  await modal.getByLabel('Number of seats').fill('2');
  await modal.getByLabel('Message language').selectOption('pt-BR');
  await modal.getByRole('button', { name: 'Create', exact: true }).click();
  const whats = modal.getByRole('link', { name: 'WhatsApp' });
  await expect(whats).toBeVisible();
  const message = new URL((await whats.getAttribute('href'))!).searchParams.get('text')!;
  expect(message).toContain('expressões avançadas');
  expect(message).not.toContain(note);
  const url = message.split('\n').at(-1)!;
  expect(url).toMatch(/\/invite#\d{12}$/);
  expect(
    new URL((await modal.getByRole('link', { name: 'Email' }).getAttribute('href'))!).searchParams.get('body')
  ).toBe(message);
  await modal.getByRole('button', { name: 'Close' }).click();
  await guest.goto(url);
  await guest.getByRole('button', { name: 'Continue with Google' }).click();
  await guest.fill('#google-email', email);
  await guest.getByRole('button', { name: 'Continue' }).click();
  await toFirstCard(guest);
  await page.reload();
  await page.getByRole('button', { name: new RegExp(note) }).click();
  await expect(modal.getByText(email)).toBeVisible();
  page.once('dialog', (d) => void d.accept());
  await modal.getByRole('button', { name: 'Revoke' }).click();
  await expect(modal.getByText('Blocked')).toBeVisible();
  expect((await apiCaller(guest)('GET', '/api/v1/me')).status).toBe(401);
  const list = async () =>
    (await call('GET', '/api/v1/admin/invitations')).json().items.find((i: { note: string }) => i.note === note);
  expect((await list()).taken).toBe(1);
  page.once('dialog', (d) => void d.accept());
  await modal.getByRole('button', { name: 'End now' }).click();
  await expect(modal).not.toBeVisible();
  expect((await list()).cancelled).toBeTruthy();
  expect((await call('GET', '/api/v1/admin/usage?days=7')).json().invitationDays[0].used).toBeGreaterThan(0);
});

test(
  'phone invitations, the switch and the seats form fit at double text size (R231)',
  { tag: '@regression' },
  async ({ admin: { page, call } }) => {
    await configure(call, 'invitations');
    try {
      await page.setViewportSize({ width: 320, height: 568 });
      await page.goto('/admin/?large');
      await page.getByRole('button', { name: 'New invitation' }).waitFor();
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '32px';
        document.documentElement.style.setProperty('--text-unit', '2px');
      });
      const fits = async (selector: string) => {
        await expect
          .poll(() => page.locator(selector).evaluate((el) => el.scrollWidth - el.clientWidth))
          .toBeLessThanOrEqual(1);
      };
      await expect
        .poll(() =>
          page
            .locator('h1')
            .evaluate((el) => el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight))
        )
        .toBeLessThan(1.2);
      await page.getByRole('button', { name: 'New invitation' }).click();
      await page.getByRole('button', { name: 'Seats', exact: true }).click();
      await fits('dialog[open] form');
      await page.getByRole('button', { name: 'Close' }).click();
      await page.getByRole('button', { name: 'Overview', exact: true }).click();
      await page.locator('.sign-ups-state').waitFor();
      await fits('.sign-ups-state');
      await fits('body');
    } finally {
      await configure(call, 'open');
    }
  }
);
test('without an invitation, a new Google address gets a way back and an existing account can still sign in', async ({
  page,
  admin: { call }
}) => {
  await configure(call, 'invitations');
  try {
    const email = uniqueEmail('ask-member');
    await page.goto('/sign-in');
    const google = async () => {
      await page.getByRole('button', { name: 'Continue with Google' }).click();
      await page.fill('#google-email', email);
      await page.getByRole('button', { name: 'Continue' }).click();
    };
    await google();
    await expect(page.getByRole('heading', { name: 'An invitation is needed to join' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'I have an invitation' })).toBeVisible();
    expect((await call('POST', '/api/v1/admin/users', { email })).status).toBe(201);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await google();
    await toFirstCard(page);
  } finally {
    await configure(call, 'open');
  }
});

test('Admin sees one notice when a group fills and can offer a further seat on the same link', async ({
  browser,
  admin
}) => {
  const { page, call } = admin;
  const group = await make(call, 2);
  const path = '/api/v1/admin/invitations/' + group.id;
  for (let place = 1; place <= 2; place++) {
    const ctx = await browser.newContext();
    try {
      const guest = await ctx.newPage();
      await guest.goto('/invite#' + group.code);
      await guest.getByRole('button', { name: 'Continue with Google' }).click();
      await guest.fill('#google-email', uniqueEmail('seat-' + place));
      await guest.getByRole('button', { name: 'Continue' }).click();
      await toFirstCard(guest);
      expect((await apiCaller(guest)('PATCH', path, { seats: 3 })).status).toBe(403);
    } finally {
      await ctx.close();
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/admin/?filled#invitations');
  const toast = page.locator('.toast');
  await expect(toast).toContainText('All seats taken', { timeout: 3500 });
  await page.reload();
  await page.getByRole('button', { name: 'Used', exact: true }).click();
  const row = page.locator('.invite').filter({ hasText: '2 / 2' }).first();
  await expect(row).toBeVisible();
  await expect(toast).toHaveCount(0);
  await row.click();
  const dialog = page.locator('dialog[open]').first();
  page.once('dialog', (d) => void d.accept());
  await dialog.getByRole('button', { name: 'Add one seat' }).click();
  await expect(dialog.getByText('2 / 3', { exact: false }).first()).toBeVisible();
  await expect(dialog.locator('.digits')).toHaveText(group.code.match(/.{4}/g).join(' '));
  expect((await call('PATCH', path, { seats: 3 })).status).toBe(409);
  expect((await call('PATCH', path, { seats: 51 })).status).toBe(400);
  expect((await call('PATCH', '/api/v1/admin/invitations/' + (await make(call)).id, { seats: 2 })).status).toBe(409);
});

test(
  'after About Fluent, Invitations opens offline without another script (R232)',
  { tag: '@regression' },
  async ({ page, admin: { call }, context }) => {
    await configure(call, 'invitations');
    try {
      const email = uniqueEmail('invitation-update');
      expect((await call('POST', '/api/v1/admin/users', { email })).status).toBe(201);
      await signIn(page, email);
      await cardAtRest(page);
      await offlineReady(page);
      await context.setOffline(true);
      await openTab(page, 'Settings');
      await page.getByRole('button', { name: 'About Fluent' }).click();
      await expect(page.getByRole('heading', { name: 'About Fluent' })).toBeVisible();
      await page.getByRole('button', { name: 'Back', exact: true }).click();
      const scripts: string[] = [];
      page.on('request', (request) => {
        if (request.resourceType() === 'script') scripts.push(new URL(request.url()).pathname);
      });
      await page.getByRole('button', { name: /Invite\s*3/ }).click();
      await expect(page.getByRole('heading', { name: 'Invitations' })).toBeVisible();
      expect(scripts).toEqual([]);
    } finally {
      await context.setOffline(false);
      await configure(call, 'open');
    }
  }
);

/** Two unused codes on the same day, including the list a phone may have kept before sign-up changed. */
async function waitingInvitations(page: import('@playwright/test').Page, mode: 'invitations' | 'paused') {
  await offlineReady(page);
  await page.evaluate((mode) => sessionStorage.setItem('test-admission', mode), mode);
  await page.addInitScript(() => {
    const mode = sessionStorage.getItem('test-admission');
    const original = window.fetch;
    const created = Date.now() - 86400000;
    const items = ['102435786190', '947216035184'].map((code, i) => ({
      code,
      id: 'fixture' + i,
      created,
      expires: created + 30 * 86400000,
      note: null,
      language: 'en',
      people: [],
      seats: 1,
      taken: 0,
      cancelled: null
    }));
    window.fetch = (path, init) =>
      path === '/api/v1/invitations' && init?.method === 'GET'
        ? Promise.resolve(Response.json({ mode, available: 1, earned: null, items, more: false }))
        : original(path, init);
  });
  await page.goto('/settings/invitations');
  await expect(page.getByText('9472 1603 5184', { exact: true })).toBeVisible();
}

test(
  'each invitation identifies its own actions and the exact code before cancellation (R369)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await waitingInvitations(page, 'invitations');
    const cancel = page.getByRole('button', { name: 'Cancel', exact: true });
    await expect(cancel).toHaveCount(2);
    await expect.soft(cancel.nth(0)).toHaveAccessibleDescription('1024 3578 6190', { timeout: 1200 });
    await expect.soft(cancel.nth(1)).toHaveAccessibleDescription('9472 1603 5184', { timeout: 1200 });
    await cancel.nth(1).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('9472 1603 5184', { timeout: 2200 });
    await expect(dialog).not.toContainText('1024 3578 6190');
    await dialog.getByRole('button', { name: 'Keep invitation' }).click();
    await expect(cancel).toHaveCount(2);
    await page.evaluate(() => sessionStorage.setItem('test-admission', 'open'));
    await page.reload();
    await expect(page.getByText('Anyone can join without an invitation.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send again' }).first()).toBeEnabled();
  }
);
test(
  'when sign-up is paused the invitation list explains the pause and keeps the existing codes (R371)',
  { tag: '@regression' },
  async ({ learner: { page }, context }) => {
    await waitingInvitations(page, 'paused');
    await expect(page.getByText(/Sign‑up is paused/)).toBeVisible({ timeout: 2200 });
    const sendAgain = page.getByRole('button', { name: 'Send again' }).first();
    await expect(sendAgain).toBeDisabled();
    const activeColor = await page
      .getByRole('button', { name: 'Show code' })
      .first()
      .evaluate((el) => getComputedStyle(el).color);
    const muted = await sendAgain.evaluate((el) => getComputedStyle(el).color);
    expect.soft(muted).not.toBe(activeColor);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByText(/Sign‑up is paused/)).toBeVisible();
    const cancel = page.getByRole('button', { name: 'Cancel', exact: true }).first();
    await expect(cancel).toBeDisabled();
    expect(await cancel.evaluate((el) => getComputedStyle(el).color)).toBe(muted);
    await page.getByRole('button', { name: 'Show code' }).nth(1).click();
    await expect(page.getByRole('dialog').locator('strong')).toHaveText('9472 1603 5184');
  }
);
