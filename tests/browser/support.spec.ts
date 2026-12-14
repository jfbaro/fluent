/** Support on Ko-fi (decision 0013): the line in Settings and its note, the webhook, its privacy rules and the admin Support card. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { APIRequestContext } from '@playwright/test';
import { localCount, ROOT } from '../support/fluent.ts';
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

const PIX_KEY = '022ca4df-05c7-4c2f-b966-a28cd1f8b24b';

test('the last lines of Settings offer Support Fluent: a short note, a coffee on Jean’s Ko-fi page outside the app, and Pix with its QR code and Copy key', async ({
  context,
  learner: { page }
}) => {
  await context.route('https://ko-fi.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Ko-fi</title>' })
  );
  // The phone's clipboard is a stand-in that records what it is given
  await context.addInitScript(() => {
    const copied: string[] = [];
    (window as unknown as { copied: string[] }).copied = copied;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text: string) => void copied.push(text) }
    });
  });
  await page.goto('/settings');
  const line = page.getByRole('button', { name: /^Made by Jean\s·\sSupport Fluent$/ });
  await line.scrollIntoViewIfNeeded();
  await expect(line).toBeVisible();
  expect((await line.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await line.click();

  const sheet = page.getByRole('dialog', { name: 'Support Fluent' });
  await expect(sheet.getByText('I’m Jean, and I make Fluent', { exact: false })).toBeVisible();
  // On a phone the key's Copy button shows as the note opens; the QR code, for another phone, comes after it
  const copy = sheet.getByRole('button', { name: 'Copy key' });
  await expect(copy).toBeInViewport();
  const qr = sheet.getByRole('img', { name: 'Pix QR code' });
  expect((await copy.boundingBox())!.y).toBeLessThan((await qr.boundingBox())!.y);
  const kofi = sheet.getByRole('link', { name: 'Buy a coffee on Ko-fi' });
  await expect(kofi).toHaveAttribute('href', 'https://ko-fi.com/jfbaro');
  await expect(kofi).toHaveAttribute('target', '_blank');
  await expect(kofi).toHaveAttribute('rel', 'noopener noreferrer');
  const [tab] = await Promise.all([page.waitForEvent('popup'), kofi.click()]);
  await expect(tab).toHaveURL('https://ko-fi.com/jfbaro');
  await tab.close();
  await expect.poll(() => localCount(page, 'support.opened')).toBe(1);
  await expect.poll(() => localCount(page, 'support.kofi')).toBe(1);

  // Pix: the QR code is the app's own drawing, loaded from Fluent, and Copy key puts the key on the clipboard
  await qr.scrollIntoViewIfNeeded();
  await expect(qr).toBeVisible();
  expect(await qr.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  expect(new URL((await qr.getAttribute('src'))!, page.url()).origin).toBe(new URL(page.url()).origin);
  await expect(sheet.getByText(PIX_KEY)).toBeVisible();
  await copy.click();
  await expect(sheet.getByRole('button', { name: 'Key copied' })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { copied: string[] }).copied)).toEqual([PIX_KEY]);
  await expect.poll(() => localCount(page, 'support.pix')).toBe(1);
});

test(
  'the Pix key reads as what its card is for: larger than its label, in the app’s own figures, on lines of about the same length (R97)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 740 });
      await page.goto('/settings');
      const line = page.getByRole('button', { name: /^Made by Jean\s·\sSupport Fluent$/ });
      await line.scrollIntoViewIfNeeded();
      await line.click();
      const key = page.getByRole('dialog', { name: 'Support Fluent' }).getByText(PIX_KEY, { exact: true });
      await expect(key).toBeVisible();
      const look = await key.evaluate((el) => {
        const label = el.previousElementSibling!;
        const range = document.createRange();
        range.selectNodeContents(el);
        const lines = new Map<number, number>();
        for (const box of range.getClientRects()) {
          const top = Math.round(box.top);
          lines.set(top, (lines.get(top) ?? 0) + box.width);
        }
        const widths = [...lines.values()];
        return {
          bigger: parseFloat(getComputedStyle(el).fontSize) > parseFloat(getComputedStyle(label).fontSize),
          figures: getComputedStyle(el).fontVariantNumeric,
          lines: widths.length,
          even: Math.min(...widths) / Math.max(...widths)
        };
      });
      expect(look.bigger, `${width} pt: the key is set larger than “Pix key”`).toBe(true);
      expect(look.figures, `${width} pt: no fixed-width digits, which spread the key apart`).toBe('normal');
      expect(look.lines, `${width} pt`).toBeLessThanOrEqual(2);
      expect(look.even, `${width} pt: its two lines are about the same length`).toBeGreaterThan(0.7);
    }
  }
);
