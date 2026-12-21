import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const phone = { width: 320, height: 568 };

async function largeText(page: Page, sizePx = 32) {
  await page.evaluate(async (size) => {
    document.documentElement.style.fontSize = `${size}px`;
    await document.fonts.ready;
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
  }, sizePx);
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
  'the focused Sign out retry stays visible at triple text (R461)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    await page.setViewportSize(phone);
    await page.goto('/admin/?retry#overview');
    const signOut = page.getByRole('button', { name: 'Sign out', exact: true });
    await expect(signOut).toBeVisible();
    await largeText(page, 48);
    await page.context().setOffline(true);
    await signOut.click();
    await expect(page.getByRole('alert')).toContainText('You may still be signed in.');
    await expect(signOut).toBeFocused();
    await expect(signOut).toBeInViewport({ ratio: 1 });
    await checkWidth(page, 'body, .panel, .note, button');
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
    // Keep the time and UTC together, even if the date needs a line of its own.
    expect(
      await dialog.locator('.person .note').evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        range.setStart(el.firstChild!, el.textContent!.length - 9);
        return range.getClientRects().length;
      })
    ).toBe(1);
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
    await page.route('**/admin/submissions?*', (r) =>
      r.fulfill({ json: { submissions: [submission], next: null, total: 1 } })
    );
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

test(
  'a pending code and the account actions fit under a long address (R250)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    await page.setViewportSize(phone);
    const email = 'lucas@a-longer-domain.example.com';
    const user = { email, id: 'person', role: 'learner', status: 'active', createdAt: Date.now() };
    await page.route('**/admin/users?*', (r) => r.fulfill({ json: { users: [user], next: null, total: 1 } }));
    await page.route('**/admin/sign-in-codes', (r) =>
      r.fulfill({ json: { codes: [{ email, code: '538041', expiresAt: Date.now() + 600000 }] } })
    );
    await page.goto('/admin/?codes#users');
    await page.locator('table.codes').waitFor();
    await largeText(page);
    await checkWidth(page, 'body, .panel, .table-wrap, .person');
    await expect(page.locator('table.codes tbody')).toContainText('538041');
    await expect(page.locator('table.codes tbody')).toContainText('UTC');
    const button = page.getByRole('button', { name: 'Block ' + email });
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeInViewport({ ratio: 1 });
  }
);

test(
  'release checks and the action for an earlier generation fit at double size (R251)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    await page.setViewportSize(phone);
    const entry = {
      generation: 11,
      releaseId: '87c40d07be62ea75',
      publishedAt: Date.now(),
      publishedBy: 'team@example.com',
      note: 'Restore personal expressions',
      current: false
    };
    await page.route('**/admin/publications', (r) => r.fulfill({ json: { publications: [entry] } }));
    const promotion = {
      available: true,
      staging: entry,
      pass: { commit: 'a'.repeat(40), at: Date.now() },
      checks: [{ label: 'Every check on GitHub is green', ok: false }],
      ready: false,
      run: null
    };
    await page.route('**/admin/promotion', (r) => r.fulfill({ json: promotion }));
    await page.goto('/admin/?checks#releases');
    await page.locator('.publish').waitFor();
    await largeText(page);
    await checkWidth(page, 'body, .panel, .table-wrap, .publish, .checks li');
    await expect(page.locator('.publish button')).toBeDisabled();
    const button = page.getByRole('button', { name: 'Republish generation 11' });
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.releases tbody')).toContainText(entry.releaseId);
    expect(await page.locator('.release code').evaluate((el) => el.getClientRects().length)).toBe(1);
  }
);

