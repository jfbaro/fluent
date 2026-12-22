/**
 * Settings › About and the invitation to share (decision 0044): Report an issue, Share Fluent and its copy
 * fallback, and the one-time invitation on the All done card after a strong day. The phone's share sheet and clipboard are stand-ins that record what they got.
 */
import type { BrowserContext, Page } from '@playwright/test';
import { BASE, finishSession, localCount, runFromAfternoon, wait } from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

const ADDRESS = `${BASE}/?lang=en`;
const LINE = 'I think you’d like Fluent.';
const invitation = (page: Page) => page.locator('.offer', { hasText: 'Enjoying Fluent?' });

interface Recorded {
  shared: ShareData[];
  copied: string[];
}
const recorded = (page: Page) => page.evaluate(() => (window as unknown as { recorded: Recorded }).recorded);

/** A phone with a share sheet (`sheet`) or with only a clipboard; both record what they are given */
async function fakePhone(context: BrowserContext, sheet: boolean): Promise<void> {
  await context.addInitScript((sheet) => {
    const recorded: Recorded = { shared: [], copied: [] };
    (window as unknown as { recorded: Recorded }).recorded = recorded;
    const share = sheet ? async (data: ShareData) => void recorded.shared.push(data) : undefined;
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: sheet ? () => true : undefined });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text: string) => void recorded.copied.push(text) }
    });
  }, sheet);
}

/**
 * Two earlier days of study and 25 ratings today of cards seen before, all right, so finishing five new cards makes
 * a strong day: 30 ratings on the third study day, every seen card right.
 */
async function seedStrongDay(page: Page): Promise<void> {
  await runFromAfternoon(page);
  await page.evaluate(async () => {
    const DAY = 86_400_000;
    const open = (name: string) =>
      new Promise<IDBDatabase>((resolve, reject) => {
        const r = indexedDB.open(name);
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
    const dayKey = (ms: number) => {
      const d = new Date(ms);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };
    const shell = await open('fluent-shell');
    const account = await new Promise<{ id: string }>((resolve) => {
      const r = shell.transaction('kv').objectStore('kv').get('account');
      r.onsuccess = () => resolve(r.result);
    });
    shell.close();
    const now = Date.now();
    const seen = (cardId: string, at: number, grade: number) => ({
      cardId,
      grade,
      at,
      day: dayKey(at),
      before: {
        stability: 6,
        difficulty: 5,
        dueAt: new Date(at - 3_600_000),
        lastReviewAt: new Date(at - 6 * DAY),
        state: 2,
        scheduleStatus: 'review',
        cardId,
        reps: 3,
        lapses: 0,
        scheduledDays: 6,
        learningStep: 0
      },
      early: false,
      durationMs: 3000
    });
    const reviews = [
      ...Array.from({ length: 6 }, (_, i) => seen(`seed-${i}`, now - 2 * DAY - i * 60_000, i ? 3 : 1)),
      ...Array.from({ length: 6 }, (_, i) => seen(`seed-${i}`, now - DAY - i * 60_000, 3)),
      ...Array.from({ length: 25 }, (_, i) => seen(`seed-${i}`, now - 3_600_000 - i * 60_000, 3))
    ];
    const db = await open(`fluent-user-${account.id}`);
    await new Promise((resolve, reject) => {
      const tx = db.transaction('reviews', 'readwrite');
      for (const r of reviews) tx.objectStore('reviews').add(r);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
}

test.describe('Settings', () => {
  test('Share Fluent opens the phone’s share sheet with a line from the learner and Fluent’s address', async ({
    context,
    learner: { page }
  }) => {
    await fakePhone(context, true);
    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: 'About' })).toBeVisible();
    await page.getByRole('button', { name: 'Share Fluent' }).click();
    await expect
      .poll(async () => (await recorded(page)).shared)
      .toEqual([{ title: 'Fluent', text: LINE, url: ADDRESS }]);
    expect((await recorded(page)).copied).toEqual([]);
    await expect.poll(() => localCount(page, 'share.settings')).toBe(1);
    await expect.poll(() => localCount(page, 'share.sent')).toBe(1);
  });

  test('an app opened from the old address shares the address its page names, the new one (0123)', async ({
    context,
    learner: { page }
  }) => {
    await fakePhone(context, true);
    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: 'About' })).toBeVisible();
    // What the Worker writes when the site has its own address: the page names it, whichever address it was asked on
    await page.evaluate(() =>
      document.querySelector('meta[property="og:url"]')?.setAttribute('content', 'https://fluent.barolab.dev/')
    );
    await page.getByRole('button', { name: 'Share Fluent' }).click();
    await expect
      .poll(async () => (await recorded(page)).shared)
      .toEqual([{ title: 'Fluent', text: LINE, url: 'https://fluent.barolab.dev/?lang=en' }]);
  });

  test(
    'without a share sheet, Share Fluent copies the address and says so (R200)',
    { tag: '@regression' },
    async ({ context, learner: { page } }) => {
      await fakePhone(context, false);
      await page.goto('/settings');
      await page.getByRole('button', { name: 'Share Fluent' }).click();
      await expect(page.getByRole('status').getByText('Link copied')).toBeVisible();
      await expect(page.locator('[role=status] [role=status], [role=status] [aria-live]')).toHaveCount(0);
      expect((await recorded(page)).copied).toEqual([ADDRESS]);
      await expect.poll(() => localCount(page, 'share.copied')).toBe(1);
    }
  );
});

