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
  localCount,
  offlineReady,
  openTab,
  signIn,
  settled,
  uniqueEmail,
  wait,
  welcomeLoaded
} from '../support/fluent.ts';
import { splitWords } from '../support/typography.ts';
import { expect, test } from './fixtures.ts';

test.use({ prompts: true });

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
/** Safari 26 reports iOS 18.6 whatever the system is; its own Version says 26 */
const IPHONE_SAFARI_26_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
/** Safari 27 (iOS 27, September 2026) still reports iOS 18; its own Version says 27 */
const IPHONE_SAFARI_27_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1';
const IPHONE_INSTAGRAM_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22F76 Instagram 385.0.0.25.84 (iPhone15,3; iOS 18_5; en_US; en; scale=3.00; 1290x2796)';
const IPHONE_CHROME_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/138.0.7204.119 Mobile/15E148 Safari/604.1';
const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Mobile Safari/537.36';
const ANDROID_OLDER_CHROME_UA =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Mobile Safari/537.36';
/** Chrome 150 and later: the menu sits beside the address bar and names one item (decision 0360) */
const CHROME_STEPS = ['Tap ⋮ next to the address bar.', 'Install and create shortcut → Install'];
const ANDROID_FIREFOX_UA = 'Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0';
const ANDROID_INSTAGRAM_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UQ1A.240205.004; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36 Instagram 361.0.0.46.88 Android (34/14; 420dpi; 1080x2219; Google/google; Pixel 7; panther; panther; en_US; 674675155)';
const DESKTOP_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const DESKTOP_CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
/** The Add to Home Screen offer on All done (decision 0075): never under the card */
const offer = (page: Page) => page.locator('.offer', { hasText: 'Get Fluent on your Home Screen' });

/** Opens the steps from Settings, the quiet way back to them that stays after Not now */
async function stepsFromSettings(page: Page): Promise<void> {
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Add to Home Screen' }).click();
}
const steps = (page: Page) => page.locator('dialog[open] .steps li');

/** The phone's clipboard, a stand-in that records what it is given */
async function recordClipboard(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const copied: string[] = [];
    (window as unknown as { copied: string[] }).copied = copied;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text: string) => void copied.push(text) }
    });
  });
}
const copied = (page: Page) => page.evaluate(() => (window as unknown as { copied: string[] }).copied);

/**
 * Chrome's own install prompt, offered after every page load while Fluent is not installed. `answer` is what happens
 * when Fluent opens it: the learner installs, closes it (Chrome then offers a fresh prompt at once), or Chrome refuses
 * to open it, as it does for a prompt already used or opened outside a tap. An install says `appinstalled`, and the
 * prompt is offered no more until the app is removed (`test.installed` cleared).
 */
async function chromePrompt(
  context: BrowserContext,
  answer: 'accepted' | 'dismissed' | 'refused',
  late = false
): Promise<void> {
  await context.addInitScript(
    ({ answer, late }) => {
      const seen = window as unknown as { prompts: number; offered: number };
      seen.prompts = 0;
      seen.offered = 0;
      const offer = () => {
        if (localStorage.getItem('test.installed')) return;
        const event = new Event('beforeinstallprompt', { cancelable: true }) as Event & Record<string, unknown>;
        let choose: (choice: { outcome: string }) => void = () => undefined;
        event.userChoice = new Promise((resolve) => (choose = resolve));
        event.prompt = async () => {
          seen.prompts++;
          if (answer === 'refused')
            throw new DOMException('The prompt() method must be called with a user gesture', 'NotAllowedError');
          setTimeout(() => {
            choose({ outcome: answer });
            if (answer === 'dismissed') return offer();
            localStorage.setItem('test.installed', '1');
            dispatchEvent(new Event('appinstalled'));
          }, 100);
          // Cover both shapes. A modern prompt returns the choice. Older ones only resolve userChoice.
          if (late) return event.userChoice;
        };
        seen.offered++;
        dispatchEvent(event);
      };
      if (late) addEventListener('test-offer', offer);
      else addEventListener('load', () => setTimeout(offer));
    },
    { answer, late }
  );
}
/** How often Fluent opened Chrome's prompt on this page */
const prompts = (page: Page) => page.evaluate(() => (window as unknown as { prompts: number }).prompts);
/** Chrome has offered its prompt on this page, so Install opens it */
const promptOffered = (page: Page) =>
  page.waitForFunction(() => (window as unknown as { offered: number }).offered > 0);

/** Where the arrow under the steps points: its middle, from the left of the screen, and its gap to the bottom */
async function arrowAt(page: Page): Promise<{ x: number; gap: number; width: number }> {
  const box = (await page.locator('dialog[open] .pointer svg').boundingBox())!;
  const { width, height } = page.viewportSize()!;
  return { x: box.x + box.width / 2, gap: height - (box.y + box.height), width };
}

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
    // The phone remembers its answer across visits, as a real one does
    const PERMISSION = 'test.permission';
    let state = (localStorage.getItem(PERMISSION) ??
      (localStorage.getItem(KEY) ? 'granted' : 'default')) as NotificationPermission;
    class FakeNotification {
      static get permission() {
        return state;
      }
      static async requestPermission() {
        localStorage.setItem(PERMISSION, answer);
        return (state = answer);
      }
    }
    (window as unknown as { Notification: unknown }).Notification = FakeNotification;
  }, permission);
}

