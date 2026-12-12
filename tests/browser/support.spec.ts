/** Support on Ko-fi (decision 0013): the webhook, its privacy rules and the admin Support card. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { APIRequestContext } from '@playwright/test';
import { ROOT } from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

const TOKEN = /KOFI_VERIFICATION_TOKEN=(\S+)/.exec(readFileSync(join(ROOT, 'worker/.dev.vars'), 'utf8'))?.[1];
const run = Date.now();

function payment(overrides: Record<string, unknown> = {}) {
  return {
    verification_token: TOKEN,
    message_id: `msg-${run}-${Math.random().toString(16).slice(2)}`,
    timestamp: new Date().toISOString(),
    type: 'Donation',
    is_public: true,
    from_name: `Ana ${run}`,
    message: 'Obrigada pelo app!',
    amount: '5.00',
    url: 'https://ko-fi.com/Home/CoffeeShop?txid=00000000-1111-2222-3333-444444444444',
    email: 'ana@example.com',
    currency: 'USD',
    is_subscription_payment: false,
    is_first_subscription_payment: false,
    kofi_transaction_id: `tx-${run}`,
    shop_items: null,
    tier_name: null,
    shipping: null,
    ...overrides
  };
}

const post = (request: APIRequestContext, data: unknown) =>
  request.post('/api/v1/webhooks/ko-fi', { form: { data: JSON.stringify(data) } });

test('Ko-fi payments are verified, stored once, keep private messages private and never keep emails', async ({
  request,
  admin
}) => {
  expect(TOKEN, 'npm run dev writes a local Ko-fi token').toBeTruthy();
  expect((await post(request, payment({ verification_token: 'nope' }))).status()).toBe(401);
  expect((await post(request, payment({ amount: 'five' }))).status()).toBe(400);
  const first = payment();
  expect((await post(request, first)).status()).toBe(200);
  expect((await post(request, first)).status(), 'Ko-fi retries with the same message id').toBe(200);
  expect(
    (
      await post(request, payment({ from_name: `Bruno ${run}`, is_public: false, message: 'secret', amount: '3.50' }))
    ).status()
  ).toBe(200);

  const support = (await admin.call('GET', '/api/v1/admin/support')).json();
  expect(support.configured).toBe(true);
  const ana = support.recent.filter((p: { name: string }) => p.name === `Ana ${run}`);
  expect(ana).toHaveLength(1);
  expect(ana[0].message).toBe('Obrigada pelo app!');
  expect(support.recent.find((p: { name: string }) => p.name === `Bruno ${run}`).message).toBeNull();
  expect(
    support.allTime.some((t: { currency: string; amount: number }) => t.currency === 'USD' && t.amount >= 8.5)
  ).toBe(true);
  expect(JSON.stringify(support)).not.toContain('ana@example.com');

  await admin.page.goto('/admin/#overview');
  await admin.page.reload();
  await expect(admin.page.getByRole('heading', { name: 'Support on Ko-fi' })).toBeVisible();
  await expect(admin.page.getByText('Obrigada pelo app!').first()).toBeVisible();
});

test('the Support line stays hidden until a Ko-fi page is set', async ({ learner: { page } }) => {
  await page.goto('/settings');
  await expect(page.getByText('Support Fluent', { exact: false })).toHaveCount(0);
});
