/**
 * Getting around (decision 0084): five tabs at the bottom, Study, Listen, Library, Progress and Settings, always in
 * sight on their screens and the screens under them. History keeps Study at its foot, so Back leads home.
 */
import type { Locator, Page } from '@playwright/test';
import {
  heroText,
  openTab,
  screenSettled,
  showMeaning,
  signOutInApp,
  tabLink,
  holdSlowWaits,
  useInterface,
  wait
} from '../support/fluent.ts';
import { DUR_SLOW_MS } from '../../apps/learner/src/lib/motion.ts';
import { recordedCards, saveMisses } from '../support/listen.ts';
import { screenLoaded } from '../support/screen-loaded.ts';
import { expect, test } from './fixtures.ts';

const tabs = (page: Page) => page.locator('nav.tabs');

/** Holds the next read of the learner's reviews until the test releases it (R501) */
const holdReviews = (page: Page) =>
  page.evaluateHandle(() => {
    const read = IDBObjectStore.prototype.getAll;
    const state = { held: false, release: () => undefined as void };
    IDBObjectStore.prototype.getAll = function (...args) {
      const request = read.apply(this, args);
      if (this.name !== 'reviews') return request;
      IDBObjectStore.prototype.getAll = read;
      request.addEventListener(
        'success',
        (event) => {
          event.stopImmediatePropagation();
          state.held = true;
          state.release = () => request.onsuccess?.call(request, event);
        },
        { once: true }
      );
      return request;
    };
    return state;
  });

/** The address on screen at each of the next `count` frames */
const framesAt = (page: Page, count: number) =>
  page.evaluate(
    (count) =>
      new Promise<string[]>((done) => {
        const seen: string[] = [];
        const next = () => {
          seen.push(location.pathname);
          if (seen.length === count) done(seen);
          else requestAnimationFrame(next);
        };
        requestAnimationFrame(next);
      }),
    count
  );
const path = (page: Page) => new URL(page.url()).pathname;

/** The same tab stands out without relying on colour, including when its name has not changed. */
async function expectSelectedIcon(page: Page, name: string) {
  const filled = await tabs(page)
    .getByRole('link')
    .evaluateAll((links) =>
      links
        .filter((link) =>
          [...link.querySelectorAll('svg > *')].some((mark) => {
            const style = getComputedStyle(mark);
            return style.fill === style.stroke && style.fill !== 'none' && style.fillOpacity === '1';
          })
        )
        .map((link) => link.textContent!.trim())
    );
  expect(filled).toEqual([name]);
}

test('five tabs at the bottom name the sections, and the one on show is marked @smoke', async ({
  learner: { page }
}) => {
  await expect(tabs(page)).toHaveAccessibleName('Sections');
  await expect(tabs(page).getByRole('link')).toHaveText(['Study', 'Listen', 'Library', 'Progress', 'Settings']);
  await expect(tabLink(page, 'Study')).toHaveAttribute('aria-current', 'page');
  await expectSelectedIcon(page, 'Study');

  for (const [name, heading] of [
    ['Library', 'Library'],
    ['Progress', 'Progress'],
    ['Settings', 'Settings'],
    ['Listen', 'Listen']
  ] as const) {
    await openTab(page, name);
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
    await expect(tabLink(page, name)).toHaveAttribute('aria-current', 'page');
    await expect(tabs(page).locator('[aria-current]')).toHaveCount(1);
    await expectSelectedIcon(page, name);
    await expect(
      page.getByRole('button', { name: 'Back', exact: true }),
      'a tab’s first screen has no Back'
    ).toHaveCount(0);
  }

  // A change of tab takes the place of the one before it, so Back, Android's included, goes home in one step.
  await page.goBack();
  await page.waitForURL((url) => url.pathname === '/');
  await expect(page.locator('article.card')).toBeVisible();
  await expect(tabLink(page, 'Study')).toHaveAttribute('aria-current', 'page');
});

test(
  'opening a tab for the first time never shows an empty screen while its code loads (R483)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    for (const [name, heading] of [
      ['Library', 'Library'],
      ['Settings', 'Settings']
    ] as const) {
      await page.goto('/');
      await screenSettled(page);
      // Every frame from the tap until the screen shows: is the screen on show empty?
      await page.evaluate(() => {
        const w = window as unknown as { blank: number; watching: boolean };
        w.blank = 0;
        w.watching = true;
        const look = () => {
          const layer = document.querySelector('.stack > .layer:not(.under)');
          if (layer && !layer.textContent?.trim()) w.blank++;
          if (w.watching) requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      });
      await tabLink(page, name).click();
      await expect(page.getByRole('heading', { name: heading, exact: true }).first()).toBeVisible();
      const blank = await page.evaluate(() => {
        const w = window as unknown as { blank: number; watching: boolean };
        w.watching = false;
        return w.blank;
      });
      expect(blank, `frames of an empty ${name} screen`).toBe(0);
    }
  }
);