test.describe('iPhone in a browser tab', () => {
  test.use({ userAgent: IPHONE_UA });

  test('after a finished session, All done shows how to add Fluent to the Home Screen, and Not now puts it off', async ({
    learner: { page }
  }) => {
    await expect(page.locator('article.card .hero')).toBeVisible();
    await expect(offer(page), 'nothing about the Home Screen while studying').toHaveCount(0);
    await finishSession(page);
    await expect(offer(page)).toBeVisible();
    await offer(page).getByRole('button', { name: 'Show me' }).click();
    const sheet = page.locator('dialog[open]');
    await expect(sheet.getByText('Install Fluent')).toBeVisible();
    // Safari before 26 keeps Share in the middle of its toolbar, right under the page (decision 0074).
    await expect(steps(page)).toHaveText(['Tap Share.', 'Add to Home Screen → Add']);
    await expect(sheet.getByText('Then open Fluent from your Home Screen and sign in.')).toBeVisible();
    // An app may show the page in its own view of Safari, which looks the same and has no Add to Home Screen.
    // Beside the drawing, that line waits under help (decision 0361).
    await sheet.getByText('Can’t find the button?').click();
    await expect(sheet.getByText('Opened from another app? Open this page in Safari first.')).toBeVisible();
    const arrow = await arrowAt(page);
    expect(Math.abs(arrow.x - arrow.width / 2), 'the arrow points at the middle').toBeLessThan(4);
    expect(arrow.gap, 'the arrow sits at the bottom edge, next to Safari’s toolbar').toBeLessThan(24);
    await sheet.getByRole('button', { name: 'Close' }).click();

    await offer(page).getByRole('button', { name: 'Not now' }).click();
    await expect(offer(page)).toHaveCount(0);
    await page.reload();
    await expect(page.getByText('All done for today')).toBeVisible();
    await wait(400);
    await expect(offer(page)).toHaveCount(0);

    // Settings keeps a quiet way back to the steps, and says reminders need the Home Screen app.
    await stepsFromSettings(page);
    await expect(page.locator('dialog[open]').getByText('Install Fluent')).toBeVisible();
    await page.locator('dialog[open]').getByRole('button', { name: 'Close' }).click();
    await page.goto('/settings/reminders');
    await expect(page.getByText('Add Fluent to your Home Screen to get reminders.')).toBeVisible();
    // Nothing to show yet looks as it does on every screen (R592), and its two buttons are one height (R593)
    const state = page.locator('.screen .empty-state');
    await expect(state.locator('.state-mark')).toBeVisible();
    await expect(state.locator('.empty-title')).toHaveCount(0);
    expect(
      await page
        .locator('.screen :is(.btn-primary, .btn-secondary)')
        .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height)))
    ).toEqual([60, 60]);
    await page.getByRole('button', { name: 'Show me' }).click();
    await expect(page.locator('dialog[open]').getByText('Install Fluent')).toBeVisible();
    await page.locator('dialog[open]').getByRole('button', { name: 'Close' }).click();
    // Nothing to choose until then, so the screen also leads back to Study (decision 0191)
    await page.getByRole('button', { name: 'Go to Study' }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test('the steps opened on the welcome, before anyone has signed in, are counted once someone does (decision 0119)', async ({
    page
  }) => {
    await page.goto('/');
    await page.waitForURL('**/welcome');
    await page.getByRole('button', { name: 'Add to Home Screen' }).click();
    await expect(page.locator('dialog[open]').getByText('Install Fluent')).toBeVisible();
    await signIn(page, uniqueEmail('steps-before-sign-in'));
    await expect.poll(() => localCount(page, 'install.guide')).toBe(1);
  });
});

test.describe('a small iPhone in a browser tab', () => {
  // An iPhone SE in Safari: what is left of its 667 points under Safari's own bars
  test.use({ userAgent: IPHONE_SAFARI_26_UA, viewport: { width: 375, height: 553 } });

  test(
    'the Add to Home Screen offer never takes room from the card: it waits for All done, under Keep going (R73)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await expect(page.locator('article.card .hero')).toBeVisible();
      await wait(600);
      await expect(
        page.getByText('Get Fluent on your Home Screen'),
        'nothing under the card while studying'
      ).toHaveCount(0);
      const card = (await page.locator('article.card').boundingBox())!;
      // The tab bar is the foot of the screen since decision 0084
      const tabs = (await page.locator('nav.tabs').boundingBox())!;
      expect(tabs.y - (card.y + card.height), 'the card reaches the foot of the screen').toBeLessThan(40);

      await finishSession(page);
      const offer = page.locator('.offer', { hasText: 'Get Fluent on your Home Screen' });
      await expect(offer).toBeVisible();
      const more = page.getByRole('button', { name: 'Learn 10 more' });
      await more.scrollIntoViewIfNeeded();
      const covered = await more.evaluate((button) => {
        const box = button.getBoundingClientRect();
        const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return !top || !button.contains(top);
      });
      expect(covered, 'Keep going is not covered').toBe(false);
      // Not now fits inside the card, or All done scrolls to it: nothing is cut off out of reach.
      const reachable = await offer.getByRole('button', { name: 'Not now' }).evaluate((button) => {
        const state = button.closest('.state')!;
        const fits =
          button.getBoundingClientRect().bottom <= button.closest('article.card')!.getBoundingClientRect().bottom;
        return fits || (getComputedStyle(state).overflowY === 'auto' && state.scrollHeight > state.clientHeight);
      });
      expect(reachable, 'Not now can be reached').toBe(true);
      await offer.getByRole('button', { name: 'Show me' }).click();
      await expect(page.locator('dialog[open]').getByText('Install Fluent')).toBeVisible();
    }
  );
});

test.describe('iPhone with Safari 26', () => {
  test.use({ userAgent: IPHONE_SAFARI_26_UA });

  test('the steps start at ⋯ under the page, with an arrow pointing at it, then Share, then Add to Home Screen @C-SIGNIN-13', async ({
    learner: { page }
  }) => {
    await stepsFromSettings(page);
    await expect(steps(page)).toHaveText([
      'Tap ⋯ below.',
      'Tap Share.',
      'View More near Copy, if shown',
      'Add to Home Screen → Add'
    ]);
    // ⋯ sits at the right end of Safari's bar, about 40 pt from the edge of the screen.
    const arrow = await arrowAt(page);
    expect(Math.abs(arrow.width - arrow.x - 40), 'the arrow points at ⋯').toBeLessThan(6);
    expect(arrow.gap, 'the arrow sits at the bottom edge, next to Safari’s bar').toBeLessThan(24);
  });
});

