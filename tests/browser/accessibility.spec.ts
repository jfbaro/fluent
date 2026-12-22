/**
 * Accessibility (requirements: Quality bar): axe-core WCAG 2.2 A and AA on every learner screen in Day and
 * Night and at 320 pt, on the answer face with its tips, on the open sheets and menus, on every state of Listen, and on
 * the admin console.
 */
import { createRequire } from 'node:module';
import type { Locator, Page } from '@playwright/test';
import {
  adminSession,
  cardAtRest,
  codeCount,
  pixelsChangedWhenAutofilled,
  nextCode,
  openTab,
  OWNER,
  planOnly,
  screenSettled,
  settled,
  showGestureDemo,
  showMeaning,
  signIn,
  toCodeSignIn,
  toFirstCard,
  turnOnTranslationAssistance,
  uniqueEmail,
  wait
} from '../support/fluent.ts';
import { mediaTrace, recordedCards, saveMisses, traceMedia } from '../support/listen.ts';
import { expect, test } from './fixtures.ts';

const AXE = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const SCREENS = [
  '/',
  '/library',
  '/library/new',
  '/progress',
  '/settings',
  '/settings/pronunciation',
  '/settings/downloads',
  '/settings/account',
  '/settings/appearance',
  '/settings/interface',
  '/settings/explanations',
  '/settings/new-cards',
  '/settings/swipe-guide',
  '/settings/study',
  '/settings/about',
  '/settings/report-issue',
  '/settings/reminders',
  '/settings/listen',
  '/listen'
];

/** Axe needs to inject its script; the app itself never runs inline script */
test.use({ bypassCSP: true });

async function violations(page: Page): Promise<string[]> {
  // Contrast is measured on the screen at rest, not halfway through a fade
  await settled(page);
  await page.addScriptTag({ path: AXE });
  return page.evaluate(async (tags) => {
    const axe = (
      window as unknown as {
        axe: {
          run: (d: Document, o: unknown) => Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }>;
        };
      }
    ).axe;
    const r = await axe.run(document, { runOnly: { type: 'tag', values: tags } });
    return r.violations.map(
      (v) =>
        `${v.id}: ${v.nodes
          .slice(0, 3)
          .map((n) => n.target.join(' '))
          .join(', ')}`
    );
  }, TAGS);
}

for (const [scheme, width] of [
  ['light', 390],
  ['dark', 390],
  ['light', 320]
] as const) {
  test(`learner screens, ${scheme === 'light' ? 'Day' : 'Night'} at ${width} pt`, async ({ page }) => {
    await page.setViewportSize({ width, height: 760 });
    await page.emulateMedia({ colorScheme: scheme });
    await signIn(page, uniqueEmail(`a11y-${scheme}-${width}`));
    for (const path of SCREENS) {
      await page.goto(path);
      await page.waitForSelector('.screen');
      await wait(400);
      expect(await violations(page), `${path}`).toEqual([]);
    }
    await page.goto('/');
    await showMeaning(page);
    await wait(300);
    expect(await violations(page), 'answer face with its tips').toEqual([]);
    await page.getByRole('button', { name: 'Hide card' }).click();
    await wait(400);
    expect(await violations(page), 'Hide card sheet').toEqual([]);
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await page.getByRole('button', { name: 'More actions' }).click();
    await wait(400);
    expect(await violations(page), 'study menu').toEqual([]);
  });
}

test(
  'a keyboard can read the full usage note at triple text (R447)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await planOnly(page, 'en-d11e4750b6ffe034');
    await page.goto('/');
    await cardAtRest(page);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '300%';
    });
    await settled(page);
    await showMeaning(page);
    const usage = page.getByRole('button', { name: 'Usage', exact: true });
    await usage.focus();
    await page.keyboard.press('Enter');
    const sheet = page.getByRole('dialog', { name: 'Usage' });
    await expect(sheet).toBeVisible();
    const content = sheet.locator('.content');
    expect(await content.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    expect.soft(await violations(page)).toEqual([]);
    await page.keyboard.press('PageDown');
    await expect.poll(() => content.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    await page.keyboard.press('Escape');
    await expect(usage).toBeFocused();
  }
);

