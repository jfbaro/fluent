import { expect, test } from './fixtures.ts';
import { apiCaller, codeCount, nextCode, uniqueEmail, type Call } from '../support/fluent.ts';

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

test('an invitation link discloses who sees the email and uses one seat only after confirmation @smoke', async ({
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
    expect(new URL(page.url()).hash).toBe('');
    await page.getByRole('button', { name: 'Sign in with an email code' }).click();
    await page.fill('#email', email);
    await page.click('button[type=submit]');
    await page.waitForURL('**/sign-in/code');
    const inspect = async () =>
      (await apiCaller(page)('POST', '/api/v1/auth/invitation', { invitation: item.code })).json().status;
    expect(await inspect()).toBe('valid');
    await page.locator('.hidden-input').fill(await nextCode(email, seen));
    await page.waitForURL('**/your-way');
    expect(await inspect()).toBe('used');
    const list = (await call('GET', '/api/v1/admin/invitations')).json().items;
    expect(list.find((i: { id: string }) => i.id === item.id).people[0].email).toEqual(email);
    await page.goto('/invite#' + item.code);
    await expect(page.getByText(/You already use Fluent/)).toBeVisible();
  } finally {
    await configure(call, 'open');
  }
});
test('a spoken invitation accepts grouped digits and joins through Google', async ({ page, admin }) => {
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
    await page.waitForURL('**/your-way');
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