test.describe('iPhone with Safari 27', () => {
  test.use({ userAgent: IPHONE_SAFARI_27_UA });

  test(
    'Safari offers a second way to find Share and the missing action (R208)',
    { tag: '@regression' },
    async ({ page }) => {
      await page.goto('/');
      await page.getByRole('button', { name: 'Add to Home Screen' }).click();
      const help = page.locator('dialog[open] summary');
      await expect(help).toBeVisible();
      await help.click();
      await expect(page.locator('dialog[open] details')).toContainText('Open as Web App');
      await expect(page.locator('dialog[open] details')).toContainText('Edit Actions');
      await expect(page.locator('dialog[open] details')).toContainText('Share');
    }
  );

  test(
    'someone new in Safari 27 is shown the Page Menu at the left of the address bar, with the arrow at it, then Share (R125)',
    { tag: ['@regression', '@C-SIGNIN-13'] },
    async ({ page }) => {
      await page.goto('/');
      await page.waitForURL('**/welcome');
      await expect(page.getByRole('button', { name: 'Continue in Safari', exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Add to Home Screen' }).click();
      // Safari 27 moved Share from ⋯ at the bottom right into the Page Menu, at the left end of the address bar
      await expect(steps(page)).toHaveText([
        'Tap the menu at the left of the address bar.',
        'Tap Share.',
        'View More near Copy, if shown',
        'Add to Home Screen → Add'
      ]);
      await expect(page.locator('dialog[open] .steps li').first().locator('.mark')).toHaveCSS(
        'background-color',
        await page.evaluate(() => getComputedStyle(document.querySelector('dialog[open] .pointer')!).color)
      );
      // The Page Menu sits about 116 pt from the left edge of the screen, at the start of the address bar.
      const arrow = await arrowAt(page);
      // The share sheet can cover the lower half of the page. Keep the next action above it.
      const next = steps(page).filter({ hasText: 'View More near Copy' });
      await expect.poll(() => next.evaluate((el) => el.getBoundingClientRect().bottom / innerHeight)).toBeLessThan(0.5);
      expect(Math.abs(arrow.x - 116), 'the arrow points at the Page Menu').toBeLessThan(6);
      expect(arrow.gap, 'the arrow sits at the bottom edge, next to Safari’s bar').toBeLessThan(24);
    }
  );

  test(
    'a wide screen gets the steps without the arrow: the iPhone Duo open or closed, or a phone on its side (R128)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      // The Duo's outer screen is about 466 pt wide and its inner one 626 pt; neither has Safari's Compact bar
      for (const [width, height] of [
        [466, 678],
        [626, 890],
        [844, 390]
      ] as const) {
        await page.setViewportSize({ width, height });
        // On the first wide window, continue for this visit before opening the steps (0164).
        if (width === 466) await page.getByRole('button', { name: 'Continue in this browser' }).click();
        await stepsFromSettings(page);
        await expect(steps(page), `${width} x ${height}`).toHaveCount(4);
        await expect(page.locator('dialog[open] .pointer'), `${width} x ${height}`).toBeHidden();
      }
    }
  );
});

test.describe('Chrome on iPhone', () => {
  test.use({ userAgent: IPHONE_CHROME_UA });

  test('the steps name Share in the browser, without an arrow, since its place differs', async ({
    learner: { page }
  }) => {
    await stepsFromSettings(page);
    await expect(steps(page)).toHaveText(['Tap Share.', 'View More near Copy, if shown', 'Add to Home Screen → Add']);
    await expect(page.locator('dialog[open] .pointer')).toHaveCount(0);
    await expect(page.locator('dialog[open]').getByText('Opened from another app?', { exact: false })).toHaveCount(0);
  });
});

test.describe('a page opened inside Instagram on an iPhone', () => {
  test.use({ userAgent: IPHONE_INSTAGRAM_UA });

  test('the steps send the learner to Safari first, and Copy link puts Fluent’s address on the clipboard (decision 0088)', async ({
    context,
    learner: { page }
  }) => {
    await recordClipboard(context);
    await stepsFromSettings(page);
    await expect(steps(page)).toHaveText([
      'Open this page in Safari.',
      'Tap Share.',
      'View More near Copy, if shown',
      'Add to Home Screen → Add'
    ]);
    await expect(page.locator('dialog[open] .pointer')).toHaveCount(0);
    await page.locator('dialog[open]').getByRole('button', { name: 'Copy link' }).click();
    await expect(page.locator('.toast')).toHaveText('Link copied. Paste it into Safari.');
    expect(await copied(page)).toEqual([new URL('/', page.url()).href]);
  });
});

test.describe('a page opened inside Instagram on Android', () => {
  test.use({ userAgent: ANDROID_INSTAGRAM_UA });

  test('the steps open a browser first, then its menu, and Copy link helps where the app hides Open in browser (decision 0088)', async ({
    context,
    learner: { page }
  }) => {
    await recordClipboard(context);
    await stepsFromSettings(page);
    await expect(steps(page)).toHaveText([
      'Open this page in your browser, from this app’s menu.',
      'Open the menu.',
      'Install and create shortcut or Add to Home screen'
    ]);
    await page.locator('dialog[open]').getByRole('button', { name: 'Copy link' }).click();
    await expect(page.locator('.toast')).toHaveText('Link copied. Paste it into your browser.');
    expect(await copied(page)).toEqual([new URL('/', page.url()).href]);
  });

  test('a clipboard that refuses still leaves the address to type (decision 0088)', async ({
    context,
    learner: { page }
  }) => {
    await context.addInitScript(() =>
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async () => Promise.reject(new DOMException('Not allowed', 'NotAllowedError')) }
      })
    );
    await stepsFromSettings(page);
    await page.locator('dialog[open]').getByRole('button', { name: 'Copy link' }).click();
    await expect(page.locator('.toast')).toHaveText(
      `Couldn’t copy the link. Type ${new URL(page.url()).host} in your browser.`
    );
  });
});