test(
  'a keyboard can scroll Offline downloads after the last button disappears (R265)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/settings/downloads');
    const complete = page.locator('p.state');
    const start = page.locator('.screen .btn-primary');
    await expect(start.or(complete)).toBeVisible();
    if (await start.isVisible()) await start.click();
    await expect(complete).toBeVisible({ timeout: 20000 });
    const scroll = page.locator('.screen .scroll');
    await scroll.evaluate((node) => (node.scrollTop = 0));
    expect(await violations(page)).toEqual([]);
    await expect(scroll).toHaveAccessibleName('Offline downloads');
    await page.getByRole('heading', { name: 'Offline downloads' }).focus();
    await page.keyboard.press('Tab');
    await expect(scroll).toBeFocused();
    await page.keyboard.press('PageDown');
    await expect.poll(() => scroll.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
  }
);

test(
  'a keyboard can scroll the paused listening list on a small phone (R382)',
  { tag: '@regression' },
  async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await signIn(page, uniqueEmail('a11y-listen-small'));
    await saveMisses(page, (await recordedCards(page)).slice(0, 5));
    await page.goto('/listen');
    await page.getByRole('button', { name: 'Play my list' }).click();
    await page.getByRole('button', { name: 'Skip intro' }).click();
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.getByRole('button', { name: 'Start from the beginning' }).waitFor();
    const scroll = page.locator('.screen .scroll.setup');
    expect(await scroll.evaluate((node) => node.scrollHeight > node.clientHeight), 'more than the phone shows').toBe(
      true
    );
    expect(await violations(page)).toEqual([]);
    await expect(scroll).toHaveAccessibleName('Your listening list');
    await page.getByRole('button', { name: 'Listening settings' }).focus();
    await page.keyboard.press('Tab');
    await expect(scroll).toBeFocused();
    await page.keyboard.press('PageDown');
    await expect.poll(() => scroll.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
  }
);

test('Translation assistance: Explanations with the switch on, and the back of a card in English and translated, Day and Night (decision 0118)', async ({
  learner: { page }
}) => {
  await turnOnTranslationAssistance(page);
  await page.goto('/');
  await cardAtRest(page);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/settings/explanations');
    await wait(400);
    expect(await violations(page), `Explanations, ${scheme}`).toEqual([]);
    await page.goto('/');
    await showMeaning(page);
    expect(await violations(page), `back in English, ${scheme}`).toEqual([]);
    await page.getByRole('button', { name: 'Translate', exact: true }).click();
    await settled(page);
    expect(await violations(page), `back translated, ${scheme}`).toEqual([]);
  }
});