test(
  'Progress and Listen keep the current tab through a short read of local history (R501)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    for (const name of ['Progress', 'Listen'] as const) {
      // The test, not the clock, ends the tab's wait: a busy computer must not decide the result
      const waits = await holdSlowWaits(page, DUR_SLOW_MS);
      const read = await holdReviews(page);
      await tabLink(page, name).click();
      await expect.poll(() => read.evaluate((r) => r.held)).toBe(true);
      await expect.poll(() => waits.evaluate((w) => w.held())).toBeGreaterThan(0);
      // Neither a blank panel nor a preparation message replaces Study while the short read finishes
      expect(await framesAt(page, 3), name).toEqual(['/', '/', '/']);
      await read.evaluate((r) => r.release());
      await expect(page).toHaveURL(name === 'Progress' ? /\/progress$/ : /\/listen$/);
      await expect(page.locator('.layer .surface .state-title').first()).toBeVisible();
      await expect(page.locator('.layer [role="status"]').filter({ hasText: /Loading|Preparing/ })).toHaveCount(0);
      await waits.evaluate((w) => w.run());
      await openTab(page, 'Study');
    }
  }
);

test('on a phone whose history takes longer than a sheet to read, Progress opens with its title and says it is loading', async ({
  learner: { page }
}) => {
  const waits = await holdSlowWaits(page, DUR_SLOW_MS);
  const read = await holdReviews(page);
  await tabLink(page, 'Progress').click();
  await expect.poll(() => read.evaluate((r) => r.held)).toBe(true);
  // The wait runs out first: the tap is answered with the screen, not a blank panel or numbers made up
  await waits.evaluate((w) => w.run());
  await expect(page).toHaveURL(/\/progress$/);
  const layer = page.locator('.layer:not([inert])');
  await expect(layer.getByRole('heading', { name: 'Progress', exact: true })).toBeVisible();
  await expect(layer.getByRole('status')).toHaveText('Loading…');
  await read.evaluate((r) => r.release());
  await expect(layer.locator('.state-title').first()).toBeVisible();
  await expect(layer.getByRole('status').filter({ hasText: 'Loading…' })).toHaveCount(0);
});

test('Study keeps its card while another tab is open', async ({ learner: { page } }) => {
  const term = await heroText(page);
  const count = await page.locator('button.count').getAttribute('aria-label');
  await openTab(page, 'Library');
  await openTab(page, 'Progress');
  await openTab(page, 'Study');
  expect(await heroText(page)).toBe(term);
  await expect(page.locator('button.count')).toHaveAttribute('aria-label', count!);
  await showMeaning(page);
});

test('the tab of the screen on show goes back to its first screen, and Back still leads home', async ({
  learner: { page }
}) => {
  await openTab(page, 'Settings');
  await page.locator('.account').click();
  await page.waitForURL('**/settings/account');
  await screenSettled(page);
  await expect(tabLink(page, 'Settings'), 'the screens under a tab keep it').toHaveAttribute('aria-current', 'true');
  await openTab(page, 'Settings');
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();

  await openTab(page, 'Library');
  await page.locator('.entry').first().click();
  await page.waitForURL(/\/library\/en-/);
  await screenSettled(page);
  // Another tab from a screen inside Library: Library's screens are left, and Back from Progress goes home.
  await openTab(page, 'Progress');
  await page.goBack();
  await page.waitForURL((url) => url.pathname === '/');
  await expect(page.locator('article.card')).toBeVisible();

  // Study's tab from deep inside a tab goes straight home too.
  await openTab(page, 'Library');
  await page.locator('.entry').first().click();
  await page.waitForURL(/\/library\/en-/);
  await screenSettled(page);
  await openTab(page, 'Study');
  await expect(page.locator('article.card')).toBeVisible();
  await page.goForward();
  await page.waitForURL('**/library');
  expect(path(page), 'nothing deeper was left above Study').toBe('/library');
});