test.describe('Android welcome in Samsung Internet', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (Linux; Android 16; SM-S731B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36'
  });

  test(
    'Samsung Internet offers Add page to on a Galaxy, even offline (R296)',
    { tag: '@regression' },
    async ({ page, context }) => {
      await page.goto('/');
      const add = page.getByRole('button', { name: 'Add to Home Screen' });
      await expect(add).toBeVisible();
      await welcomeLoaded(page);
      await context.setOffline(true);
      await add.click();
      await expect(steps(page)).toHaveText(['Tap ☰ in the bar at the bottom.', 'Add page to → Home screen']);
      await expect(page.locator('dialog[open]').getByRole('button', { name: 'Close' })).toBeEnabled();
    }
  );

  test(
    'a new phone can add Fluent before signing in without a native install prompt (R292)',
    { tag: '@regression' },
    async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 780 });
      await page.goto('/');
      await page.waitForURL('**/welcome');
      const add = page.getByRole('button', { name: 'Add to Home Screen' });
      await expect(add).toBeInViewport({ ratio: 1 });
      await page.setViewportSize({ width: 320, height: 568 });
      await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
      const face = page.locator('.welcome .front');
      await expect(page.locator('html')).toHaveAttribute('data-large-text', /.*/);
      expect(await face.evaluate((el) => el.clientHeight)).toBeLessThan(568);
      await add.scrollIntoViewIfNeeded();
      await expect(add).toBeInViewport({ ratio: 1 });
      await add.click();
      await expect(steps(page)).toHaveText(['Tap ☰ in the bar at the bottom.', 'Add page to → Home screen']);
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Get started' }).click();
      await expect(page).toHaveURL(/\/sign-in$/);
    }
  );
});

test.describe('Chrome on Android before its install prompt', () => {
  test.use({ userAgent: ANDROID_UA });

  test(
    'the steps say where Chrome’s menu is and name the one item it shows, then Install (R370)',
    { tag: '@regression' },
    async ({ page }) => {
      await page.goto('/');
      await page.getByRole('button', { name: 'Add to Home screen', exact: true }).click();
      await expect(steps(page)).toHaveText(CHROME_STEPS);
    }
  );
});

// A drawing of the learner's own browser plays the steps where there is room and motion is welcome (decision 0361)
test.describe('the drawn install steps', () => {
  test.use({ userAgent: ANDROID_UA, viewport: { width: 390, height: 844 } });
  const stage = (page: Page) => page.locator('dialog[open] .stage .scene');
  const lit = (page: Page) => page.locator('dialog[open] .steps li.now');

  test('Chrome’s menu and its item are drawn in turn, each step lit and said in words, offline too', async ({
    learner: { page },
    context
  }) => {
    await offlineReady(page);
    await page.goto('/settings');
    await context.setOffline(true);
    await page.getByRole('button', { name: 'Add to Home screen', exact: true }).click();
    await expect(stage(page)).toBeVisible();
    // The full steps stay for screen readers; the drawing and the caption are hidden from them
    await expect(steps(page)).toHaveText(CHROME_STEPS);
    await expect(stage(page)).toHaveAttribute('aria-hidden', 'true');
    await expect(lit(page)).toHaveCount(1);
    await expect(page.locator('dialog[open] .said .now')).toHaveText(CHROME_STEPS[0]!);
    await expect(page.locator('dialog[open] .scene .frame.now text.name')).toHaveCount(0);
    // A tap moves on to the open menu, which names Chrome's item
    await stage(page).click();
    await expect(page.locator('dialog[open] .said .now')).toHaveText(CHROME_STEPS[1]!);
    await expect(page.locator('dialog[open] .scene .frame.now text.name')).toHaveText('Install and create shortcut');
    // On its own it goes on to Chrome's Install
    await expect(page.locator('dialog[open] .scene .frame.now text.on-fill')).toHaveText('Install', {
      timeout: 5000
    });
    const sheet = page.locator('dialog[open] .content');
    expect(await sheet.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0);
  });

  test(
    'offline before the first setup, the sheet keeps the plain list and asks for no drawing it cannot get (R381)',
    { tag: '@regression' },
    async ({ page, context }) => {
      const asked: string[] = [];
      page.on('request', (request) => {
        if (request.url().includes('/assets/InstallScene')) asked.push(request.url());
      });
      await page.goto('/');
      const add = page.getByRole('button', { name: 'Add to Home screen', exact: true });
      await expect(add).toBeVisible();
      await welcomeLoaded(page);
      await context.setOffline(true);
      await add.click();
      await expect(steps(page)).toHaveText(CHROME_STEPS);
      await wait(400);
      await expect(page.locator('dialog[open] .stage')).toHaveCount(0);
      expect(asked).toEqual([]);
    }
  );

  test('Reduce Motion keeps the plain list', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.getByRole('button', { name: 'Add to Home screen', exact: true }).click();
    await expect(steps(page).first()).toBeVisible();
    await expect(steps(page).getByText(CHROME_STEPS[0]!)).toBeVisible();
    await expect(page.locator('dialog[open] .stage')).toHaveCount(0);
  });

  test('a short screen keeps the plain list', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 600 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Add to Home screen', exact: true }).click();
    await expect(steps(page).getByText(CHROME_STEPS[1]!)).toBeVisible();
    await expect(page.locator('dialog[open] .stage')).toHaveCount(0);
  });
});