test(
  'Report an issue stays in Fluent even when a local link mentions GitHub (R467)',
  { tag: '@regression' },
  async ({ context, learner: { page, email }, admin }) => {
    const origin = new URL(BASE).origin;
    const unexpected: string[] = [];
    context.on('request', (request) => {
      const url = new URL(request.url());
      if (url.origin !== origin || url.pathname === '/api/v1/issue-reports') unexpected.push(url.origin + url.pathname);
    });
    // Someone following a link from the repository still opens Settings on Fluent.
    await page.goto('/settings?source=github.com');
    const stats = page.waitForRequest(
      (request) => request.url().endsWith('/api/v1/usage') && !!request.postData()?.includes('report.opened')
    );
    const row = page.getByRole('button', { name: 'Report an issue' });
    await row.click();
    await expect(page).toHaveURL(/\/settings\/report-issue$/);
    const field = page.getByRole('textbox', { name: 'What happened?' });
    await expect(field).toHaveAccessibleDescription(/Only Fluent administrators/);
    const submit = page.getByRole('button', { name: 'Send report' });
    await expect(submit).toBeDisabled();
    await field.fill('  \n ');
    await expect(submit).toBeDisabled();
    // A long paste stays intact while the writer decides which part to shorten.
    const long = 'x'.repeat(1601);
    await field.fill(long);
    await expect(field).toHaveValue(long);
    await expect(page.getByRole('alert')).toContainText('1600');
    await expect(submit).toBeDisabled();
    await field.fill('This draft stays here');
    await expect(submit).toBeEnabled();
    expect((await stats).postData()).not.toContain('This draft stays here');
    const health = async () => (await admin.call('GET', '/api/v1/admin/health')).json();
    await expect
      .poll(async () => (await health()).attempts.find((a: { email: string }) => a.email === email)?.details)
      .toMatchObject({
        release: expect.stringMatching(/^\d+·[0-9a-f]{8}$/),
        browser: expect.any(String),
        platform: expect.stringMatching(/^(ios|android)$/),
        standalone: false
      });
    await expect.poll(() => localCount(page, 'report.opened')).toBe(1);
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: 'Keep editing' }).click();
    await expect(field).toHaveValue('This draft stays here');
    await page.goBack();
    await page.getByRole('button', { name: 'Discard', exact: true }).click();
    await expect(row).toBeFocused();
    expect(context.pages()).toHaveLength(1);
    expect(unexpected).toEqual([]);
    expect(JSON.stringify(await health())).not.toContain('This draft stays here');
  }
);

