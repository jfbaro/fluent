/** Support on Ko-fi (decision 0013): the line in Settings and its note, the webhook, its privacy rules and the admin Support card. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { APIRequestContext } from '@playwright/test';
import { localCount, offlineReady, ROOT, settled, useInterface } from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

const run = Date.now();

const post = (request: APIRequestContext, data: unknown) =>
  request.post('/api/v1/webhooks/ko-fi', { form: { data: JSON.stringify(data) } });

test('Ko-fi payments are verified, stored once, keep private messages private and never keep emails', async ({
  request,
  admin
}) => {
  const token = /KOFI_VERIFICATION_TOKEN=(\S+)/.exec(readFileSync(join(ROOT, 'worker/.dev.vars'), 'utf8'))?.[1];
  function payment(overrides: Record<string, unknown> = {}) {
    return {
      verification_token: token,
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

  expect(token, 'npm run dev writes a local Ko-fi token').toBeTruthy();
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
  await expect(admin.page.getByRole('heading', { name: 'Support on Ko‑fi' })).toBeVisible();
  await expect(admin.page.getByText('Obrigada pelo app!').first()).toBeVisible();
});

const PIX_KEY = '022ca4df-05c7-4c2f-b966-a28cd1f8b24b';

test('the last lines of Settings offer Support Fluent: a short note, that the code is open source, a coffee on Jean’s Ko-fi page outside the app, and Pix with its QR code and Copy key', async ({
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
  // Before the ways to give, a line under the note says the code is open source and leads to it (decision 0122)
  const code = sheet.getByRole('link', { name: 'The app’s code is open source. See it on GitHub' });
  await expect(code).toBeInViewport();
  await expect(code).toHaveAttribute('href', 'https://github.com/jfbaro/fluent');
  await expect(code).toHaveAttribute('target', '_blank');
  await expect(code).toHaveAttribute('rel', 'noopener noreferrer');
  expect((await code.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  // On a phone the key's Copy button shows as the note opens; the QR code, for another phone, comes after it
  const copy = sheet.getByRole('button', { name: 'Copy key' });
  await expect(copy).toBeInViewport();
  const qr = sheet.getByRole('img', { name: 'Pix QR code' });
  expect((await copy.boundingBox())!.y).toBeLessThan((await qr.boundingBox())!.y);
  const kofi = sheet.getByRole('link', { name: 'Buy a coffee on Ko‑fi' });
  expect((await code.boundingBox())!.y).toBeLessThan((await kofi.boundingBox())!.y);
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
  'the support note and Pix fit one centred column offline at normal and double type (R205)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await offlineReady(page);
    await page.setViewportSize({ width: 320, height: 568 });
    await page.context().setOffline(true);
    for (const [name, code] of [
      ['English', 'en'],
      ['Português', 'pt-BR'],
      ['Español', 'es'],
      ['Français', 'fr']
    ] as const) {
      if (code !== 'en') await useInterface(page, name, code);
      await page.goto('/settings');
      await page.locator('button.quiet').click();
      const sheet = page.locator('dialog[open] .panel');
      await expect(sheet.locator('.key')).toHaveText(PIX_KEY);
      for (const scale of [1, 2]) {
        await page.evaluate((n) => (document.documentElement.style.fontSize = n * 16 + 'px'), scale);
        await settled(page);
        const layout = await sheet.evaluate((el) => {
          const body = el.querySelector('.sheet-body')!;
          const key = el.querySelector('.key')!;
          const bounds = el.getBoundingClientRect();
          const center = bounds.left + bounds.width / 2;
          const elements = Array.from(
            el.querySelectorAll('.sheet-title,.sheet-body,.open-source,.btn-primary,.pix,.key,.copy,.qr')
          );
          return {
            size: parseFloat(getComputedStyle(body).fontSize),
            balanced: getComputedStyle(body).textWrapStyle,
            centered: elements.every((item) => {
              const rect = item.getBoundingClientRect();
              return Math.abs(rect.left + rect.width / 2 - center) < 1 && getComputedStyle(item).textAlign === 'center';
            }),
            fits: el.scrollWidth <= el.clientWidth && elements.every((e) => e.scrollWidth <= e.clientWidth + 1),
            selectable: getComputedStyle(key).userSelect === 'all' || getComputedStyle(key).webkitUserSelect === 'all',
            targets: Array.from(el.querySelectorAll('a,button')).every((el) => el.clientHeight >= 44),
            copy: el.querySelector('.copy')!.getBoundingClientRect().bottom <= bounds.bottom
          };
        });
        expect.soft(layout.size).toBeCloseTo(17 * scale, 0);
        expect
          .soft(layout, code + ' at ' + scale)
          .toMatchObject({ balanced: 'balance', centered: true, fits: true, selectable: true, targets: true });
        if (scale === 1) expect.soft(layout.copy, code).toBe(true);
      }
      const qr = sheet.locator('img.qr');
      await qr.scrollIntoViewIfNeeded();
      await expect(qr).toBeInViewport();
      await expect.poll(() => qr.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
      await page.keyboard.press('Escape');
      await expect(sheet).toHaveCount(0);
    }
  }
);