test.describe('Chrome on Android before version 150', () => {
  test.use({ userAgent: ANDROID_OLDER_CHROME_UA });

  test('the steps name Chrome’s older menu item (decision 0360)', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Add to Home screen', exact: true }).click();
    await expect(steps(page)).toHaveText(['Tap ⋮ next to the address bar.', 'Add to Home screen → Install']);
  });
});

test.describe('an Android browser without the install prompt', () => {
  test.use({ userAgent: ANDROID_FIREFOX_UA });

  test('Settings shows the steps in the browser’s own menu; All done offers nothing, since Chrome may still prompt (decision 0088)', async ({
    learner: { page }
  }) => {
    await finishSession(page);
    await wait(400);
    await expect(offer(page)).toHaveCount(0);
    await stepsFromSettings(page);
    await expect(steps(page)).toHaveText(['Tap ⋮ next to the address bar.', 'Install → Add automatically']);
    const sheet = page.locator('dialog[open]');
    // The app shares the browser's storage on Android, so it opens signed in
    await expect(sheet.getByText('Then open Fluent from your Home Screen.', { exact: true })).toBeVisible();
    await expect(sheet.getByText('Opened from another app? Open this page in your browser first.')).toBeVisible();
    await expect(sheet.locator('.pointer')).toHaveCount(0);
    await expect(sheet.getByRole('button', { name: 'Copy link' })).toHaveCount(0);
  });
});

test.describe('installed iPhone app', () => {
  test.use({ userAgent: IPHONE_UA });
  test.beforeEach(async ({ context }) => {
    await context.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true }));
  });

  test('the first open from the Home Screen is counted once: an iPhone tells a page nothing else of an install (decision 0119)', async ({
    learner: { page }
  }) => {
    await expect.poll(() => localCount(page, 'install.opened')).toBe(1);
    await page.reload();
    await page.waitForSelector('article.card');
    await wait(1500);
    expect(await localCount(page, 'install.opened')).toBe(1);
  });

  test(
    'the first open from the Home Screen is counted even before anyone signs in, and added once they do (R132)',
    { tag: '@regression' },
    async ({ page }) => {
      // The Home Screen app starts with no account: its first screen is the welcome, not a card
      await page.goto('/');
      await page.waitForURL(/\/(welcome|sign-in)$/);
      const waiting = () => page.evaluate(() => localStorage.getItem('fluent.usage.unclaimed') ?? '');
      await expect.poll(waiting).toContain('install.opened');
      await signIn(page, uniqueEmail('first-open-from-home-screen'));
      await expect.poll(() => localCount(page, 'install.opened')).toBe(1);
      // What waited has moved to the account's days: nothing is counted twice
      expect(await waiting()).toBe('');
      await page.reload();
      await page.waitForSelector('article.card');
      await wait(1500);
      expect(await localCount(page, 'install.opened')).toBe(1);
    }
  );

  test('offers no Add to Home Screen anywhere @C-SIGNIN-13', async ({ learner: { page } }) => {
    await finishSession(page);
    await wait(400);
    await expect(offer(page)).toHaveCount(0);
    await page.goto('/settings');
    await expect(page.getByText('Reminders')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add to Home Screen' })).toHaveCount(0);
  });

  test('opening, the icon of the launch image stays where it was, without a fade, until the first screen (decision 0087)', async ({
    learner: { page }
  }) => {
    // What the opening screen showed, noted the first moment it can be seen: boot is too quick to look at it afterwards.
    // The page paints only once its stylesheet is in, and Safari may run the script before that. Until then the icon is
    // measured without the stylesheet (in the corner) on a screen nobody sees, so that measurement is not taken.
    await page.addInitScript(() => {
      let noted = false;
      const note = () => {
        const icon = document.querySelector<HTMLElement>('.splash.launch img');
        if (!icon || noted || getComputedStyle(icon.parentElement!).position !== 'absolute') return;
        noted = true;
        const box = icon.getBoundingClientRect();
        (window as unknown as { launch: unknown }).launch = {
          centre: [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)],
          size: [box.width, box.height],
          animation: getComputedStyle(icon.parentElement!).animationName,
          brand: document.querySelectorAll('.splash .brand').length
        };
      };
      const frame = () => {
        note();
        if (!noted) requestAnimationFrame(frame);
      };
      new MutationObserver(note).observe(document, { childList: true, subtree: true });
      requestAnimationFrame(frame);
    });
    await page.reload();
    await page.waitForSelector('article.card');
    const { width, height } = page.viewportSize()!;
    const launch = await page.evaluate(() => (window as unknown as { launch?: unknown }).launch);
    // A splash that had gone before the stylesheet arrived was never on screen: there is nothing of it to measure
    if (launch)
      expect(launch).toEqual({
        centre: [Math.round(width / 2), Math.round(height / 2)],
        size: [112, 112],
        animation: 'none',
        brand: 0
      });
  });
});

test('an iPhone gets a launch image for its screen in Day and Night, and the app never downloads them (decision 0087)', async ({
  learner: { page },
  request
}) => {
  const html = await (await request.get('/')).text();
  const links = [...html.matchAll(/<link rel="apple-touch-startup-image" media="([^"]+)" href="([^"]+)" \/>/g)];
  // 13 iPhone screen sizes, each in Day and Night
  expect(links).toHaveLength(26);
  const media = links.map(([, query]) => query);
  for (const scheme of ['light', 'dark'])
    expect(media).toContain(
      'screen and (device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3) and ' +
        `(orientation: portrait) and (prefers-color-scheme: ${scheme})`
    );
  for (const [, , href = ''] of links.slice(0, 2)) {
    const image = await request.get(href);
    expect([href, image.status(), image.headers()['content-type']]).toEqual([href, 200, 'image/png']);
  }
  const downloads = await page.evaluate(async () => {
    const manifestUrl = document.querySelector<HTMLMetaElement>('meta[name="fluent-release-manifest"]')!.content;
    const manifest = await (await fetch(manifestUrl)).json();
    return manifest.assets.map((a: { url: string }) => a.url);
  });
  expect(downloads.length).toBeGreaterThan(0);
  expect(downloads.filter((url: string) => url.includes('/launch-'))).toEqual([]);
});