test('a tap on the tab on show scrolls its first screen back to the top', async ({ learner: { page } }) => {
  await openTab(page, 'Settings');
  const scroll = page.locator('.layer .scroll').first();
  await scroll.evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
  await expect.poll(() => scroll.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
  await tabLink(page, 'Settings').click();
  await expect.poll(() => scroll.evaluate((el) => el.scrollTop)).toBe(0);
  expect(path(page)).toBe('/settings');
});

test('the tabs stay out of the way of the screen above them', async ({ learner: { page } }) => {
  const bar = (await tabs(page).boundingBox())!;
  const ratings = (await page.locator('article.card .pad').boundingBox())!;
  expect(ratings.y + ratings.height, 'the card ends above the tabs').toBeLessThanOrEqual(bar.y);

  await openTab(page, 'Settings');
  const scroll = page.locator('.layer .scroll').first();
  await scroll.evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
  const last = page.locator('.layer .scroll .row').last();
  await expect(last).toBeInViewport();
  const box = (await last.boundingBox())!;
  expect(box.y + box.height, 'the last row scrolls clear of the tabs').toBeLessThanOrEqual(bar.y);
});

test(
  'no tabs while signed out or on Add expression; the Listen player keeps them, before Play and while a list plays (R116)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await openTab(page, 'Library');
    await page.getByRole('button', { name: 'Add expression' }).click();
    await page.waitForURL('**/library/new');
    await screenSettled(page);
    await expect(tabs(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.waitForURL('**/library');
    await expect(tabs(page)).toBeVisible();

    // The player is Listen's tab itself (0533), so its tabs stay where they are when a list starts. A check made before
    // the app had started used to pass without ever seeing the player (R116).
    await saveMisses(page, (await recordedCards(page)).slice(0, 5));
    await page.goto('/');
    await page.waitForSelector('article.card');
    await openTab(page, 'Listen');
    await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled();
    await expect(tabs(page)).toBeVisible();
    const place = await tabs(page).boundingBox();
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Skip intro' })).toBeVisible();
    expect(await tabs(page).boundingBox()).toEqual(place);
    await expect(tabLink(page, 'Listen')).toHaveAttribute('aria-current', 'page');

    await page.goto('/');
    await page.waitForSelector('article.card');
    await signOutInApp(page);
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
    await expect(tabs(page)).toHaveCount(0);
  }
);

test.describe('a screen that loads when it is opened', () => {
  // The service worker would answer from its copy; the test needs the network to refuse the screen's file
  test.use({ serviceWorkers: 'block' });

  test(
    'a slow first section has a title and a status until its code arrives (R506)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      const file = '**/assets/settings-pages-*.js';
      await page.route(file, async (route) => {
        await held;
        await route.continue();
      });
      try {
        const requested = page.waitForRequest(file);
        await tabLink(page, 'Settings').click();
        await requested;
        await expect(page).toHaveURL(/\/settings$/);
        const layer = page.locator('.layer:not([inert])');
        await expect(layer.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
        await expect(layer.getByRole('status')).toHaveText('Loading…');
      } finally {
        release();
      }
      await expect(page.getByText('Appearance & language', { exact: true })).toBeVisible();
      await expect(page.locator('.layer').getByRole('status').filter({ hasText: 'Loading…' })).toHaveCount(0);
      await expect(page.locator('.layer [aria-busy=true]')).toHaveCount(0);
    }
  );

  test(
    'says so when its file does not come, instead of a blank page and an unhandled error, and Try again opens it (R93)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      const file = '**/assets/listen-screens-*.js';
      await page.route(file, (route) => route.fulfill({ status: 503, body: '' }));
      await page.goto('/listen');
      const failed = page.getByText('This screen couldn’t open. Check your connection and try again.');
      await expect(failed).toBeVisible();
      await page.unroute(file);
      await page.getByRole('button', { name: 'Try again' }).click();
      await expect(failed).toHaveCount(0);
      await expect(page).toHaveURL(/\/listen/);
    }
  );

  test(
    'a test reads a screen once its content has replaced the loading placeholder, in the app and the admin (R515)',
    { tag: '@regression' },
    async ({ learner: { page }, admin: { page: admin } }) => {
      /** Holds one answer while the screen shows its placeholder: screenLoaded returns only after the content */
      async function waitsForContent(on: Page, path: string, open: () => Promise<unknown>, content: Locator) {
        let release!: () => void;
        const held = new Promise<void>((resolve) => (release = resolve));
        await on.route(path, async (route) => {
          await held;
          await route.continue();
        });
        const placeholder = on
          .locator('.layer:not([inert]) [role="status"], .main [role="status"]:has(> .stack)')
          .filter({ hasText: 'Loading…' });
        try {
          await open();
          await expect(placeholder).toHaveCount(1);
          let returned = false;
          const loaded = screenLoaded(on).then(() => (returned = true));
          await wait(500);
          expect(returned, `${path}: screenLoaded returned on the placeholder`).toBe(false);
          release();
          await loaded;
          expect(await placeholder.count(), path).toBe(0);
          expect(await content.count(), path).toBeGreaterThan(0);
        } finally {
          release();
          await on.unroute(path);
        }
      }
      await waitsForContent(
        page,
        '**/assets/settings-pages-*.js',
        () => tabLink(page, 'Settings').click(),
        page.getByText('Appearance & language', { exact: true })
      );
      for (const { section, path, content } of [
        { section: 'overview', path: '**/api/v1/admin/overview', content: '.main .panel .facts' },
        { section: 'users', path: '**/api/v1/admin/users*', content: '.main .panel table' },
        { section: 'catalog', path: '**/content/catalog.*.json', content: '.main .panel input[type=search]' }
      ]) {
        await admin.goto(`/admin/#${section}`);
        await waitsForContent(admin, path, () => admin.reload(), admin.locator(content));
      }
    }
  );
});

for (const [language, code, names] of [
  ['Português', 'pt-BR', ['Estudar', 'Ouvir', 'Biblioteca', 'Progresso', 'Ajustes']],
  ['Español', 'es', ['Estudiar', 'Escuchar', 'Biblioteca', 'Progreso', 'Ajustes']],
  ['Français', 'fr', ['Étudier', 'Écouter', 'Bibliothèque', 'Progrès', 'Réglages']],
  ['English', 'en', ['Study', 'Listen', 'Library', 'Progress', 'Settings']]
] as const) {
  test(`at 320 pt every tab name fits whole, in ${language}`, async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await useInterface(page, language, code);
    await expect(tabs(page).getByRole('link')).toHaveText([...names]);
    const fits = await tabs(page)
      .locator('.name')
      .evaluateAll((els) => els.map((el) => el.scrollWidth <= el.clientWidth + 0.5));
    expect(fits).toEqual(names.map(() => true));
    const widths = await tabs(page)
      .getByRole('link')
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width));
    expect(Math.min(...widths), 'each tab is a whole target').toBeGreaterThanOrEqual(44);
    const height = (await tabs(page).getByRole('link').first().boundingBox())!.height;
    expect(height).toBeGreaterThanOrEqual(44);
  });
}