// A failed Listen test prints what the audio element did: Safari's audio runs only in CI.
test.afterEach(async ({ page }, testInfo) => {
  if (testInfo.title.startsWith('Listen') && testInfo.status !== testInfo.expectedStatus)
    console.log(`Audio trace:\n${await mediaTrace(page)}`);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`Listen, locked, ready, playing, revealed, its sheets and its saved place, ${scheme === 'light' ? 'Day' : 'Night'}`, async ({
    page
  }) => {
    await page.setViewportSize({ width: 390, height: 760 });
    await page.emulateMedia({ colorScheme: scheme });
    await traceMedia(page);
    await signIn(page, uniqueEmail(`a11y-listen-${scheme}`));
    await openTab(page, 'Listen');
    await page.getByText('0 of 5 expressions').waitFor();
    expect(await violations(page), 'Listen locked').toEqual([]);
    await saveMisses(page, (await recordedCards(page)).slice(0, 5));
    await page.goto('/listen');
    await page.getByRole('button', { name: 'Play my list' }).waitFor();
    expect(await violations(page), 'Listen ready').toEqual([]);
    await page.getByRole('button', { name: 'Play my list' }).click();
    await page.getByRole('button', { name: 'Skip intro' }).click();
    await page.getByText(/^Meaning in \d+\u00a0s$/).waitFor();
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    expect(await violations(page), 'Listen waiting').toEqual([]);
    // Paused, Hear meaning now shows the meaning and stays paused.
    await page.getByRole('button', { name: 'Hear meaning now' }).click();
    await page.locator('.example').waitFor();
    expect(await violations(page), 'Listen revealed').toEqual([]);
    await page.getByRole('button', { name: '5 s to think' }).click();
    await wait(400);
    expect(await violations(page), 'Listen options sheet').toEqual([]);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Listening list' }).click();
    await wait(400);
    expect(await violations(page), 'Listening list sheet').toEqual([]);
    await page.getByRole('dialog').getByRole('listitem').last().getByRole('button').click();
    await page.getByText('Expression 12 of 12').waitFor();
    await page.getByRole('button', { name: 'Listening list' }).click();
    await page.getByRole('dialog').locator('.earlier').first().waitFor();
    await wait(400);
    expect(await violations(page), 'Listening list with earlier expressions').toEqual([]);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.getByRole('button', { name: 'Start from the beginning' }).waitFor();
    expect(await violations(page), 'Listen paused, with Resume and Start from the beginning').toEqual([]);
  });
}

test('the first open: welcome, sign-in screens, Your way, the first card and its gesture demonstration @smoke', async ({
  page
}) => {
  await page.goto('/');
  await page.waitForURL('**/welcome');
  expect(await violations(page), 'welcome').toEqual([]);
  // In Safari on an iPhone, Continue in Safari warns first (decision 0101)
  const onward = page.getByRole('button', { name: /^Continue in .+$/ });
  if (await onward.count()) {
    await onward.click();
    const anyway = page.getByRole('dialog').getByRole('button', { name: /^Continue in .+ anyway$/ });
    await anyway.waitFor();
    await wait(400);
    expect(await violations(page), 'the warning before going on in the browser').toEqual([]);
    await anyway.click();
  } else await page.getByRole('button', { name: 'Get started' }).click();
  await page.waitForURL('**/sign-in');
  await page.locator('button.google').waitFor();
  expect(await violations(page), 'sign-in').toEqual([]);
  await toCodeSignIn(page);
  expect(await violations(page), 'email sign-in').toEqual([]);
  const email = uniqueEmail('a11y-code');
  const seen = codeCount(email);
  await page.fill('#email', email);
  await page.click('button[type=submit]');
  await page.waitForURL('**/sign-in/code');
  expect(await violations(page), 'one-time code').toEqual([]);
  await page.locator('.hidden-input').fill(await nextCode(email, seen));
  await page.waitForURL('**/your-way');
  await screenSettled(page);
  expect(await violations(page), 'Your way').toEqual([]);
  await page.getByRole('button', { name: 'Start studying' }).click();
  await cardAtRest(page);
  await screenSettled(page);
  expect(await violations(page), 'first card, front').toEqual([]);
  await showMeaning(page);
  expect(await violations(page), 'first card, back').toEqual([]);
  await showGestureDemo(page);
  await page.getByRole('button', { name: 'Skip the gesture demonstration' }).waitFor();
  expect(await violations(page), 'the gesture demonstration').toEqual([]);
});

async function keepsItsLook(field: Locator, label: string, surface: Locator = field): Promise<void> {
  const changed = await pixelsChangedWhenAutofilled(field, surface);
  expect.soft(changed.chromeOnIphone, `${label}, as Chrome on an iPhone paints it`).toBe(0);
  expect.soft(changed.nativeTint ?? 0, `${label}, with the browser's own tint`).toBe(0);
}

