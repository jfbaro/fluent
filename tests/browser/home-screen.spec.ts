/**
 * Add to Home Screen, study reminders and the note on computers (decision 0024).
 * Other specs answer these prompts up front (fixtures.ts); here they are left to appear.
 */
import type { BrowserContext, Page } from '@playwright/test';
import {
  apiCaller,
  d1,
  fakeHumanCheck,
  finishSession,
  offlineReady,
  signIn,
  uniqueEmail,
  wait
} from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

test.use({ prompts: true });

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const DESKTOP_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const note = (page: Page) => page.locator('aside.install-note');

/**
 * A stand-in push service: notification permission is granted and pushManager returns a subscription at a
 * Google address, so the test never depends on a real push service being reachable.
 */
async function fakePush(context: BrowserContext, permission: 'granted' | 'denied' = 'granted'): Promise<void> {
  await context.addInitScript((answer) => {
    // A real subscription outlives the page, so this one is kept in localStorage.
    const KEY = 'test.pushEndpoint';
    const endpoint =
      localStorage.getItem(KEY) ?? `https://fcm.googleapis.com/fcm/send/test-${Math.random().toString(36).slice(2)}`;
    const make = () => ({
      endpoint,
      options: { applicationServerKey: null },
      toJSON: () => ({
        endpoint,
        keys: {
          p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
          auth: 'BTBZMqHH6r4Tts7J_aSIgg'
        }
      }),
      unsubscribe: async () => (localStorage.removeItem(KEY), true)
    });
    class FakePushManager {
      async getSubscription() {
        return localStorage.getItem(KEY) ? make() : null;
      }
      async subscribe() {
        localStorage.setItem(KEY, endpoint);
        return make();
      }
    }
    (window as unknown as { PushManager: unknown }).PushManager = FakePushManager;
    Object.defineProperty(ServiceWorkerRegistration.prototype, 'pushManager', {
      get: () => new FakePushManager()
    });
    let state: NotificationPermission = localStorage.getItem(KEY) ? 'granted' : 'default';
    class FakeNotification {
      static get permission() {
        return state;
      }
      static async requestPermission() {
        return (state = answer);
      }
    }
    (window as unknown as { Notification: unknown }).Notification = FakeNotification;
  }, permission);
}

test.describe('iPhone in a browser tab', () => {
  test.use({ userAgent: IPHONE_UA });

  test('a note under the card shows how to add Fluent to the Home Screen, and Not now puts it off', async ({
    learner: { page }
  }) => {
    await expect(note(page)).toBeVisible();
    await expect(note(page)).toContainText('Get Fluent on your Home Screen');
    await note(page).getByRole('button', { name: 'Show me' }).click();
    const sheet = page.locator('dialog[open]');
    await expect(sheet.getByText('Add Fluent to your Home Screen')).toBeVisible();
    await expect(sheet.getByText('Scroll down and choose Add to Home Screen.')).toBeVisible();
    await sheet.getByRole('button', { name: 'Got it' }).click();

    await note(page).getByRole('button', { name: 'Not now' }).click();
    await expect(note(page)).toHaveCount(0);
    await page.reload();
    await expect(page.locator('article.card')).toBeVisible();
    await expect(note(page)).toHaveCount(0);

    // Settings keeps a quiet way back to the steps, and says reminders need the Home Screen app.
    await page.goto('/settings');
    await page.getByRole('button', { name: 'Add to Home Screen' }).click();
    await expect(page.locator('dialog[open]').getByText('Add Fluent to your Home Screen')).toBeVisible();
    await page.locator('dialog[open]').getByRole('button', { name: 'Got it' }).click();
    await page.goto('/settings/reminders');
    await expect(page.getByText('Add Fluent to your Home Screen to get reminders.')).toBeVisible();
  });
});

test.describe('installed iPhone app', () => {
  test.use({ userAgent: IPHONE_UA });
  test.beforeEach(async ({ context }) => {
    await context.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true }));
  });

  test('shows no Add to Home Screen note anywhere', async ({ learner: { page } }) => {
    await expect(page.locator('article.card')).toBeVisible();
    await wait(400);
    await expect(note(page)).toHaveCount(0);
    await page.goto('/settings');
    await expect(page.getByText('Reminders')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add to Home Screen' })).toHaveCount(0);
  });
});

test.describe('Android', () => {
  test.use({ userAgent: ANDROID_UA });

  test('Install opens the browser’s own install prompt in one tap', async ({ learner: { page } }) => {
    await expect(note(page)).toHaveCount(0);
    await page.evaluate(() => {
      const event = new Event('beforeinstallprompt', { cancelable: true }) as Event & Record<string, unknown>;
      event.prompt = async () => void ((window as unknown as { prompted: boolean }).prompted = true);
      event.userChoice = Promise.resolve({ outcome: 'accepted' });
      dispatchEvent(event);
    });
    await note(page).getByRole('button', { name: 'Install' }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { prompted?: boolean }).prompted)).toBe(true);
    await expect(note(page)).toHaveCount(0);
  });
});