test(
  'the last column in Health is readable past a long row heading (R252)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    await page.setViewportSize(phone);
    const row = {
      key: 'Android 15 · Chrome 136',
      phones: 12,
      launches: 43,
      problems: {},
      frames: { total: 100, slow: 2 }
    };
    await page.route('**/admin/health?*', (r) =>
      r.fulfill({ json: { releases: [{ ...row, key: '12' }], platforms: [row], faults: [] } })
    );
    await page.goto('/admin/?table#health');
    const region = page.locator('.table-wrap[aria-label="Browsers and systems"]');
    await region.waitFor();
    await largeText(page);
    await region.focus();
    await expect(region).toBeFocused();
    const last = region.locator('tbody td:last-child');
    await expect(last).toHaveText('98%');
    expect(
      await region.evaluate((el) => {
        el.scrollLeft = el.scrollWidth;
        const first = el.querySelector('tbody th')!.getBoundingClientRect();
        const value = el.querySelector('tbody td:last-child')!.getBoundingClientRect();
        return first.right <= value.left && value.left >= el.getBoundingClientRect().left;
      })
    ).toBe(true);
    await checkWidth(page, 'body, .panel');
  }
);

async function usageReport(page: Page) {
  const report = {
    days: 90,
    from: '2026-09-01',
    totals: { counters: {}, timings: {} },
    daily: [{ day: '2026-09-01', learners: 10, sessions: 20, reviews: 180, activeMs: 3600000 }],
    platforms: {},
    learners: [
      {
        email: 'helena.costa@example.com',
        activeDays: 2,
        sessions: 4,
        activeMs: 3600000,
        reviews: 180,
        lastUploadAt: Date.UTC(2026, 11, 18, 12, 30)
      }
    ],
    cohorts: [],
    gestures: [],
    standalone: [],
    explanations: [],
    releases: [],
    stopped: []
  };
  await page.route('**/admin/usage?*', (r) => r.fulfill({ json: report }));
}

test(
  'all 90 chart columns and the first and last day details fit at double size (R253)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    await page.setViewportSize(phone);
    await usageReport(page);
    await page.goto('/admin/?chart#usage');
    const chart = page.getByRole('slider');
    await chart.waitFor();
    await largeText(page);
    for (const key of ['Home', 'End']) {
      await chart.press(key);
      await expect(chart).toHaveAttribute('aria-valuenow', key === 'Home' ? '0' : '89');
      await expect(page.locator('.tip')).toBeVisible();
      await checkWidth(page, 'body, .panel, .chart, .plot, .axis, .tip');
    }
    const bars = chart.locator('.bar');
    await expect(bars).toHaveCount(90);
    expect(await bars.evaluateAll((els) => els.every((el) => el.getBoundingClientRect().width >= 1))).toBe(true);
    await page.getByRole('button', { name: 'Show as table' }).click();
    await expect(page.locator('.table-wrap[aria-label="Reviews per day"]')).toContainText('180');
  }
);

test(
  'the search instructions stay readable above the typed text on a phone (R254)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    await page.setViewportSize(phone);
    for (const [section, field, hint] of [
      ['catalog', 'Search catalog', 'Search catalog by expression, meaning or ID'],
      ['users', 'Search people', 'Search people by email']
    ] as const) {
      await page.goto('/admin/?fields=' + section + '#' + section);
      const search = page.getByRole('searchbox', { name: field });
      await search.waitFor();
      await largeText(page);
      await search.fill('bravo');
      const label = page.getByText(hint, { exact: true });
      await expect(label).toBeVisible({ timeout: 1500 });
      await label.click();
      await expect(search).toBeFocused();
      await expect(search).toHaveValue('bravo');
      await checkWidth(page, 'body, .panel, label');
    }
  }
);

test('a new site has an empty publication history with no action to take', async ({ admin: { page } }) => {
  await page.setViewportSize(phone);
  await page.route('**/admin/publications', (r) => r.fulfill({ json: { publications: [] } }));
  await page.route('**/admin/promotion', (r) => r.fulfill({ json: { available: false } }));
  await page.goto('/admin/?empty#releases');
  await expect(page.getByText('No releases have been published yet.')).toBeVisible();
  await expect(page.getByRole('main').getByRole('button')).toHaveCount(0);
});

