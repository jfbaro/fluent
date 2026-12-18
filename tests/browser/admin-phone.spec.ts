import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const phone = { width: 320, height: 568 };

async function largeText(page: Page) {
  await page.evaluate(async () => {
    document.documentElement.style.fontSize = '32px';
    await document.fonts.ready;
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
  });
}

async function checkWidth(page: Page, selector: string) {
  expect(
    await page
      .locator(selector)
      .evaluateAll((nodes) =>
        nodes.filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => [n.className || n.nodeName, n.scrollWidth])
      )
  ).toEqual([]);
}

test(
  'Admin sign-in grows with the system type and keeps the Google button on screen (R246)',
  { tag: '@regression' },
  async ({ page }) => {
    await page.setViewportSize(phone);
    await page.goto('/admin/');
    const google = page.getByRole('button', { name: 'Continue with Google' });
    await expect(google).toBeVisible();
    await largeText(page);
    expect(await google.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(32);
    await checkWidth(page, 'body, .panel, .brand, button');
    await google.scrollIntoViewIfNeeded();
    await expect(google).toBeInViewport({ ratio: 1 });
  }
);

test(
  'the selected tab stays in reach when type grows and the phone gets narrower (R247)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    await page.setViewportSize({ width: 440, height: 956 });
    await page.goto('/admin/?tabs#catalog');
    await page.locator('.cards .entry').first().waitFor();
    await largeText(page);
    await page.setViewportSize(phone);
    await expect(page.locator('nav [aria-current]')).toBeInViewport({ ratio: 1 });
    await page.getByRole('navigation').getByText('Submissions').click();
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    await expect(page.locator('nav [aria-current]')).toBeInViewport({ ratio: 1 });
    await page.goBack();
    await expect(page.locator('nav [aria-current]')).toHaveText('Catalog');
    await expect(page.locator('nav [aria-current]')).toBeInViewport({ ratio: 1 });
  }
);

test(
  'at double type a group invitation keeps addresses, actions and Close inside its sheet (R248)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    await page.setViewportSize(phone);
    const person = { id: '1', email: 'maria.santos@a-longer-domain.example.com', used: Date.now() };
    const item = {
      id: 'group',
      note: 'Leadership team',
      seats: 5,
      taken: 1,
      people: [person],
      cancelled: null,
      expires: Date.now() + 86400000,
      language: 'en',
      code: '123456789012'
    };
    await page.route('**/admin/invitations', (r) => r.fulfill({ json: { items: [item], mode: 'open' } }));
    await page.goto('/admin/?group#invitations');
    const entry = page.getByRole('button', { name: /Leadership team/ });
    await entry.waitFor();
    await largeText(page);
    await entry.press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(person.email);
    await dialog.evaluate((el) => (el.scrollTop = el.scrollHeight));
    await checkWidth(page, 'body, dialog[open], .person');
    await expect(dialog.getByRole('button', { name: 'End now' })).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Escape');
    await expect(entry).toBeFocused();
  }
);

test(
  'at double type both submission decisions fit and cancelling keeps the expression (R249)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    const submission = {
      id: '1',
      status: 'with_editor',
      term: 'read the room',
      explanationLanguage: 'en',
      createdAt: Date.now()
    };
    await page.route('**/admin/submissions?*', (r) => r.fulfill({ json: { submissions: [submission] } }));
    await page.setViewportSize(phone);
    await page.goto('/admin/?review#submissions');
    await page.locator('.decide').waitFor();
    await largeText(page);
    await checkWidth(page, 'body, .panel, .decide, .decide button');
    for (const name of ['Accept', 'Reject']) {
      page.once('dialog', (d) => d.dismiss());
      await page.getByRole('button', { name, exact: true }).click();
      await expect(page.getByText(submission.term)).toBeVisible();
    }
  }
);
