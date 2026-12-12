#!/usr/bin/env node
/**
 * Ko-fi webhook and the admin Support report (docs/decisions/0013) against a local Worker. The local
 * verification token comes from worker/.dev.vars (npm run dev writes it).
 *
 *   BASE=http://127.0.0.1:8787 WRANGLER_LOG=/tmp/wrangler.log node tests/e2e/support.mjs
 */
import { readFileSync } from 'node:fs';
import { BASE, adminSession, chromium, report } from './helpers.mjs';

const TOKEN = /KOFI_VERIFICATION_TOKEN=(\S+)/.exec(readFileSync('worker/.dev.vars', 'utf8'))?.[1];
const { check, watch, finish } = report();
const run = Date.now();
const ANA = `Ana ${run}`;
const BRUNO = `Bruno ${run}`;

function payment(overrides = {}) {
  return {
    verification_token: TOKEN,
    message_id: `msg-${run}-${Math.random().toString(16).slice(2)}`,
    timestamp: new Date().toISOString(),
    type: 'Donation',
    is_public: true,
    from_name: ANA,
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

const post = (data) => fetch(`${BASE}/api/v1/webhooks/ko-fi`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ data: JSON.stringify(data) }) });

check('local verification token is configured', !!TOKEN);
check('a wrong token is refused', (await post(payment({ verification_token: 'nope' }))).status === 401);
check('a malformed payment is refused', (await post(payment({ amount: 'five' }))).status === 400);
const first = payment();
check('a tip is accepted with 200', (await post(first)).status === 200);
check('a retry with the same message_id is accepted again', (await post(first)).status === 200);
check('a private message is accepted', (await post(payment({ from_name: BRUNO, is_public: false, message: 'secret', amount: '3.50' }))).status === 200);

const browser = await chromium.launch();
const { page, call, signedIn } = await adminSession(browser);
watch(page, 'admin: ');
check('owner signs in', signedIn);
const support = JSON.parse((await call('GET', '/api/v1/admin/support')).body);
const ana = support.recent.filter((p) => p.name === ANA);
const bruno = support.recent.find((p) => p.name === BRUNO);
check('report shows the connection as configured', support.configured === true);
check('a retried message is stored once', ana.length === 1, String(ana.length));
check('a public message is kept', ana[0]?.message === 'Obrigada pelo app!');
check('a private message is not stored', bruno && bruno.message === null);
check('totals add up per currency', support.allTime.some((t) => t.currency === 'USD' && t.amount >= 8.5));
check('the supporter email is never returned', !JSON.stringify(support).includes('ana@example.com'));
await page.goto(`${BASE}/admin/#overview`);
await page.reload();
await page.waitForSelector('text=Support on Ko-fi');
check('the Overview shows the Support card', (await page.locator('text=Obrigada pelo app!').count()) > 0);
await page.screenshot({ path: '/tmp/admin-support.png', fullPage: true });
await browser.close();
finish();