test('Report an issue keeps an offline draft and one private message after a lost acknowledgement', async ({
  context,
  learner: { page, email },
  admin
}) => {
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Report an issue' }).click();
  const field = page.getByRole('textbox', { name: 'What happened?' });
  const send = page.getByRole('button', { name: 'Send report' });
  const message = 'The example won’t play.\n<img src=x onerror="alert(1)"> ' + 'x'.repeat(125);
  await field.fill(message);
  await context.setOffline(true);
  await expect(page.getByText(/Connect to send your report/)).toBeVisible();
  await expect(send).toBeDisabled();
  await context.setOffline(false);
  await expect(send).toBeEnabled();
  // The installed WebKit app can bypass Playwright routing. Lose the real receipt at the fetch boundary.
  const requests = await page.evaluateHandle(() => {
    const sent: string[] = [];
    const send = window.fetch;
    window.fetch = async (input, options) => {
      if (!String(input).endsWith('/issue-reports')) return send(input, options);
      sent.push(String(options?.body));
      const response = await send(input, options);
      if (response.ok && sent.length === 1) throw new TypeError('Reply lost');
      return response;
    };
    return sent;
  });
  await send.evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect(page.getByRole('alert')).toContainText('confirm delivery');
  await expect(field).toHaveValue(message);
  const first = await requests.jsonValue();
  expect(first).toHaveLength(1);
  const delivered = (await admin.call('GET', '/api/v1/admin/health')).json();
  expect(delivered.reports.reports).toContainEqual({ email, message, at: expect.any(Number) });
  await send.click();
  await expect(page.getByText('Thanks for letting us know.')).toBeVisible();
  expect(await requests.jsonValue()).toEqual([first[0], first[0]]);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Report an issue' })).toBeFocused();
  const health = (await admin.call('GET', '/api/v1/admin/health')).json();
  expect(health.reports.reports.filter((r: { email: string }) => r.email === email)).toEqual([
    { at: expect.any(Number), email, message }
  ]);
  expect(JSON.stringify(health.attempts)).not.toContain('onerror');
  await admin.page.goto('/admin/?reports#health');
  const panel = admin.page.getByRole('region', { name: 'Issue reports', exact: true });
  const row = panel.locator('details').filter({ hasText: email });
  await row.locator('summary').click();
  await expect(row.locator('p')).toHaveText(message);
  await expect(row.locator('img')).toHaveCount(0);
  await admin.page.setViewportSize({ width: 320, height: 568 });
  await expect.poll(() => row.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
});

test.describe('invitation after a strong day', () => {
  test.use({ prompts: true });
  test.beforeEach(async ({ context }) => {
    // Earlier prompts already answered, so only the invitation can appear.
    await context.addInitScript(() => {
      const prompts = JSON.parse(localStorage.getItem('fluent.prompts') ?? '{}');
      if (prompts.installSnoozes === undefined)
        localStorage.setItem('fluent.prompts', JSON.stringify({ ...prompts, installSnoozes: 3 }));
    });
    await fakePhone(context, true);
  });

  test('All done invites the learner once to share Fluent, and the invitation never comes back', async ({
    learner: { page }
  }) => {
    await seedStrongDay(page);
    await finishSession(page);
    await expect(invitation(page)).toBeVisible();
    await expect(invitation(page)).toContainText('Want to send them the link?');
    await invitation(page).getByRole('button', { name: 'Share Fluent' }).click();
    await expect(invitation(page)).toHaveCount(0);
    await expect
      .poll(async () => (await recorded(page)).shared)
      .toEqual([{ title: 'Fluent', text: LINE, url: ADDRESS }]);
    await expect.poll(() => localCount(page, 'share.offered')).toBe(1);
    await expect.poll(() => localCount(page, 'share.invitation')).toBe(1);

    await page.reload();
    await expect(page.getByText('All done for today')).toBeVisible();
    await wait(800);
    await expect(invitation(page)).toHaveCount(0);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('fluent.prompts')!).shareInvited)).toBe(true);
  });

  test(
    'Not now puts the invitation away for good; Settings still shares (R86)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await seedStrongDay(page);
      await finishSession(page);
      await invitation(page).getByRole('button', { name: 'Not now' }).click();
      await expect(invitation(page)).toHaveCount(0);
      expect((await recorded(page)).shared).toEqual([]);
      await expect.poll(() => localCount(page, 'share.notNow')).toBe(1);
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem('fluent.prompts')!).shareInvited)).toBe(true);

      await page.goto('/settings');
      await page.getByRole('button', { name: 'Share Fluent' }).click();
      await expect.poll(async () => (await recorded(page)).shared).toHaveLength(1);
    }
  );

  test('a first ordinary session ends without an invitation', async ({ learner: { page } }) => {
    await finishSession(page);
    await wait(1000);
    await expect(invitation(page)).toHaveCount(0);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('fluent.prompts')!).shareInvited)).toBeUndefined();
  });
});

test(
  'sharing offline uses the browser language even from an English screen (R230)',
  { tag: '@regression' },
  async ({ context, learner: { page } }) => {
    await fakePhone(context, true);
    await page.goto('/settings');
    const share = page.getByRole('button', { name: 'Share Fluent' });
    await expect(share).toBeVisible();
    await page.evaluate(() =>
      Object.defineProperty(navigator, 'languages', { configurable: true, value: ['de-DE', 'pt-PT', 'en'] })
    );
    await context.setOffline(true);
    await share.click();
    await expect
      .poll(async () => (await recorded(page)).shared)
      .toEqual([{ title: 'Fluent', text: 'Acho que você vai gostar do Fluent.', url: `${BASE}/?lang=pt-BR` }]);
  }
);