// A browser tints a field it filled, and Chrome on an iPhone adds its own rule for that (decision 0520). The field must
// look exactly as it did: its colour, and the text in the colour of the look, not black on pale blue in Night.
for (const scheme of ['light', 'dark'] as const) {
  const look = scheme === 'light' ? 'Day' : 'Night';

  test(
    `a field the browser filled keeps its look in ${look}: sign-in, Library, Add expression, Report an issue and the admin (R512)`,
    { tag: '@regression' },
    async ({ page, admin }) => {
      await page.emulateMedia({ colorScheme: scheme });
      const email = uniqueEmail(`autofill-${scheme}`);
      await page.goto('/sign-in');
      await toCodeSignIn(page);
      await page.fill('#email', email);
      await keepsItsLook(page.locator('#email'), 'email', page.locator('label.field'));
      const seen = codeCount(email);
      await page.click('button[type=submit]');
      await page.waitForURL('**/sign-in/code');
      const code = page.locator('.hidden-input');
      await code.fill('123');
      await keepsItsLook(code, 'code', page.locator('.boxes'));
      await code.fill(await nextCode(email, seen));
      await toFirstCard(page);

      await page.goto('/library');
      const search = page.getByRole('searchbox');
      await search.fill('time');
      await keepsItsLook(search, 'Library search', page.locator('.search'));
      await page.goto('/library/new');
      const term = page.locator('input.term');
      await term.fill('off the cuff');
      await keepsItsLook(term, 'Add expression');
      await page.goto('/settings/report-issue');
      const report = page.locator('#issue');
      await report.fill('The sentence was cut off.');
      await keepsItsLook(report, 'Report an issue');

      await admin.page.emulateMedia({ colorScheme: scheme });
      await admin.page.goto('/admin/#users');
      await admin.page.reload();
      const invite = admin.page.getByLabel('Email address');
      await invite.fill('someone@example.com');
      await keepsItsLook(invite, 'admin, invite an address');
      const people = admin.page.locator('input[type=search]');
      await people.fill('someone');
      await keepsItsLook(people, 'admin, search people');
    }
  );
}

test('the kind no when sign-up is paused, Day and Night', async ({ page, admin }) => {
  await admin.call('PATCH', '/api/v1/admin/settings', { signUp: 'paused' });
  try {
    await page.goto('/sign-in');
    await page.getByText('New sign‑ups are paused for now.').waitFor();
    expect(await violations(page), 'sign-in with the paused note').toEqual([]);
    await page.locator('button.google').click();
    await page.waitForURL('**/api/v1/auth/google/dev-account**');
    await page.fill('#google-email', uniqueEmail('a11y-paused'));
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('heading', { name: 'New sign‑ups are paused' })).toBeFocused();
    expect(await violations(page), 'refusal, Day').toEqual([]);
    await page.emulateMedia({ colorScheme: 'dark' });
    expect(await violations(page), 'refusal, Night').toEqual([]);
  } finally {
    await admin.call('PATCH', '/api/v1/admin/settings', { signUp: 'open' });
  }
});

test('admin console, signed out and every section (R5)', { tag: '@regression' }, async ({ page, browser }) => {
  await page.goto('/admin/');
  // The admin's sign-in is a Continue with Google button, with no form (decision 0022).
  await page.getByRole('button', { name: 'Continue with Google' }).waitFor();
  expect(await violations(page), 'admin sign-in').toEqual([]);
  const { page: admin, context } = await adminSession(browser, OWNER);
  for (const tab of ['overview', 'invitations', 'usage', 'health', 'users', 'submissions', 'catalog', 'releases']) {
    await admin.goto(`/admin/#${tab}`);
    await admin.reload();
    await admin.waitForSelector('.main .panel');
    await wait(600);
    await admin.addScriptTag({ path: AXE });
    const found = await admin.evaluate(async (tags) => {
      const axe = (
        window as unknown as {
          axe: {
            run: (d: Document, o: unknown) => Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }>;
          };
        }
      ).axe;
      const r = await axe.run(document, { runOnly: { type: 'tag', values: tags } });
      return r.violations.map(
        (v) =>
          `${v.id}: ${v.nodes
            .slice(0, 3)
            .map((n) => n.target.join(' '))
            .join(', ')}`
      );
    }, TAGS);
    expect(found, `admin ${tab}`).toEqual([]);
  }
  await context.close();
});