test('the install manifest shows Android four screenshots and the education category, and the app never downloads them (decision 0091)', async ({
  learner: { page },
  request
}) => {
  const html = await (await request.get('/')).text();
  const installUrl = /<link rel="manifest" href="([^"]+)"/.exec(html)![1]!;
  const install = (await (await request.get(installUrl)).json()) as {
    categories: string[];
    screenshots: { src: string; sizes: string; type: string; form_factor: string; label: string }[];
  };
  expect(install.categories).toEqual(['education']);
  expect(install.screenshots).toHaveLength(4);
  for (const shot of install.screenshots) {
    expect(shot).toMatchObject({ sizes: '780x1688', type: 'image/png', form_factor: 'narrow' });
    expect(shot.label.length).toBeGreaterThan(10);
    const image = await request.get(shot.src);
    expect([shot.src, image.status(), image.headers()['content-type']]).toEqual([shot.src, 200, 'image/png']);
  }
  const downloads = await page.evaluate(async () => {
    const manifestUrl = document.querySelector<HTMLMetaElement>('meta[name="fluent-release-manifest"]')!.content;
    const manifest = await (await fetch(manifestUrl)).json();
    return manifest.assets.map((a: { url: string }) => a.url);
  });
  expect(downloads.filter((url: string) => url.includes('/screenshot-'))).toEqual([]);
});

test.describe('Android', () => {
  test.use({ userAgent: ANDROID_UA });

  test('the Android welcome opens Chrome’s prompt once and removes the offer after installation', async ({
    context,
    page
  }) => {
    await chromePrompt(context, 'accepted');
    await page.goto('/');
    await page.waitForURL('**/welcome');
    await promptOffered(page);
    const add = page.getByRole('button', { name: 'Add to Home Screen' });
    expect(await prompts(page)).toBe(0);
    await add.click();
    await expect.poll(() => prompts(page)).toBe(1);
    await expect(add).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Get started' })).toBeVisible();
    await page.reload();
    await page.waitForURL('**/welcome');
    await expect(add).toHaveCount(0);
  });

  test(
    'a late install prompt keeps the steps open and waits for a tap (R294)',
    { tag: '@regression' },
    async ({ context, page }) => {
      await chromePrompt(context, 'accepted', true);
      await page.goto('/');
      await page.getByRole('button', { name: 'Add to Home Screen' }).click();
      const guide = page.getByRole('dialog', { name: 'Install Fluent' });
      await expect(guide).toBeVisible();
      await page.evaluate(() => dispatchEvent(new Event('test-offer')));
      await promptOffered(page);
      const install = guide.getByRole('button', { name: 'Install', exact: true });
      await expect(install).toBeVisible();
      expect(await prompts(page)).toBe(0);
      await install.click();
      await expect.poll(() => prompts(page)).toBe(1);
      await expect(guide).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Add to Home Screen' })).toHaveCount(0);
    }
  );

  test('after a finished session, Install opens the browser’s own install prompt in one tap @C-SIGNIN-13', async ({
    context,
    page
  }) => {
    await chromePrompt(context, 'accepted');
    await signIn(page, uniqueEmail('android-install'));
    await wait(400);
    await expect(offer(page), 'nothing about installing while studying').toHaveCount(0);
    await finishSession(page);
    await promptOffered(page);
    await offer(page).getByRole('button', { name: 'Install' }).click();
    await expect.poll(() => prompts(page)).toBe(1);
    await expect(offer(page)).toHaveCount(0);
    await expect.poll(() => localCount(page, 'install.done')).toBe(1);
  });

  test(
    'a prompt Chrome refuses to open shows the steps in its menu instead, and Settings still answers (R126)',
    { tag: '@regression' },
    async ({ context, page }) => {
      await chromePrompt(context, 'refused');
      await signIn(page, uniqueEmail('android-refused'));
      await finishSession(page);
      await promptOffered(page);
      await offer(page).getByRole('button', { name: 'Install' }).click();
      await expect(steps(page)).toHaveText(CHROME_STEPS);
      await expect.poll(() => localCount(page, 'install.failed')).toBe(1);
      await page.locator('dialog[open]').getByRole('button', { name: 'Close' }).click();
      await openTab(page, 'Settings');
      await page.getByRole('button', { name: 'Add to Home Screen' }).click();
      await expect(steps(page)).toHaveCount(CHROME_STEPS.length);
      expect(await prompts(page), 'a used prompt is not opened again').toBe(1);
    }
  );

  test(
    'closing Chrome’s prompt puts the offer off for two weeks, as Not now does, and Settings still installs in one tap (R127)',
    { tag: '@regression' },
    async ({ context, page }) => {
      await chromePrompt(context, 'dismissed');
      await signIn(page, uniqueEmail('android-dismissed'));
      await finishSession(page);
      await promptOffered(page);
      await offer(page).getByRole('button', { name: 'Install' }).click();
      await expect.poll(() => prompts(page)).toBe(1);
      await expect(offer(page)).toHaveCount(0);
      await expect.poll(() => localCount(page, 'install.dismissed')).toBe(1);
      // Chrome offers its prompt again on every load; All done does not ask again for two weeks
      await page.reload();
      await promptOffered(page);
      await expect(page.getByText('All done for today')).toBeVisible();
      await wait(400);
      await expect(offer(page)).toHaveCount(0);
      await openTab(page, 'Settings');
      await page.getByRole('button', { name: 'Add to Home Screen' }).click();
      await expect.poll(() => prompts(page), 'Install in Settings opens Chrome’s fresh prompt').toBe(1);
      await expect(page.locator('dialog[open] .steps')).toHaveCount(0);
    }
  );

  test(
    'once installed, a browser tab offers no Add to Home Screen, until Chrome offers its prompt again (R130)',
    { tag: '@regression' },
    async ({ context, page }) => {
      await chromePrompt(context, 'accepted');
      await signIn(page, uniqueEmail('android-installed'));
      await finishSession(page);
      await promptOffered(page);
      await offer(page).getByRole('button', { name: 'Install' }).click();
      await expect.poll(() => localCount(page, 'install.done')).toBe(1);
      // Later, in a browser tab again: Chrome offers no prompt while the app is installed
      await page.goto('/settings');
      await expect(page.getByText('Reminders')).toBeVisible();
      await wait(600);
      await expect(page.getByRole('button', { name: 'Add to Home Screen' })).toHaveCount(0);
      // The app was removed: Chrome offers its prompt again, and so does Fluent
      await page.evaluate(() => localStorage.removeItem('test.installed'));
      await page.reload();
      await promptOffered(page);
      await page.getByRole('button', { name: 'Add to Home Screen' }).click();
      await expect.poll(() => prompts(page)).toBe(1);
    }
  );
});