test.describe('reminders', () => {
  test.use({ userAgent: ANDROID_UA });

  test('after a finished session, Remind me weekly saves this phone for a weekly reminder', async ({
    context,
    page
  }) => {
    // The stand-in is in place before sign-in, and setup finishes before the learner moves on, so no
    // navigation interrupts the first launch.
    const email = uniqueEmail('reminders-weekly');
    await fakePush(context);
    await signIn(page, email);
    await offlineReady(page);
    await finishSession(page);
    await expect(page.getByText('Want a reminder to come back?')).toBeVisible();
    await page.getByRole('button', { name: 'Remind me weekly' }).click();
    await expect(page.getByText('Reminders are on.')).toBeVisible();
    await expect(page.getByText('Want a reminder to come back?')).toHaveCount(0);

    const rows = d1(
      `SELECT p.frequency, p.next_at FROM push_subscriptions p JOIN users u ON u.id = p.user_id WHERE u.email = '${email}'`
    ) as { frequency: string; next_at: number }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]!.frequency).toBe('weekly');
    expect(rows[0]!.next_at - Date.now()).toBeGreaterThan(6.9 * 86_400_000);

    await page.goto('/settings');
    await expect(page.locator('.row', { hasText: 'Reminders' })).toContainText('Every week');
    await page.goto('/settings/reminders');
    await page.getByRole('radio', { name: 'Every day' }).click();
    await expect(page.getByRole('radio', { name: 'Every day' })).toHaveAttribute('aria-checked', 'true');
    await expect
      .poll(
        () =>
          (
            d1(
              `SELECT p.frequency FROM push_subscriptions p JOIN users u ON u.id = p.user_id WHERE u.email = '${email}'`
            )[0] as { frequency?: string }
          )?.frequency
      )
      .toBe('daily');
    await page.getByRole('radio', { name: 'Off' }).click();
    await expect
      .poll(
        () =>
          d1(`SELECT 1 FROM push_subscriptions p JOIN users u ON u.id = p.user_id WHERE u.email = '${email}'`).length
      )
      .toBe(0);
  });

  test('a refused notification permission says how to turn it on, and the offer does not come back', async ({
    context,
    page
  }) => {
    await fakePush(context, 'denied');
    await signIn(page, uniqueEmail('reminders-denied'));
    await offlineReady(page);
    await finishSession(page);
    await page.getByRole('button', { name: 'Remind me weekly' }).click();
    await expect(page.getByText('Notifications are off for Fluent.', { exact: false })).toBeVisible();
    await page.reload();
    await expect(page.getByText('All done for today')).toBeVisible();
    await wait(500);
    await expect(page.getByText('Want a reminder to come back?')).toHaveCount(0);
  });

  test('the server refuses push addresses outside the known push services', async ({ learner: { page } }) => {
    const res = await apiCaller(page)('PUT', '/api/v1/push-subscriptions', {
      endpoint: 'https://attacker.example/collect',
      p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
      auth: 'BTBZMqHH6r4Tts7J_aSIgg',
      frequency: 'weekly',
      nextAt: Date.now() + 86_400_000
    });
    expect(res.status).toBe(400);
    expect(res.json().error).toBe('INVALID_ENDPOINT');
  });
});

test('on a computer, the learner app says it is made for phones; the admin does not', async ({ browser }) => {
  const desktop = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    isMobile: false,
    hasTouch: false,
    userAgent: DESKTOP_UA,
    locale: 'en-US'
  });
  await fakeHumanCheck(desktop);
  const page = await desktop.newPage();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Fluent is made for phones' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue in this browser' }).click();
  await expect(page.getByRole('heading', { name: 'Fluent is made for phones' })).toHaveCount(0);
  await page.goto('/admin/');
  await wait(500);
  await expect(page.getByText('Fluent is made for phones')).toHaveCount(0);
  await desktop.close();
});

test('the Home Screen, the browser tab, Sign in and the admin show the same app icon (decision 0064)', async ({
  page,
  request
}) => {
  const html = await (await request.get('/')).text();
  const link = (rel: string): string => new RegExp(`<link rel="${rel}" href="([^"]+)"`).exec(html)![1]!;
  const install = await (await request.get(link('manifest'))).json();
  expect([install.id, install.start_url, install.scope], 'the installed app keeps its identity').toEqual([
    '/',
    '/',
    '/'
  ]);

  const pngs: { src: string; sizes: string; purpose: string }[] = [
    ...install.icons.filter((icon: { type: string }) => icon.type === 'image/png'),
    { src: link('apple-touch-icon'), sizes: '180x180', purpose: 'iPhone' }
  ];
  expect(pngs.map((icon) => `${icon.sizes} ${icon.purpose}`)).toEqual([
    '192x192 any',
    '512x512 any',
    '512x512 maskable',
    '180x180 iPhone'
  ]);
  for (const icon of pngs) {
    const res = await request.get(icon.src);
    expect(res.headers()['content-type']).toBe('image/png');
    expect(res.headers()['cache-control']).toContain('immutable');
    const png = await res.body();
    expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(icon.sizes);
  }

  const tabIcon = await request.get(link('icon'));
  expect(tabIcon.headers()['content-type']).toBe('image/svg+xml');
  expect(install.icons.map((icon: { src: string }) => icon.src)).toContain(link('icon'));
  const artwork = await tabIcon.text();

  await page.goto('/sign-in');
  const mark = page.locator('.brand img');
  await expect(mark).toBeVisible();
  expect(await mark.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  expect(await (await request.get((await mark.getAttribute('src'))!)).text(), 'Sign in shows the tab icon').toBe(
    artwork
  );
  expect(await (await request.get('/admin/icon.svg')).text(), 'the admin shows the same icon').toBe(artwork);
});