test('Releases says how long the old address has been quiet and how to turn it off, at double size (0500)', async ({
  admin: { page }
}) => {
  await page.setViewportSize(phone);
  const oldAddress = {
    address: 'https://fluent-staging.jfbaro.workers.dev',
    off: false,
    lastUse: '2026-12-01',
    quietDays: 7,
    command: 'npm run setup:cloudflare -- --staging --old-address off'
  };
  await page.route('**/admin/publications', (r) => r.fulfill({ json: { publications: [], oldAddress } }));
  await page.route('**/admin/promotion', (r) => r.fulfill({ json: { available: false } }));
  await page.goto('/admin/?old#releases');
  const panel = page.getByRole('region', { name: 'Old address' });
  await expect(panel).toContainText('fluent-staging.jfbaro.workers.dev');
  await expect(panel).toContainText('7\u00a0days of 7 without a browser');
  await expect(panel).toContainText(/May be turned off\s*Now/);
  await expect(panel.locator('code.command')).toHaveText(oldAddress.command);
  await largeText(page);
  await checkWidth(page, 'body, .panel, .facts');
  // The address ends a line only after a dot, and the command only between its words
  const lines = await panel.locator('code').evaluateAll((codes) =>
    codes.map((code) => {
      const range = document.createRange();
      const tops = new Map<number, string>();
      const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode())
        for (let i = 0; i < (node.textContent ?? '').length; i++) {
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          const top = Math.round(range.getBoundingClientRect().top);
          tops.set(top, (tops.get(top) ?? '') + node.textContent![i]);
        }
      return [...tops.values()].map((line) => line.trim()).filter(Boolean);
    })
  );
  expect(lines[0]!.every((line) => /^[\w.-]+$/.test(line) && (line.endsWith('.') || line.endsWith('dev')))).toBe(true);
  expect(lines[1]!.join(' ').split(/\s+/)).toEqual(oldAddress.command.split(' '));
});

test('Health keeps the whole issue report together at 320 pt', async ({ admin: { page } }) => {
  const email = 'teresa@a-longer-domain.example.com';
  const details = {
    release: '12·96219d6f',
    platform: 'iPhone',
    os: 'iOS 18',
    browser: 'Safari',
    standalone: true,
    interfaceLanguage: 'fr',
    faults: [{ kind: 'script', name: 'TypeError', where: 'index-report.js:1:2345', count: 1 }]
  };
  const attempts = [
    { at: Date.now(), email, details },
    { at: Date.now(), total: 2 }
  ];
  await page.route('**/admin/health?*', (r) => r.fulfill({ json: { attempts, releases: [] } }));
  await page.setViewportSize(phone);
  await page.goto('/admin/?details#health');
  const list = page.locator('.table-wrap[aria-label="Issue report attempts"]');
  await list.waitFor();
  await largeText(page);
  const rows = await list.locator('tbody tr').allInnerTexts();
  for (const text of [email, 'UTC', '12·96219d6f', 'fr', 'Safari', 'index-report.js:1:2345'])
    expect(rows[0]).toContain(text);
  expect(rows[1]).toContain('Anonymous × 2');
  await checkWidth(page, 'body, .panel, .table-wrap, tbody th');
});

test(
  'scrolling Usage to the last upload shows the whole UTC date beside the address (R255)',
  { tag: '@regression' },
  async ({ admin: { page } }) => {
    await page.setViewportSize(phone);
    await usageReport(page);
    await page.goto('/admin/?uploads#usage');
    const table = page.locator('.table-wrap[aria-label="Learners"]');
    await table.waitFor();
    const clear = await table.evaluate(async (el) => {
      await document.fonts.ready;
      el.scrollLeft = el.scrollWidth;
      const who = el.querySelector('tbody td')!.getBoundingClientRect();
      const when = el.querySelector('tbody td:last-child')!.getBoundingClientRect();
      return who.right <= when.left && when.right <= el.getBoundingClientRect().right + 1;
    });
    expect(clear).toBe(true);
  }
);