test(
  'an interrupted slide from Your way leaves only the first card on screen (R328)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/your-way');
    const skip = page.getByRole('button', { name: 'Skip', exact: true });
    await expect(skip).toBeVisible();
    // Interrupt only the departing screen, after the slide has begun. Keep all browser and framework events real.
    await page.locator('.layer').evaluate((layer) => {
      layer.addEventListener(
        'outrostart',
        () =>
          requestAnimationFrame(() => {
            for (const animation of layer.getAnimations()) {
              animation.cancel();
              document.body.dataset.interrupted = 'true';
            }
          }),
        { once: true }
      );
    });
    await skip.click();
    await expect(page.locator('body')).toHaveAttribute('data-interrupted', 'true');
    await screenSettled(page);
    await expect(page.locator('.your-way')).toHaveCount(0);
    await expect(page.locator('article.card')).toBeVisible();
    await openTab(page, 'Settings');
    await openTab(page, 'Study');
    await expect(page.locator('article.card')).toHaveCount(1);
  }
);

test(
  'a screen slides in and out with what the compositor can move alone, so a busy moment never leaves it behind (R511)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await openTab(page, 'Settings');
    // What each moving screen animates, read as the push starts
    const moved = await page.evaluateHandle(() => {
      const seen: string[][] = [];
      const stack = document.querySelector('.stack')!;
      new MutationObserver(() => {
        for (const a of document.getAnimations()) {
          const target = (a.effect as KeyframeEffect | null)?.target;
          if (!(target instanceof HTMLElement) || !target.matches('.stack > .layer')) continue;
          const frames = (a.effect as KeyframeEffect).getKeyframes();
          seen.push(
            [...new Set(frames.flatMap((f) => Object.keys(f)))]
              .filter((k) => !/^(offset|computedOffset|easing|composite)$/.test(k))
              .sort()
          );
        }
      }).observe(stack, { childList: true });
      return seen;
    });
    await page.locator('.row').filter({ hasText: 'Pronunciation' }).first().click();
    await expect(page).toHaveURL(/\/settings\/pronunciation$/);
    const properties = await moved.evaluate((seen) => seen);
    expect(properties.length, 'both screens slide').toBeGreaterThanOrEqual(2);
    // A custom property (the edge shade) in a slide keeps the whole screen off the compositor: in Chrome a busy moment
    // stopped the screen coming in while the one going out moved on, and the page behind showed through
    for (const props of properties)
      expect(props.filter((p) => !['opacity', 'transform', 'zIndex'].includes(p))).toEqual([]);
  }
);