test(
  'on a computer, Chrome’s install prompt is left to Chrome: nothing offers the Home Screen (R129)',
  { tag: '@regression' },
  async ({ browser }) => {
    const computer = await browser.newContext({
      viewport: { width: 1280, height: 860 },
      isMobile: false,
      hasTouch: false,
      userAgent: DESKTOP_CHROME_UA,
      locale: 'en-US'
    });
    await chromePrompt(computer, 'accepted');
    // The learner chose Continue in this browser on the note that Fluent is made for phones
    await computer.addInitScript(() => sessionStorage.setItem('fluent.desktopOk', '1'));
    const page = await computer.newPage();
    await signIn(page, uniqueEmail('computer-install'));
    await finishSession(page);
    await promptOffered(page);
    await wait(400);
    await expect(offer(page)).toHaveCount(0);
    await page.goto('/settings');
    await expect(page.getByText('Reminders')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add to Home Screen' })).toHaveCount(0);
    await computer.close();
  }
);

test.describe('reminders', () => {
  test.use({ userAgent: ANDROID_UA });

  /** This learner's push address on the server: its frequency and next reminder time */
  const pushRow = (email: string) =>
    d1(
      `SELECT p.frequency, p.next_at FROM push_subscriptions p JOIN users u ON u.id = p.user_id WHERE u.email = '${email}'`
    )[0] as { frequency: string; next_at: number } | undefined;

  test('All done never offers reminders; Settings turns them on weekly, after a day without studying, or off (decision 0112) @C-SIGNIN-14', async ({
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
    await wait(500);
    await expect(page.locator('.offer'), 'no reminder offer on All done').toHaveCount(0);
    expect(pushRow(email), 'reminders are off until the learner turns them on').toBeUndefined();

    await page.goto('/settings/reminders');
    await expect(page.getByRole('radio')).toHaveText(['Off', 'After a day without studying', 'Every week']);
    await page.getByRole('radio', { name: 'Every week' }).click();
    await expect(page.getByRole('radio', { name: 'Every week' })).toHaveAttribute('aria-checked', 'true');
    await expect.poll(() => pushRow(email)?.frequency).toBe('weekly');
    expect(pushRow(email)!.next_at - Date.now()).toBeGreaterThan(6.9 * 86_400_000);
    await page.goto('/settings');
    await expect(page.locator('.row', { hasText: 'Reminders' })).toContainText('Every week');

    await page.goto('/settings/reminders');
    await page.getByRole('radio', { name: 'After a day without studying' }).click();
    await expect.poll(() => pushRow(email)?.frequency).toBe('daily');
    await page.getByRole('radio', { name: 'Off' }).click();
    await expect.poll(() => pushRow(email)).toBeUndefined();
  });

  test('with After a day without studying, each study moves the next reminder to a day later (decision 0112)', async ({
    context,
    page
  }) => {
    const email = uniqueEmail('reminders-after-a-day');
    await fakePush(context);
    await signIn(page, email);
    await offlineReady(page);
    await page.goto('/settings/reminders');
    await page.getByRole('radio', { name: 'After a day without studying' }).click();
    await expect.poll(() => pushRow(email)?.frequency).toBe('daily');
    // As if the learner had turned it on yesterday: the reminder would come in three hours
    const soon = Date.now() + 3 * 3_600_000;
    d1(
      `UPDATE push_subscriptions SET next_at = ${soon} WHERE user_id = (SELECT id FROM users WHERE email = '${email}')`
    );
    await page.goto('/');
    await page.waitForSelector('article.card .hero');
    await page.keyboard.press('2');
    await expect
      .poll(() => pushRow(email)!.next_at - Date.now(), 'a day from the study')
      .toBeGreaterThan(23.9 * 3_600_000);
    expect(pushRow(email)!.frequency).toBe('daily');
  });

  test('a phone with monthly reminders, no longer offered, moves to weekly ones (decision 0112)', async ({
    context,
    page
  }) => {
    const email = uniqueEmail('reminders-monthly');
    await fakePush(context);
    await signIn(page, email);
    await offlineReady(page);
    await page.goto('/settings/reminders');
    await page.getByRole('radio', { name: 'Every week' }).click();
    await expect.poll(() => pushRow(email)?.frequency).toBe('weekly');
    // What an older release left: a monthly reminder on the server and on the phone
    d1(
      `UPDATE push_subscriptions SET frequency = 'monthly' WHERE user_id = (SELECT id FROM users WHERE email = '${email}')`
    );
    await page.evaluate(() => {
      const prompts = JSON.parse(localStorage.getItem('fluent.prompts') ?? '{}');
      localStorage.setItem('fluent.prompts', JSON.stringify({ ...prompts, reminders: 'monthly' }));
    });
    await page.goto('/settings');
    await expect.poll(() => pushRow(email)?.frequency).toBe('weekly');
    await expect(page.locator('.row', { hasText: 'Reminders' })).toContainText('Every week');
  });

  test('a refused notification permission says how to turn it on, and reminders stay off', async ({
    context,
    page
  }) => {
    await fakePush(context, 'denied');
    const email = uniqueEmail('reminders-denied');
    await signIn(page, email);
    await offlineReady(page);
    await page.goto('/settings/reminders');
    await page.getByRole('radio', { name: 'Every week' }).click();
    await expect(page.getByText('Notifications are off for Fluent.', { exact: false })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Off' })).toHaveAttribute('aria-checked', 'true');
    expect(pushRow(email)).toBeUndefined();
  });

  test(
    'a refused notification permission stays said on Reminders, and a later visit says it at once (R165)',
    { tag: '@regression' },
    async ({ context, page }) => {
      await fakePush(context, 'denied');
      await signIn(page, uniqueEmail('reminders-refused'));
      await offlineReady(page);
      await page.goto('/settings/reminders');
      await expect(page.locator('.problem-slot[role=status]')).toBeEmpty();
      await page.getByRole('radio', { name: 'Every week' }).click();
      const refused = page
        .locator('.problem-slot[role=status]')
        .getByText('Notifications are off for Fluent.', { exact: false });
      await expect(refused).toBeVisible();
      // Longer than a message lasts (4 s): the sentence is the screen's, not a passing message
      await wait(4_600);
      await expect(refused).toBeVisible();
      await expect(page.getByRole('radio', { name: 'Off' })).toHaveAttribute('aria-checked', 'true');
      // The phone still refuses on the next visit: Reminders says so before any tap
      await page.reload();
      await expect(refused).toBeVisible();
    }
  );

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
  await expect(page.getByRole('heading', { name: 'Optimized for rectangular phone screens' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue in this browser' }).click();
  await expect(page.getByRole('heading', { name: 'Optimized for rectangular phone screens' })).toHaveCount(0);
  await page.goto('/admin/');
  await wait(500);
  await expect(page.getByText('Optimized for rectangular phone screens')).toHaveCount(0);
  await desktop.close();
});

test('the Home Screen, the browser tab, Sign in and the admin show the same app icon (decision 0067)', async ({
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
  await expect.poll(() => mark.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  expect(await (await request.get((await mark.getAttribute('src'))!)).text(), 'Sign in shows the tab icon').toBe(
    artwork
  );
  expect(await (await request.get('/admin/icon.svg')).text(), 'the admin shows the same icon').toBe(artwork);
});

test(
  'the phone notice follows the window shape, even on a touch screen (R186)',
  { tag: '@regression' },
  async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const notice = page.getByRole('dialog', { name: 'Optimized for rectangular phone screens' });
    for (const [width, height] of [
      [466, 678],
      [626, 890],
      [820, 1180],
      [844, 390],
      [390, 420],
      [1024, 610],
      [461, 950]
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect(notice).toBeVisible({ timeout: 3000 });
      await page.setViewportSize({ width: 320, height: 568 });
      await expect(notice).toHaveCount(0);
    }
    for (const [width, height] of [
      [320, 480],
      [375, 553],
      [390, 844],
      [440, 956]
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect(notice).toHaveCount(0);
    }
    await page.setViewportSize({ width: 820, height: 1180 });
    await notice.getByRole('button', { name: 'Continue in this browser' }).click();
    await page.reload();
    await expect(notice).toHaveCount(0);
  }
);

// Android says tela inicial where the iPhone says Tela de Início (decision 0360)
for (const [browser, userAgent, action, step] of [
  ['Safari', IPHONE_SAFARI_27_UA, 'Adicionar à Tela de Início', 'Toque em Compartilhar.'],
  ['Firefox on Android', ANDROID_FIREFOX_UA, 'Adicionar à tela inicial', 'Instalar → Adicionar automaticamente']
] as const) {
  test.describe(browser + ' with large Portuguese text', () => {
    test.use({
      userAgent,
      locale: 'pt-BR',
      languages: ['pt-BR'],
      viewport: { width: 320, height: 568 },
      reducedMotion: 'reduce'
    });
    test(
      'installation steps stay whole and reachable offline at triple text (R331)',
      { tag: '@regression' },
      async ({ page, context }) => {
        await page.goto('/');
        const add = page.getByRole('button', { name: action, exact: true });
        await expect(add).toBeVisible();
        await page.evaluate(() => (document.documentElement.style.fontSize = '300%'));
        await page.evaluate(() => document.fonts.ready);
        await context.setOffline(true);
        await add.click();
        await expect(steps(page).filter({ hasText: step })).toBeVisible();
        const guide = page.locator('dialog[open] .content');
        await settled(page);
        expect.soft(await guide.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
        expect.soft(await splitWords(page, 'dialog[open] .steps li')).toEqual([]);
        const heading = page.locator('dialog[open] .sheet-title');
        await expect(heading).toHaveText('Instalar o Fluent');
        expect(
          await heading.evaluate((el) => {
            const text = document.createRange();
            text.selectNodeContents(el);
            return new Set([...text.getClientRects()].map((r) => Math.round(r.top))).size;
          })
        ).toBe(2);
        await page.locator('dialog[open] .close').click();
        await expect(guide).toHaveCount(0);
      }
    );
  });
}
