/**
 * Listen (decisions 0050, 0051, 0071 and 0099): locked until five expressions were not remembered, then a hands-free
 * pass of every expression missed lately, hardest first or shuffled, then their chosen topics, played in blocks that are
 * made while the one before plays. It keeps its place across visits, and once a pass ends the next one starts by
 * itself. The tests publish short tones as recordings for twelve cards (tools/audio/fixture-recordings.mjs), with
 * narration in English, Portuguese and Spanish and none in French, so the catalog part holds the seven of them not
 * missed.
 */
import type { Page } from '@playwright/test';
import {
  fadesAtEnd,
  footShowsEdge,
  holdSlowWaits,
  idbAll,
  localCount,
  localUsageDays,
  offlineReady,
  openTab,
  screenSettled,
  settled,
  settingsSaved,
  useInterface,
  wait
} from '../support/fluent.ts';
import { DUR_SLOW_MS } from '../../apps/learner/src/lib/motion.ts';
import {
  cardTerms,
  inListenOrder,
  failingRecordings,
  mediaTrace,
  notePlayed,
  pauseOnPlayer,
  playbackRate,
  recordedCards,
  saveMisses,
  traceMedia,
  playingSelection,
  watchWavEnd
} from '../support/listen.ts';
import { expect, test as base } from './fixtures.ts';

const test = base.extend<{ checkEnd: () => Promise<void> }>({
  // Any journey that plays a recording can meet WebKit's read past its end, so every one checks for it (0258, R491)
  checkEnd: [
    async ({ page, browserName, consoleErrors }, use) => {
      const check = watchWavEnd(page, browserName, await notePlayed(page));
      await use(() => check(consoleErrors));
      await check(consoleErrors);
    },
    { auto: true }
  ]
});

test.beforeEach(async ({ learner: { page } }) => traceMedia(page));

// A failed test prints what the audio element did: Safari's audio runs only in CI.
test.afterEach(async ({ learner: { page } }, testInfo) => {
  if (testInfo.status !== testInfo.expectedStatus) console.log(`Audio trace:\n${await mediaTrace(page)}`);
});

test(
  'the audio trace reads the end of the same range it counted when a recording empties (R293)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.reload();
    await page.waitForSelector('article.card');
    await page.evaluate(() => {
      const audio = new Audio();
      let reads = 0;
      // The first snapshot holds a second of sound. The next one is empty.
      Object.defineProperty(audio, 'buffered', {
        get() {
          const length = reads++ === 0 ? 1 : 0;
          return {
            length,
            end(index: number) {
              if (index !== 0 || !length) throw new DOMException('Range disappeared', 'IndexSizeError');
              return 1;
            }
          };
        }
      });
      audio.pause();
      audio.pause();
    });
    expect(await mediaTrace(page)).toMatch(/buffered=1\.00[\s\S]*buffered=-/);
  }
);

async function holdListenIndex(page: Page) {
  // Hold the first recording index even if the service worker can supply it locally.
  await page.addInitScript(() => {
    const original = window.fetch;
    window.fetch = async (input, ...args) => {
      if (String(input).includes('content/listen-')) {
        document.body.dataset.waitingForIndex = 'yes';
        await new Promise<void>((done) => window.addEventListener('release-index', () => done(), { once: true }));
      }
      return original(input, ...args);
    };
  });
}

/** Saves misses on the first `n` recorded cards and opens Listen's tab */
async function openListen(page: Page, n = 5): Promise<string[]> {
  const ids = (await recordedCards(page)).slice(0, n);
  await saveMisses(page, ids);
  await page.reload();
  await page.waitForSelector('article.card');
  await openTab(page, 'Listen');
  await expect(page).toHaveURL(/\/listen$/);
  return ids;
}

// The player shows the current position, even after a jump or a restart.
function positionOf(page: Page, number: number) {
  return page.locator('.position', { hasText: `Expression ${number} of 12` });
}

/** Listen's first screen names the expression the pass stopped on and its place (decision 0187) */
async function pausedOn(page: Page, place: string, term?: string): Promise<void> {
  await expect(page.locator('.paused')).toHaveText('Paused on');
  const title = page.locator('.resume [lang=en]');
  await expect(title).toHaveText(term ?? /\S+/);
  // The number and its total are held together by a no-break space
  await expect(
    page.locator('.screen p.fact', { hasText: new RegExp(`^${place.replaceAll(' ', '\\s')}$`) })
  ).toBeVisible();
}

/** Shortest wait, so a test hears a whole expression in a few seconds */
async function shortWait(page: Page): Promise<void> {
  await page.getByRole('radio', { name: '2 s', exact: true }).click();
  await settingsSaved(page, { listenThink: 2 });
}

test.describe('unlocking', () => {
  test('Listen shows how far it is from unlocking until five expressions were not remembered, then the list @C-LISTEN-01', async ({
    learner: { page }
  }) => {
    const ids = await recordedCards(page);
    await openTab(page, 'Listen');
    await expect(
      page.getByText('You can listen once you’ve marked 5 different catalog cards “Missed it” in recent reviews.')
    ).toBeVisible();
    await expect(page.getByText('0 of 5 expressions')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Play my list' })).toHaveCount(0);

    await saveMisses(page, ids.slice(0, 4));
    await page.reload();
    await expect(page.getByText('4 of 5 expressions')).toBeVisible();

    await saveMisses(page, ids.slice(4, 5));
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Your listening list' })).toBeVisible();
    // The five missed expressions, then the seven other recorded cards of the catalog (decision 0099)
    await expect(page.getByText(/^12 expressions\s· /)).toBeVisible();
    await expect(page.getByText('Practice expressions from your topics.')).toBeVisible();
    await expect(page.getByText('5 missed expressions play first.')).toBeVisible();
    await expect(page.getByText(/of 5 expressions/)).toHaveCount(0);
  });

  test('a direct visit before then explains how Listen unlocks', async ({ learner: { page } }) => {
    await page.goto('/listen');
    await expect(
      page.getByText('You can listen once you’ve marked 5 different catalog cards “Missed it” in recent reviews.')
    ).toBeVisible();
    await expect(page.getByText('0 of 5 expressions')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Play my list' })).toHaveCount(0);
    // Counted (decision 0064): Listen was opened while still locked.
    await expect.poll(() => localCount(page, 'listen.locked')).toBe(1);
    expect(await localCount(page, 'listen.opened')).toBe(1);
  });
});

test.describe('playing', () => {
  test(
    'jumping ahead shows a place in the list without claiming the skipped expressions were played (R415)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await openListen(page);
      await page.getByRole('button', { name: 'Play my list' }).click();
      await page.getByRole('button', { name: 'Skip intro' }).click();
      await pauseOnPlayer(page);
      const list = page.getByRole('button', { name: 'Listening list' });
      await list.click();
      const sheet = page.getByRole('dialog');
      await sheet.getByRole('listitem').nth(8).getByRole('button').click();
      await expect(page.locator('.position')).toHaveText('Expression 9 of 12');
      await list.click();
      await expect(sheet.getByRole('button', { name: /Played/ })).toHaveCount(0);
      await expect(sheet.getByRole('listitem').nth(4).locator('svg')).toHaveCount(0);
      await expect(sheet.locator('[aria-current="true"]')).toContainText('9');
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: /^(Back|Pause and go back)$/ }).click();
      await pausedOn(page, 'Expression 9 of 12');
    }
  );

  test(
    'first Play keeps the choices and one busy button until the player opens (R502)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await openListen(page);
      const choices = page.getByRole('radiogroup', { name: 'Time to think' });
      await expect(choices).toBeVisible();
      // Let the phone unlock audio normally. Hold the acknowledgement of the actual recording.
      const start = await page.evaluateHandle(() => {
        const play = HTMLMediaElement.prototype.play;
        let release!: () => void;
        const held = new Promise<void>((resolve) => (release = resolve));
        const state = { starts: 0, release };
        HTMLMediaElement.prototype.play = async function () {
          await play.call(this);
          if (this.duration > 1) {
            state.starts++;
            await held;
          }
        };
        return state;
      });
      const button = page.locator('.layer .foot button.btn-primary');
      await page.getByRole('button', { name: 'Play my list' }).click();
      try {
        await expect.poll(() => start.evaluate((state) => state.starts)).toBe(1);
        await expect(page).toHaveURL(/\/listen$/);
        await expect(choices).toBeVisible();
        await expect(button).toBeDisabled();
        await expect(button).toHaveAttribute('aria-busy', 'true');
      } finally {
        await start.evaluate((state) => state.release());
      }
      await expect(page).toHaveURL(/\/listen\/player$/);
      await page.getByRole('button', { name: /^(Back|Pause and go back)$/ }).click();
      await expect(page).toHaveURL(/\/listen$/);
      await expect(page.getByRole('button', { name: 'Resume', exact: true })).toBeVisible();
      await expect(choices).toHaveCount(0);
    }
  );

  test('a new listener has a five-second pause and can keep a two-second pause after reopening', async ({
    learner: { page }
  }) => {
    await openListen(page);
    const choices = page.getByRole('radiogroup', { name: 'Time to think' });
    await expect(choices.getByRole('radio')).toHaveCount(3);
    for (const [index, name] of ['2 s', '5 s', '10 s'].entries())
      await expect(choices.getByRole('radio').nth(index)).toHaveAccessibleName(name);
    await expect(choices.getByRole('radio', { checked: true })).toHaveAccessibleName('5 s');
    await choices.getByRole('radio', { name: '2 s', exact: true }).click();
    await settingsSaved(page, { listenThink: 2 });
    await page.reload();
    await expect(choices.getByRole('radio', { checked: true })).toHaveAccessibleName('2 s');
    await page.getByRole('button', { name: 'Play my list' }).click();
    await page.getByRole('button', { name: 'Skip intro' }).click();
    await expect(page.getByText(/^Meaning in [12]\u00a0s$/)).toBeVisible();
    await expect(page.locator('.meaning')).toBeVisible();
  });

  test('plays the list hands-free: expression, a wait, the meaning, then the next @smoke @C-LISTEN-02', async ({
    learner: { page }
  }) => {
    await openListen(page);
    await shortWait(page);
    await page.getByRole('button', { name: 'Play my list' }).click();
    await expect(page).toHaveURL(/\/listen\/player$/);
    await expect(page.getByText('Introduction')).toBeVisible();
    await page.getByRole('button', { name: 'Skip intro' }).click();

    await expect(positionOf(page, 1)).toBeVisible();
    const first = (await page.locator('.hero').textContent())!.trim();
    // The answer is not on the page while the learner recalls it, not even for screen readers.
    await expect(page.getByText(/^Meaning in [1-5]\u00a0s$/)).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('.meaning')).toHaveCount(0);
    await page.getByRole('button', { name: 'Hear meaning now' }).click();
    await expect(page.locator('.meaning')).toBeVisible();
    await expect(page.locator('.example')).toBeVisible();

    // The next expression starts by itself once this one has played.
    await expect(positionOf(page, 2)).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.hero')).not.toHaveText(first);
  });

  test('the top bar shows the time of the listening, with no count on the card, and holds still as it runs (0521) @C-LISTEN-11', async ({
    learner: { page }
  }) => {
    await openListen(page);
    await page.getByRole('button', { name: 'Play my list' }).click();
    await page.getByRole('button', { name: 'Skip intro' }).click();
    await expect(positionOf(page, 1)).toBeAttached();

    // The count is for a screen reader only: its box is a point, so the card shows no "Expression n of N"
    const position = await page.locator('.position').boundingBox();
    expect(position!.height).toBeLessThanOrEqual(1);

    // A short pass is one stretch: the time of the pass itself, in whole minutes
    const bar = page.getByRole('progressbar', { name: 'Listening time' });
    await expect(bar).toHaveAttribute('aria-valuetext', /^0\u00a0min, up to about [1-9]\d*\u00a0min$/);
    await expect(bar).toHaveAttribute('aria-valuenow', '0');
    const marks = page.locator('header.bar .marks span');
    await expect(marks).toHaveText([/^0\u00a0min$/, /^[1-9]\d*\u00a0min$/]);
    const header = await page.locator('header.bar').boundingBox();
    const time = await page.locator('header.bar .time').boundingBox();

    // The bar moves on when an expression begins, and nothing around it changes size
    await page.getByRole('button', { name: 'Next expression' }).click();
    await expect(positionOf(page, 2)).toBeAttached();
    await expect.poll(async () => Number(await bar.getAttribute('aria-valuenow'))).toBeGreaterThan(0);
    expect(await page.locator('header.bar').boundingBox()).toEqual(header);
    expect(await page.locator('header.bar .time').boundingBox()).toEqual(time);
  });

  test('how long Play my list took to the first sound is counted, with no card or text (0128)', async ({
    learner: { page }
  }) => {
    await openListen(page);
    await page.getByRole('button', { name: 'Play my list' }).click();
    await expect(page.getByText('Introduction')).toBeVisible();
    await expect
      .poll(async () =>
        (await localUsageDays(page)).reduce(
          (n, d) => n + (d.data.timings.listenStartMs ?? []).reduce((a, b) => a + b, 0),
          0
        )
      )
      .toBe(1);
  });

  test(
    'the lock screen names the expression playing, over the app icon filling its square (R106)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      expect(await page.evaluate(() => 'mediaSession' in navigator), 'the browser has lock screen controls').toBe(true);
      const nowPlaying = () =>
        page.evaluate(() => {
          const m = navigator.mediaSession.metadata;
          return m && { title: m.title, artist: m.artist, album: m.album, artwork: m.artwork.map((a) => a.src) };
        });
      await openListen(page);
      await page.getByRole('button', { name: 'Play my list' }).click();
      await expect(page.getByText('Introduction')).toBeVisible();
      await expect.poll(async () => (await nowPlaying())?.title).toBe('Listen');
      await page.getByRole('button', { name: 'Skip intro' }).click();
      await expect(positionOf(page, 1)).toBeVisible();
      const first = (await page.locator('.hero').textContent())!.trim();
      await expect.poll(async () => (await nowPlaying())?.title).toBe(first);
      expect(await nowPlaying()).toMatchObject({ artist: 'Fluent', album: 'Listen' });

      // The picture is a full square with no see-through or white corners, which the phone rounds itself.
      const picture = await page.evaluate(async () => {
        const [art] = navigator.mediaSession.metadata!.artwork;
        const image = await createImageBitmap(await (await fetch(art!.src)).blob());
        const canvas = new OffscreenCanvas(image.width, image.height);
        const g = canvas.getContext('2d')!;
        g.drawImage(image, 0, 0);
        const corners = [
          [0, 0],
          [image.width - 1, 0],
          [0, image.height - 1],
          [image.width - 1, image.height - 1]
        ].map(([x, y]) => [...g.getImageData(x!, y!, 1, 1).data]);
        return { width: image.width, height: image.height, corners };
      });
      expect(picture.width).toBe(picture.height);
      expect(picture.width).toBeGreaterThanOrEqual(1024);
      for (const [r, g, b, a] of picture.corners) {
        expect(a).toBe(255);
        expect(Math.min(r!, g!, b!)).toBeLessThan(200);
      }

      // Next names the next expression there too
      await page.getByRole('button', { name: 'Next expression' }).click();
      await expect(positionOf(page, 2)).toBeVisible();
      const second = (await page.locator('.hero').textContent())!.trim();
      await expect.poll(async () => (await nowPlaying())?.title).toBe(second);
    }
  );

  test(
    'Previous, Next, the list sheet and Pause move between expressions (R223)',
    { tag: ['@regression', '@C-LISTEN-06'] },
    async ({ learner: { page }, checkEnd }) => {
      await openListen(page);
      await page.getByRole('button', { name: 'Play my list' }).click();
      await page.getByRole('button', { name: 'Skip intro' }).click();
      await expect(positionOf(page, 1)).toBeVisible();
      await page.waitForFunction(playingSelection);
      await checkEnd();

      await pauseOnPlayer(page);
      await expect(page).toHaveURL(/\/listen\/player$/);
      await page.getByRole('button', { name: 'Next expression' }).click();
      await expect(positionOf(page, 2)).toBeVisible();
      // Paused stays paused.
      await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Previous expression' }).click();
      await expect(positionOf(page, 1)).toBeVisible();

      // Previous keeps the selection paused. Prove that this exact recording plays (0258).
      await page.getByRole('button', { name: 'Play', exact: true }).click();
      await page.waitForFunction(playingSelection);
      await expect(positionOf(page, 1)).toBeVisible();
      await checkEnd();
      await pauseOnPlayer(page);

      await page.getByRole('button', { name: 'Listening list' }).click();
      const sheet = page.getByRole('dialog');
      await expect(sheet.getByRole('listitem')).toHaveCount(12);
      await expect(sheet.locator('[aria-current="true"]')).toContainText('1');
      await sheet.getByRole('listitem').nth(11).getByRole('button').click();
      await expect(positionOf(page, 12)).toBeVisible();

      // The expressions before the one playing are shown in secondary text.
      await page.getByRole('button', { name: 'Listening list' }).click();
      await expect(sheet.locator('.earlier')).toHaveCount(11);
      await page.keyboard.press('Escape');

      // Next on the last expression starts the next pass at once: the list never ends (decision 0071).
      await page.getByRole('button', { name: 'Next expression' }).click();
      await expect(page.getByText(/^(Introduction|Expression 1 of\s12)$/)).toBeVisible();
      await page.getByRole('button', { name: 'Listening list' }).click();
      await expect(sheet.locator('.earlier')).toHaveCount(0);
      // Counted (decision 0064): one pass started by the learner and one played to its end.
      await expect.poll(() => localCount(page, 'listen.finished')).toBe(1);
      expect(await localCount(page, 'listen.started')).toBe(1);
    }
  );

  test('a pass played to its end starts the next one by itself, with the missed expressions heard by then @C-LISTEN-03', async ({
    learner: { page },
    checkEnd
  }) => {
    await openListen(page);
    await shortWait(page);
    await page.getByRole('button', { name: 'Play my list' }).click();
    await page.getByRole('button', { name: 'Skip intro' }).click();
    await expect(positionOf(page, 1)).toBeVisible();
    await page.getByRole('button', { name: 'Listening list' }).click();
    await page.getByRole('dialog').getByRole('listitem').nth(11).getByRole('button').click();
    await expect(positionOf(page, 12)).toBeVisible();
    // The last expression, how many were heard and the finish sound play, then the next pass begins.
    await expect(positionOf(page, 1)).toBeVisible({ timeout: 40_000 });
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
    expect(await localCount(page, 'listen.finished')).toBe(1);
    await checkEnd();
    // The missed expressions were heard in the last pass: they now wait in the catalog like the rest, not first.
    await page.getByRole('button', { name: /^(Back|Pause and go back)$/ }).click();
    await expect(page.getByText('No missed expressions to review. Continue with your topics.')).toBeVisible();
    await expect(page.getByText(/^12 expressions\s· /)).toBeVisible();
  });

  test(
    'plays all twelve recent misses with the hardest compound first (R426)',
    { tag: ['@regression', '@C-LISTEN-03'] },
    async ({ learner: { page } }) => {
      const ids = await recordedCards(page);
      expect(ids.length).toBe(12);
      const terms = await cardTerms(page, ids);
      const hardest = terms.indexOf('cutting‑edge');
      expect(hardest).toBeGreaterThanOrEqual(0);
      await saveMisses(page, ids);
      // Miss the compound twice, wherever it sits in the catalog. The other misses follow in Listen's order (0410).
      const others = await cardTerms(
        page,
        await inListenOrder(
          page,
          ids.filter((_, index) => index !== hardest)
        )
      );
      await saveMisses(page, [ids[hardest]!], 2);
      await page.reload();
      await page.waitForSelector('article.card');
      await openTab(page, 'Listen');
      await expect(page.getByText(/^12 expressions\s· /)).toBeVisible();
      await expect(page.getByText('12 missed expressions play first.')).toBeVisible();
      await page.getByRole('button', { name: 'Play my list' }).click();
      await page.getByRole('button', { name: 'Skip intro' }).click();
      await expect(positionOf(page, 1)).toBeVisible();
      await expect(page.locator('.hero')).toHaveText(terms[hardest]!);
      await page.getByRole('button', { name: 'Listening list' }).click();
      const rows = page.getByRole('dialog').getByRole('listitem');
      await expect(rows).toHaveCount(12);
      await expect(rows.nth(1)).toContainText(others[0]!);
      await expect(rows.nth(2)).toContainText(others[1]!);
    }
  );

  test(
    'the two Listen menus show only three values and one checkmark (R227)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await openListen(page);
      await page.getByRole('button', { name: 'Play my list' }).click();
      await page.getByRole('button', { name: 'Skip intro' }).click();
      await expect(page.locator('.hero')).toBeVisible();
      await pauseOnPlayer(page);
      for (const [name, choices, current] of [
        ['5 s to think', ['2 s', '5 s', '10 s'], '5 s'],
        ['Speed 1×', ['0.5×', '0.75×', '1×'], '1×']
      ] as const) {
        const control = page.getByRole('button', { name, exact: true });
        await control.tap();
        const menu = page.getByRole('menu');
        await expect(menu).toBeVisible();
        await expect(menu.locator('button')).toHaveText([...choices], { timeout: 1500 });
        const selected = menu.getByRole('menuitemradio', { checked: true });
        await expect(selected).toHaveText(current);
        await expect(selected.locator('svg')).toHaveCount(1);
        await expect(menu.locator('svg')).toHaveCount(1);
        await expect(selected).toBeFocused();
        await expect(selected).toHaveCSS('outline-style', 'none');
        await page.keyboard.press('Home');
        await expect(menu.getByRole('menuitemradio').first()).toBeFocused();
        await expect(menu.getByRole('menuitemradio').first()).toHaveCSS('outline-style', 'solid');
        await page.keyboard.press('Escape');
        await expect(control).toBeFocused();
      }
    }
  );

  test('the value menu stays next to its control, checks the current value and returns focus', async ({
    learner: { page }
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 320, height: 568 });
    await openListen(page);
    await page.getByRole('button', { name: 'Play my list' }).click();
    await page.getByRole('button', { name: 'Skip intro' }).click();
    await expect(page.locator('.hero')).toBeVisible();
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    const trigger = page.getByRole('button', { name: 'Speed 1×' });
    await trigger.press('Enter');
    const menu = page.getByRole('menu', { name: 'Playback speed' });
    await expect(menu).toBeVisible({ timeout: 2000 });
    await expect(page.locator('.chip').last()).toHaveAttribute('aria-expanded', 'true');
    const values = menu.getByRole('menuitemradio');
    await expect(values).toHaveCount(3);
    await expect(values.last()).toBeFocused();
    await expect(values.last()).toHaveAttribute('aria-checked', 'true');
    const box = (await menu.boundingBox())!;
    const anchor = (await page.locator('.chip').last().boundingBox())!;
    expect(Math.abs(box.y + box.height - anchor.y)).toBeLessThan(12);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    expect(box.width).toBeLessThan(240);
    for (const value of await values.all()) expect((await value.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.keyboard.press('ArrowUp');
    await expect(values.nth(1)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(menu).toHaveCount(0);
    const changed = page.getByRole('button', { name: 'Speed 0.75×' });
    await expect(changed).toBeFocused();
    await changed.click();
    await expect(values.nth(1)).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');
    await expect(changed).toBeFocused();
    await changed.click();
    await page.touchscreen.tap(18, 96);
    await expect(menu).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  });

  test('a change to the wait applies from the next expression @C-LISTEN-07', async ({ learner: { page } }) => {
    await openListen(page);
    await page.getByRole('button', { name: 'Play my list' }).click();
    await page.getByRole('button', { name: 'Skip intro' }).click();
    await expect(positionOf(page, 1)).toBeVisible();
    await page.getByRole('button', { name: '5 s to think' }).click();
    const sheet = page.getByRole('menu');
    await sheet.getByRole('menuitemradio', { name: '10 s' }).click();
    await expect(page.getByText('From the next expression')).toBeVisible();
    await page.getByRole('button', { name: '10 s to think' }).click();
    await sheet.getByRole('menuitemradio', { name: '5 s' }).click();
    await expect(page.getByText('From the next expression')).toHaveCount(0);
  });

  test(
    'each player menu shows only its own choice and can be dismissed on a short screen (R169)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      // A phone with a short screen: a sheet with every choice left no strip of backdrop to tap, and no way out
      await page.setViewportSize({ width: 375, height: 600 });
      await openListen(page);
      await page.getByRole('button', { name: 'Play my list' }).click();
      await page.getByRole('button', { name: 'Skip intro' }).click();
      await expect(positionOf(page, 1)).toBeVisible();

      await page.getByRole('button', { name: 'Speed 1×' }).click();
      const sheet = page.getByRole('menu', { name: 'Playback speed' });
      await expect(sheet.getByRole('menuitemradio', { name: '0.5×', exact: true })).toBeVisible();
      for (const other of ['Time to think', 'Guidance', 'Missed expressions', 'Replay instructions']) {
        await expect(sheet.getByText(other)).toHaveCount(0);
      }
      await expect(sheet.getByRole('menuitem')).toHaveCount(0);
      await page.touchscreen.tap(12, 96);
      await expect(page.getByRole('menu')).toHaveCount(0);
      await expect(page).toHaveURL(/\/listen\/player$/);

      await page.getByRole('button', { name: '5 s to think' }).click();
      const wait = page.getByRole('menu', { name: 'Time to think' });
      await expect(wait.getByRole('menuitemradio', { name: '10 s', exact: true })).toBeVisible();
      await expect(wait.getByText('Playback speed')).toHaveCount(0);
      await expect(wait.getByRole('menuitem')).toHaveCount(0);
      await wait.getByRole('menuitemradio', { checked: true }).tap();
      await expect(page.getByRole('button', { name: '5 s to think' })).toBeFocused();
      await expect(page.getByRole('menu')).toHaveCount(0);
      await expect(positionOf(page, 1)).toBeVisible();
    }
  );

  test(
    'a new speed applies at once, in the middle of an expression, from the same moment (R104)',
    { tag: ['@regression', '@C-LISTEN-07'] },
    async ({ learner: { page } }) => {
      await openListen(page);
      await page.getByRole('button', { name: 'Play my list' }).click();
      await page.getByRole('button', { name: 'Skip intro' }).click();
      await expect(positionOf(page, 1)).toBeVisible();
      // In the ten-second wait of the first expression, well before the next one
      await expect(page.getByText(/^Meaning in ([5-9]|10)\u00a0s$/)).toBeVisible({ timeout: 10_000 });
      expect(await playbackRate(page)).toBe(1);
      await page.getByRole('button', { name: 'Speed 1×' }).click();
      const sheet = page.getByRole('menu');
      await sheet.getByRole('menuitemradio', { name: '0.5×', exact: true }).click();
      await expect.poll(() => playbackRate(page), { timeout: 2_000 }).toBe(0.5);
      await expect(page.getByText('From the next expression')).toHaveCount(0);
      await expect(sheet).toHaveCount(0);
      // Still the same expression, still in its wait, still playing
      await expect(positionOf(page, 1)).toBeVisible();
      await expect(page.getByText(/^Meaning in \d+\u00a0s$/)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
      // Paused, a new speed applies too, and it stays paused.
      await page.getByRole('button', { name: 'Pause', exact: true }).click();
      await page.getByRole('button', { name: 'Speed 0.5×' }).click();
      await sheet.getByRole('menuitemradio', { name: '1×', exact: true }).click();
      await expect.poll(() => playbackRate(page), { timeout: 2_000 }).toBe(1);
      await expect(sheet).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
      await expect(positionOf(page, 1)).toBeVisible();
    }
  );

  test('Shuffle plays the missed expressions in another order from the next expression @C-LISTEN-07', async ({
    learner: { page }
  }) => {
    const ids = await recordedCards(page);
    await saveMisses(page, ids);
    await page.reload();
    await page.waitForSelector('article.card');
    await openTab(page, 'Listen');
    await shortWait(page);
    await page.getByRole('button', { name: 'Play my list' }).click();
    await page.getByRole('button', { name: 'Skip intro' }).click();
    await expect(positionOf(page, 1)).toBeVisible();
    const playing = (await page.locator('.hero').textContent())!.trim();
    const rows = page.getByRole('dialog').getByRole('listitem');
    const terms = async () => {
      await page.getByRole('button', { name: 'Listening list' }).click();
      await expect(rows).toHaveCount(12);
      const out = (await rows.allInnerTexts()).map((row) => row.replace(/^\d+\s*/, '').trim());
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      return out;
    };
    const hardestFirst = await terms();

    // Named for what it shuffles; it says when the new order starts (decision 0187)
    const shuffle = page.getByRole('button', { name: 'Shuffle missed expressions' });
    const note = page.locator('.controls [role=status]');
    await expect(shuffle).toHaveAttribute('aria-pressed', 'false');
    await shuffle.click();
    await expect(shuffle).toHaveAttribute('aria-pressed', 'true');
    await settingsSaved(page, { listenShuffle: true });
    await expect(note).toHaveText('New order from the next expression.');
    // The expression playing stays; what is left is the same, in another order.
    await expect.poll(async () => (await terms()).join('|')).not.toBe(hardestFirst.join('|'));
    const shuffled = await terms();
    expect(shuffled[0]).toBe(playing);
    expect([...shuffled].sort()).toEqual([...hardestFirst].sort());
    // The next expression is the first of the new order.
    await page.getByRole('button', { name: 'Hear meaning now' }).click({ timeout: 10_000 });
    await expect(positionOf(page, 2)).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.hero')).toHaveText(shuffled[1]!);
    await expect(note).toHaveText('');

    // The choices have left Listen's screen (decision 0144); Settings › Listen shows the same one.
    await page.getByRole('button', { name: /^(Back|Pause and go back)$/ }).click();
    await expect(page.getByRole('radio', { name: 'Shuffle' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Listening settings' }).click();
    await expect(page).toHaveURL(/\/settings\/listen$/);
    await expect(page.getByRole('heading', { name: 'Listening settings' })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Shuffle' })).toBeChecked();
    await page.getByRole('radio', { name: 'Hardest first' }).click();
    await settingsSaved(page, { listenShuffle: false });
    await page.getByRole('button', { name: /^(Back|Pause and go back)$/ }).click();
    await page.getByRole('button', { name: 'Resume' }).click();
    await expect(shuffle).toHaveAttribute('aria-pressed', 'false');
  });

  test('Shuffle on the last missed expression says there is nothing left to shuffle', async ({
    learner: { page },
    checkEnd
  }) => {
    await openListen(page);
    await page.getByRole('button', { name: 'Play my list' }).click();
    await page.getByRole('button', { name: 'Skip intro' }).click();
    for (const n of [2, 3, 4, 5]) {
      await page.getByRole('button', { name: 'Next expression' }).click();
      await expect(positionOf(page, n)).toBeVisible();
      // The position can precede playback. Verify the same recording before leaving it (0258).
      await page.waitForFunction(playingSelection);
      await checkEnd();
    }
    await page.getByRole('button', { name: 'Shuffle missed expressions' }).click();
    await settingsSaved(page, { listenShuffle: true });
    await expect(page.locator('.controls [role=status]')).toHaveText(
      'No missed expressions left to shuffle: the order stays as it is.'
    );
  });

  test('Back pauses the list, and Listen offers to resume it @C-LISTEN-04', async ({ learner: { page } }) => {
    await openListen(page);
    await page.getByRole('button', { name: 'Play my list' }).click();
    await page.getByRole('button', { name: 'Skip intro' }).click();
    await page.getByRole('button', { name: 'Next expression' }).click();
    await expect(positionOf(page, 2)).toBeVisible();
    const playing = (await page.locator('.hero').textContent())!.trim();
    // Back says that it pauses while the list plays
    await page.getByRole('button', { name: 'Pause and go back' }).click();
    await expect(page).toHaveURL(/\/listen$/);
    await pausedOn(page, 'Expression 2 of 12', playing);
    await page.getByRole('button', { name: 'Resume' }).click();
    await expect(positionOf(page, 2)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  });

  test(
    'the choices move to Settings after the first start and the list keeps its position (R216)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await openListen(page);
      // First time: the four choices, and a line saying where they go later
      await expect(page.getByRole('radiogroup', { name: 'Time to think' })).toBeVisible();
      await expect(page.getByText('Change these choices in Settings › Listen.')).toBeVisible();
      await page.getByRole('button', { name: 'Play my list' }).click();
      await page.getByRole('button', { name: 'Skip intro' }).click();
      await page.getByRole('button', { name: /^(Back|Pause and go back)$/ }).click();
      // Returning: where it stopped and Resume, no choices
      // The total stays with “of” on a narrow phone (0187). A regex sees the original no-break space.
      await expect(page.locator('.resume').getByText(/^Expression \d+ of\u00a012$/)).toBeVisible();
      await expect(page.locator('.resume').getByRole('progressbar')).toBeVisible();
      await expect(page.getByRole('radiogroup')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
      // The icon in the top bar opens the same choices in Settings; the pass resumes after a change there
      await page.getByRole('button', { name: 'Listening settings' }).click();
      await expect(page).toHaveURL(/\/settings\/listen$/);
      await expect(page.getByRole('heading', { name: 'Listening settings' })).toBeVisible();
      await page.getByRole('radio', { name: '10 s', exact: true }).click();
      await settingsSaved(page, { listenThink: 10 });
      await page.getByRole('button', { name: /^(Back|Pause and go back)$/ }).click();
      await expect(page).toHaveURL(/\/listen$/);
      await page.getByRole('button', { name: 'Resume' }).click();
      await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
    }
  );

  test(
    'while Listen reads the recordings the screen announces preparation (R178)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await saveMisses(page, (await recordedCards(page)).slice(0, 5));
      await holdListenIndex(page);
      await page.goto('/listen');
      await page.waitForSelector('body[data-waiting-for-index]');
      const status = page.getByRole('status').filter({ hasText: 'Preparing audio…' });
      await expect(status).toBeVisible({ timeout: 3000 });
      await page.evaluate(() => window.dispatchEvent(new Event('release-index')));
      await expect(page.getByRole('button', { name: 'Play my list' })).toBeVisible();
      await expect(status).toHaveCount(0);
    }
  );

  test(
    'a refused restart keeps the saved expression until playback begins (R179)',
    { tag: ['@regression', '@C-LISTEN-04'] },
    async ({ learner: { page } }) => {
      await openListen(page);
      await page.getByRole('button', { name: 'Play my list' }).click();
      await page.getByRole('button', { name: 'Skip intro' }).click();
      await expect(positionOf(page, 1)).toBeVisible();
      for (let n = 2; n <= 5; n++) {
        await page.getByRole('button', { name: 'Next expression' }).click();
        await expect(positionOf(page, n)).toBeVisible();
      }
      // The position can come before the sound: the place to keep is one that was heard (0258)
      await page.waitForFunction(playingSelection);
      await page.getByRole('button', { name: 'Pause and go back', exact: true }).click();
      const position = page.locator('.resume .fact', { hasText: 'Expression 5 of 12' });
      await expect(position).toBeVisible();
      await page.evaluate(() => {
        HTMLMediaElement.prototype.play = async () => {
          throw new DOMException('Blocked', 'NotAllowedError');
        };
      });
      await page.getByRole('button', { name: 'Start from the beginning' }).click();
      await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
      await page.getByRole('button', { name: /^(Back|Pause and go back)$/ }).click();
      await expect(position).toBeVisible({ timeout: 3000 });
      await page.reload();
      await expect(position).toBeVisible();
      await page.getByRole('button', { name: 'Start from the beginning' }).click();
      await page.getByRole('button', { name: 'Skip intro' }).click();
      await expect(positionOf(page, 1)).toBeVisible();
      await page.goto('/listen');
      await pausedOn(page, 'Expression 1 of 12');
    }
  );

  test('Start from the beginning plays the list again from the hardest', async ({ learner: { page } }) => {
    await openListen(page);
    await page.getByRole('button', { name: 'Play my list' }).click();
    await page.getByRole('button', { name: 'Skip intro' }).click();
    await expect(positionOf(page, 1)).toBeVisible();
    const first = (await page.locator('.hero').textContent())!.trim();
    await page.getByRole('button', { name: 'Next expression' }).click();
    await page.getByRole('button', { name: 'Next expression' }).click();
    await expect(positionOf(page, 3)).toBeVisible();
    await page.getByRole('button', { name: /^(Back|Pause and go back)$/ }).click();
    await pausedOn(page, 'Expression 3 of 12');

    await page.getByRole('button', { name: 'Start from the beginning' }).click();
    await expect(page).toHaveURL(/\/listen\/player$/);
    await page.getByRole('button', { name: 'Skip intro' }).click();
    await expect(positionOf(page, 1)).toBeVisible();
    await expect(page.locator('.hero')).toHaveText(first);
    // Counted (decision 0064): two passes started by the learner.
    await expect.poll(() => localCount(page, 'listen.started')).toBe(2);
  });

  test(
    'expressions missed since then come right after the one it stopped on, the harder first, and the place is kept (R495)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      const ids = await openListen(page);
      await page.getByRole('button', { name: 'Play my list' }).click();
      await page.getByRole('button', { name: 'Skip intro' }).click();
      await expect(positionOf(page, 1)).toBeVisible();
      await page.getByRole('button', { name: 'Next expression' }).click();
      await expect(positionOf(page, 2)).toBeVisible();
      const playing = (await page.locator('.hero').textContent())!.trim();
      await page.getByRole('button', { name: 'Pause', exact: true }).click();

      // Three cards of the catalog part missed in Study since, then Listen opened again: they move to the front of
      // what is left, after the expression it stopped on, in Listen's order: the harder card, then the latest miss (0410).
      const more = (await recordedCards(page)).filter((id) => !ids.includes(id)).slice(0, 3);
      await saveMisses(page, more, 0);
      await page.goto('/');
      await page.waitForSelector('article.card');
      await openTab(page, 'Listen');
      await expect(page.getByText(/^12 expressions\s· /)).toBeVisible();
      await expect(page.getByText('7 missed expressions play first.')).toBeVisible();
      await pausedOn(page, 'Expression 2 of 12', playing);
      await page.getByRole('button', { name: 'Resume' }).click();
      await expect(positionOf(page, 2)).toBeVisible();
      await expect(page.locator('.hero')).toHaveText(playing);
      await page.getByRole('button', { name: 'Listening list' }).click();
      const rows = page.getByRole('dialog').getByRole('listitem');
      const terms = await cardTerms(page, await inListenOrder(page, more));
      for (const [k, term] of terms.entries()) await expect(rows.nth(2 + k)).toContainText(term);
    }
  );
});

test.describe('languages and recordings', () => {
  test(
    'a French interface can play English audio offline without changing either language (R177)',
    { tag: ['@regression', '@C-LISTEN-10'] },
    async ({ learner: { page }, context }) => {
      await offlineReady(page);
      await saveMisses(page, (await recordedCards(page)).slice(0, 5));
      await page.goto('/settings/explanations');
      await page.getByRole('radio', { name: 'Français' }).click();
      await settingsSaved(page, { explanations: 'fr' });
      await useInterface(page, 'Français', 'fr');
      await page.goto('/listen');
      const english = page.getByRole('button', { name: 'Écouter en anglais' });
      await expect(english).toBeVisible({ timeout: 3000 });
      await page.evaluate(() => document.documentElement.style.setProperty('--fs-button', '44px'));
      await page.setViewportSize({ width: 320, height: 568 });
      await expect
        .poll(() =>
          page
            .locator('.foot button')
            .evaluateAll((buttons) =>
              buttons.every((b) => b.getBoundingClientRect().right <= innerWidth && b.scrollWidth <= b.clientWidth)
            )
        )
        .toBe(true);
      await english.click();
      await page.getByRole('button', { name: 'Écouter ma liste' }).click();
      await page.getByRole('button', { name: 'Passer l’introduction' }).click();
      await page.getByRole('button', { name: 'Pause', exact: true }).click();
      await settingsSaved(page, { interface: 'fr', explanations: 'fr' });
      await context.setOffline(true);
      try {
        await page.goto('/listen');
        await english.click();
        await page.getByRole('button', { name: 'Reprendre', exact: true }).click();
        await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
        await expect(page.locator('.position', { hasText: 'Expression 1 sur 12' })).toBeVisible();
        await settingsSaved(page, { interface: 'fr', explanations: 'fr' });
      } finally {
        await context.setOffline(false);
      }
    }
  );

  test('a Meaning language without recordings yet is named, with what to do @C-LISTEN-10', async ({
    learner: { page }
  }) => {
    await page.goto('/settings/explanations');
    await page.getByRole('radiogroup', { name: 'Meaning language' }).getByRole('radio', { name: 'Français' }).click();
    await settingsSaved(page, { explanations: 'fr' });
    await page.goto('/');
    await page.waitForSelector('article.card');
    await openListen(page);
    await expect(page.getByText('Recordings in French aren’t available yet.')).toBeVisible();
    await expect(
      page.getByText('You can hear the instructions and meanings in English without changing your settings.')
    ).toBeVisible();
    await page.getByRole('button', { name: 'Listen in English' }).click();
    await expect(page.getByRole('button', { name: 'Play my list' })).toBeVisible();
    await settingsSaved(page, { explanations: 'fr' });
  });

  test(
    'inside a sentence a language is written in lower case in Portuguese, Spanish and French, as Safari does not (R92)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      // Safari names languages capitalised, as for a menu ("Francês"); Chrome already writes "francês"
      await page.addInitScript(() => {
        const of = Intl.DisplayNames.prototype.of;
        Intl.DisplayNames.prototype.of = function (code: string) {
          const name = of.call(this, code);
          return name && name.charAt(0).toLocaleUpperCase() + name.slice(1);
        };
      });
      await page.goto('/settings/explanations');
      await page.getByRole('radiogroup', { name: 'Meaning language' }).getByRole('radio', { name: 'Français' }).click();
      await settingsSaved(page, { explanations: 'fr' });
      await page.goto('/');
      await page.waitForSelector('article.card');
      await openListen(page);
      for (const [name, code, missing] of [
        ['Português', 'pt-BR', 'As gravações em francês ainda não estão disponíveis.'],
        ['Español', 'es', 'Las grabaciones en francés aún no están disponibles.'],
        ['Français', 'fr', 'Les enregistrements en français ne sont pas encore disponibles.'],
        ['English', 'en', 'Recordings in French aren’t available yet.']
      ] as const) {
        await useInterface(page, name, code);
        await page.goto('/listen');
        await expect(page.getByText(missing, { exact: true })).toBeVisible();
      }
    }
  );

  test('a missed expression without its meaning recorded is left out, and the screen says so', async ({
    learner: { page }
  }) => {
    await page.goto('/settings/explanations');
    await page.getByRole('radiogroup', { name: 'Meaning language' }).getByRole('radio', { name: 'Português' }).click();
    await settingsSaved(page, { explanations: 'pt-BR' });
    await page.goto('/');
    await page.waitForSelector('article.card');
    // The test recordings leave out the Portuguese meaning of the first card in ID order.
    const ids = [...(await recordedCards(page))].sort().slice(0, 6);
    await saveMisses(page, ids);
    await page.reload();
    await page.waitForSelector('article.card');
    await openTab(page, 'Listen');
    // Five missed expressions play, then the catalog's other recorded cards; the card with no Portuguese meaning
    // plays in neither part.
    await expect(page.getByText(/^11 expressions\s· /)).toBeVisible();
    await expect(page.getByText('5 missed expressions play first.')).toBeVisible();
    await expect(page.getByText('1 missed expression has no recording yet and is left out.')).toBeVisible();
  });
});

test.describe('small phones and long translations', () => {
  /**
   * Opens Listen straight from its address, for a learner who reads another language. The first card, missed on two
   * days, is the hardest and plays first: its meaning and example run well past the buttons on a 320 by 568 phone,
   * which R44 needs (a card whose text only just reaches them fades in one engine and fits in another).
   */
  async function listenWithMisses(page: Page, n = 10): Promise<void> {
    const ids = (await recordedCards(page)).slice(0, n);
    await saveMisses(page, ids);
    await saveMisses(page, ids.slice(0, 1), 2);
    await page.goto('/listen');
    await page.locator('.foot .btn-primary').waitFor();
  }

  /** For each button, the lines its words take (the caret beside them aside) and whether any part is cut */
  const lines = (page: Page, selector: string) =>
    page.locator(selector).evaluateAll((els) =>
      els.map((el) => {
        const tops = new Set<number>();
        const words = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let node = words.nextNode(); node; node = words.nextNode()) {
          if (!node.textContent?.trim() || node.parentElement?.closest('.caret')) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          for (const box of range.getClientRects()) if (box.width > 0) tops.add(Math.round(box.top));
        }
        const cut = [el, ...el.querySelectorAll('*')].some((part) => part.scrollWidth > part.clientWidth + 1);
        return { text: (el as HTMLElement).innerText, lines: tops.size, cut };
      })
    );

  for (const [language, code] of [
    ['Português', 'pt-BR'],
    ['Español', 'es']
  ] as const) {
    test(
      `the player's option buttons stay on one line in ${language}, from 320 to 430 pt wide (R43)`,
      { tag: '@regression' },
      async ({ learner: { page } }) => {
        await useInterface(page, language, code);
        await listenWithMisses(page);
        await page.locator('.foot .btn-primary').click();
        await page.locator('.skip').click();
        await page.locator('.options .chip').first().waitFor();
        for (const width of [430, 390, 375, 320]) {
          await page.setViewportSize({ width, height: 800 });
          await expect
            .poll(() => lines(page, '.options .chip'), `${width} pt`)
            .toEqual([
              expect.objectContaining({ lines: 1, cut: false }),
              expect.objectContaining({ lines: 1, cut: false })
            ]);
        }
        // Where the words fit they are shown; on the narrowest phone the buttons show their values, named in full
        const speed = page.locator('.options .chip').last();
        await page.setViewportSize({ width: 430, height: 800 });
        await expect(speed).toContainText(/Veloci\S+ 1×/, { useInnerText: true });
        await page.setViewportSize({ width: 320, height: 800 });
        await expect(speed).not.toContainText('Veloci', { useInnerText: true });
        await expect(speed).toContainText('1×', { useInnerText: true });
        await expect(speed).toHaveAccessibleName(/^Veloci\S+ 1×$/);
      }
    );
  }

  test(
    'text that runs under the buttons fades out and the buttons show their top edge; empty space alone does not fade (R44)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await page.setViewportSize({ width: 375, height: 667 });
      await listenWithMisses(page);
      // The choices continue below Play my list: the last visible line fades and the buttons' area shows its edge,
      // which still shows where the cut falls between two blocks and the fade has nothing to fade
      await expect.poll(() => fadesAtEnd(page)).toBe(true);
      await expect.poll(() => footShowsEdge(page)).toBe(true);
      // Tall enough for all four choices (Missed expressions joined them in decision 0099)
      await page.setViewportSize({ width: 430, height: 1300 });
      await expect.poll(() => fadesAtEnd(page)).toBe(false);
      await expect.poll(() => footShowsEdge(page)).toBe(false);

      // On a small phone the introduction fits, and only the space under Skip intro runs past the edge: no fade
      await page.setViewportSize({ width: 320, height: 568 });
      await page.locator('.foot .btn-primary').click();
      await expect(page.getByRole('button', { name: 'Skip intro' })).toBeVisible();
      await screenSettled(page);
      await expect.poll(() => fadesAtEnd(page, '.scroll.now')).toBe(false);
      await page.getByRole('button', { name: 'Skip intro' }).click();
      await page.getByRole('button', { name: 'Hear meaning now' }).click();
      await expect(page.locator('.example')).toBeAttached();
      // The time moved into the top bar (0521), so the card has room for a short meaning here: a shorter screen
      // brings back text that runs under the buttons
      await page.setViewportSize({ width: 320, height: 500 });
      await expect.poll(() => fadesAtEnd(page, '.scroll.now')).toBe(true);
    }
  );

  test(
    'speeds are written with the decimal comma of Portuguese: 0,75× (R45)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await useInterface(page, 'Português', 'pt-BR');
      await page.goto('/settings/listen');
      await expect(page.getByRole('radio', { name: '0,75×', exact: true })).toBeVisible();
      await page.goto('/settings/pronunciation');
      await expect(page.getByRole('radio', { name: '0,75×', exact: true })).toBeVisible();
    }
  );

  test(
    'Skip intro starts at the left edge of the text above it (R46)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await listenWithMisses(page, 5);
      await page.getByRole('button', { name: 'Play my list' }).click();
      const textLeft = (selector: string) =>
        page.locator(selector).evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return Math.round(range.getBoundingClientRect().left);
        });
      await page.locator('.scroll.now .skip').waitFor();
      await screenSettled(page);
      await settled(page);
      expect(await textLeft('.scroll.now .skip')).toBe(await textLeft('.scroll.now .lead'));
    }
  );
});

test.describe('a recording the phone refuses', () => {
  test(
    'is loaded again by itself, so the list starts and Skip intro plays on (R33)',
    { tag: ['@regression', '@C-LISTEN-08'] },
    async ({ learner: { page } }) => {
      const refuse = await failingRecordings(page);
      await openListen(page);
      await shortWait(page);
      await refuse(1);
      await page.getByRole('button', { name: 'Play my list' }).click();
      await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
      await refuse(2);
      await page.getByRole('button', { name: 'Skip intro' }).click();
      await expect(page.getByText(/^Meaning in [1-5]\u00a0s$/)).toBeVisible({ timeout: 10_000 });
      await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
      await expect(page.getByText('Playback was interrupted.')).toHaveCount(0);
    }
  );

  test(
    'Pause pressed while a refused recording is loaded again stays paused, also after Next (R58)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      const refuse = await failingRecordings(page);
      await openListen(page);
      await page.getByRole('button', { name: 'Play my list' }).click();
      await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
      // The phone refuses the first expression's recording three times; it is loaded again after 100, 200 and 400 ms
      await refuse(3);
      await page.getByRole('button', { name: 'Skip intro' }).click();
      await page.getByRole('button', { name: 'Pause', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
      await wait(1500);
      await expect(
        page.getByRole('button', { name: 'Play', exact: true }),
        'still paused once it loaded'
      ).toBeVisible();
      await page.getByRole('button', { name: 'Next expression' }).click();
      await expect(positionOf(page, 2)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
    }
  );

  test(
    'refused every time, it says so, and Resume loads it again (R34)',
    { tag: ['@regression', '@C-LISTEN-08'] },
    async ({ learner: { page } }) => {
      const refuse = await failingRecordings(page);
      await openListen(page);
      await refuse(4);
      await page.getByRole('button', { name: 'Play my list' }).click();
      await expect(page.getByText('Playback was interrupted.')).toBeVisible();
      await page.getByRole('button', { name: 'Resume' }).click();
      await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
      await expect(page.getByText('Playback was interrupted.')).toHaveCount(0);
    }
  );
});

test.describe('a recording the phone ends at once', () => {
  test(
    'is loaded again from where it stopped, and the list plays on instead of ending (R49)',
    { tag: ['@regression', '@C-LISTEN-08'] },
    async ({ learner: { page } }) => {
      const fail = await failingRecordings(page);
      await openListen(page);
      await fail(1, 'end');
      await page.getByRole('button', { name: 'Play my list' }).click();
      await page.getByRole('button', { name: 'Skip intro' }).click();
      await expect(positionOf(page, 1)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Hear meaning now' })).toBeVisible({ timeout: 10_000 });
      await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
      await expect(positionOf(page, 1), 'still on the expression it stopped in').toBeVisible();
    }
  );

  test('ended at once every time, it says so, and Resume plays on from there', async ({ learner: { page } }) => {
    const fail = await failingRecordings(page);
    await openListen(page);
    await fail(4, 'end');
    await page.getByRole('button', { name: 'Play my list' }).click();
    await expect(page.getByText('Playback was interrupted.')).toBeVisible();
    await expect(page.getByText('Introduction')).toBeVisible();
    await page.getByRole('button', { name: 'Resume' }).click();
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
    await expect(page.getByText('Playback was interrupted.')).toHaveCount(0);
    await page.getByRole('button', { name: 'Skip intro' }).click();
    await expect(page.getByRole('button', { name: 'Hear meaning now' })).toBeVisible({ timeout: 10_000 });
  });
});

test.describe('offline', () => {
  test('with no connection and nothing on the phone, Listen says to start before leaving, offers Study and gets ready by itself once back online @C-LISTEN-09', async ({
    learner: { page },
    context
  }) => {
    await saveMisses(page, (await recordedCards(page)).slice(0, 5));
    await page.reload();
    await page.waitForSelector('article.card');
    await context.setOffline(true);
    await openTab(page, 'Listen');
    await expect(page.getByRole('alert')).toHaveText(
      'Your list needs a connection. Fluent will try again when you’re online.'
    );
    await expect(page.getByText('Next time, start it before you leave', { exact: false })).toBeVisible();
    // Try again could only fail again (decision 0187)
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Go to Study' })).toBeVisible();

    await context.setOffline(false);
    await expect(page.getByRole('button', { name: 'Play my list' })).toBeVisible({ timeout: 15_000 });
    // Ready on its first screen: nothing plays until the learner taps Play
    await expect(page).toHaveURL(/\/listen$/);
  });

  test('a list played once resumes with no network, after the app was closed @C-LISTEN-04', async ({
    learner: { page },
    context
  }) => {
    await offlineReady(page);
    await openListen(page);
    await page.getByRole('button', { name: 'Play my list' }).click();
    await page.getByRole('button', { name: 'Skip intro' }).click();
    await page.getByRole('button', { name: 'Next expression' }).click();
    await expect(positionOf(page, 2)).toBeVisible();
    await page.getByRole('button', { name: 'Pause', exact: true }).click();

    // Opened again from the Home Screen, with no network.
    await context.setOffline(true);
    await page.goto('/');
    await page.waitForSelector('article.card .hero', { timeout: 15_000 });
    await openTab(page, 'Listen');
    await pausedOn(page, 'Expression 2 of 12');
    await page.getByRole('button', { name: 'Resume' }).click();
    await expect(page).toHaveURL(/\/listen\/player$/);
    await expect(positionOf(page, 2)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
    await context.setOffline(false);
    // Counted (decision 0064): the list resumed from its saved place.
    await expect.poll(() => localCount(page, 'listen.resumed')).toBe(1);
  });
});

test.describe('privacy', () => {
  test('Listen saves no rating, counts only its own use and sends nothing about the list @C-LISTEN-05 @C-SYNC-10', async ({
    learner: { page }
  }) => {
    // Study progress goes to the account by itself (decision 0114) and names the cards that were rated, which is not
    // what this test is about: with Save automatically off, the phone sends no progress until Save now
    await page.goto('/settings/account');
    await page.getByRole('switch', { name: 'Save automatically' }).click();
    await settingsSaved(page, { autoSync: false });
    await page.goto('/');
    await page.waitForSelector('article.card');
    const ids = await openListen(page);
    const reviewsBefore = (await idbAll(page, await userDb(page), 'reviews')).length;
    const requests: { line: string; body: string }[] = [];
    page.on('request', (r) =>
      requests.push({ line: `${r.method()} ${new URL(r.url()).pathname}`, body: r.postData() ?? '' })
    );
    await shortWait(page);
    await page.getByRole('button', { name: 'Play my list' }).click();
    await page.getByRole('button', { name: 'Skip intro' }).click();
    await page.getByRole('button', { name: 'Hear meaning now' }).click({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Next expression' }).click();
    await page.getByRole('button', { name: /^(Back|Pause and go back)$/ }).click();
    await expect(page).toHaveURL(/\/listen$/);
    await screenSettled(page);
    await openTab(page, 'Study');
    await page.waitForSelector('article.card');

    expect((await idbAll(page, await userDb(page), 'reviews')).length).toBe(reviewsBefore);
    // No request names a card, and the only thing sent is the daily usage summary, which names Listen only in its
    // own counters (decision 0064): never an expression, a position or the size of the list.
    expect(requests.filter((r) => ids.some((id) => r.line.includes(id) || r.body.includes(id)))).toEqual([]);
    const posts = requests.filter((r) => !r.line.startsWith('GET '));
    expect(posts.map((r) => r.line).filter((l) => l !== 'POST /api/v1/usage')).toEqual([]);
    // listenStartMs is Listen's one timing, a single number a start (decision 0128). Hot spots (decision 0483) name
    // only the moves into and out of Listen and the tab that opened it, never anything inside it.
    const hotSpot = String.raw`path\.[a-z-]+\.listen|path\.listen\.[a-z-]+|tap\.[a-z-]+\.tab-listen`;
    const hotSpots = new RegExp(`^(${hotSpot})$`);
    const ownCounters = new RegExp(
      String.raw`"(listen\.[a-zA-Z]+|setting\.listen[a-zA-Z]+|listenStartMs|${hotSpot})"`,
      'g'
    );
    expect(posts.filter((r) => /listen/i.test(r.body.replace(ownCounters, '')))).toEqual([]);
    // Counts reach the phone's usage store within two seconds.
    await page.waitForTimeout(2_500);
    const days = await idbAll<{ data: { counters: Record<string, number> } }>(page, 'fluent-usage', 'days');
    const counted = [...new Set(days.flatMap((d) => Object.keys(d.data.counters)))];
    expect(counted).toContain('screen.study');
    expect(counted.filter((k) => hotSpots.test(k)).sort()).toEqual([
      'path.listen.study',
      'path.study.listen',
      'tap.study.tab-listen'
    ]);
    expect(counted.filter((k) => /listen/i.test(k) && !hotSpots.test(k)).sort()).toEqual([
      'listen.opened',
      'listen.playMs',
      'listen.started',
      'setting.listenThink'
    ]);
  });
});

async function userDb(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const names = (await indexedDB.databases()).map((d) => d.name ?? '');
    return names.find((n) => n.startsWith('fluent-user-'))!;
  });
}

test(
  'the offline tip limits playback to recordings already downloaded (R343)',
  { tag: '@regression' },
  async ({ learner: { page }, context }) => {
    await saveMisses(page, (await recordedCards(page)).slice(0, 5));
    await useInterface(page, 'Português', 'pt-BR');
    await offlineReady(page);
    await context.setOffline(true);
    try {
      await page.goto('/listen');
      await expect(page.getByRole('alert')).toContainText('internet');
      await expect(
        page.getByText('Sem internet, só dá para ouvir o que já foi baixado.', { exact: false })
      ).toBeVisible();
    } finally {
      await context.setOffline(false);
    }
  }
);

test(
  'the list describes the selected topics without promising hardest first when Shuffle is on (R344)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await openListen(page);
    const order = page.getByRole('radio', { name: 'Shuffle', exact: true });
    await order.click();
    await settingsSaved(page, { listenShuffle: true });
    await expect(order).toBeChecked();
    const intro = page.locator('.screen .lead');
    await expect(intro).toBeVisible();
    const summary = await intro.innerText();
    expect.soft(summary).not.toMatch(/hardest first|whole catalog/i);
    expect.soft(summary).toContain('your topics');
    await expect(page.locator('.screen .fact').first()).toContainText('5 missed expressions');
    await page.reload();
    await expect(order).toBeChecked();
    await expect(intro).toHaveText(summary);
  }
);

test(
  'all four choices fit above Play on a 390 point phone (R345)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await useInterface(page, 'Português', 'pt-BR');
    await saveMisses(page, (await recordedCards(page)).slice(0, 10));
    await page.goto('/listen');
    const play = page.locator('.foot .btn-primary');
    await expect(play).toBeInViewport({ ratio: 1 });
    await screenSettled(page);
    for (const name of ['Tempo para pensar', 'Velocidade', 'Orientação', 'Para rever']) {
      const choice = page.getByRole('radiogroup', { name, exact: true });
      await expect(choice).toBeVisible();
      const box = (await choice.boundingBox())!;
      const foot = (await page.locator('.foot').boundingBox())!;
      expect.soft(box.y + box.height, name).toBeLessThanOrEqual(foot.y);
      await expect.soft(choice).toBeInViewport({ ratio: 1 });
      await expect(choice.getByRole('radio', { checked: true })).toHaveCount(1);
    }
  }
);

test(
  'the Listen title still fits when a slow list finishes loading in Spanish (R346)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await saveMisses(page, (await recordedCards(page)).slice(0, 5));
    await useInterface(page, 'Español', 'es');
    await holdListenIndex(page);
    await page.goto('/listen');
    await page.waitForSelector('body[data-waiting-for-index]');
    await page.evaluate(() => (document.documentElement.style.fontSize = '300%'));
    await settled(page);
    const heading = page.getByRole('heading', { name: 'Escuchar', exact: true });
    const overhang = () =>
      heading.evaluate((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        return r.getBoundingClientRect().width - el.getBoundingClientRect().width;
      });
    expect(await overhang(), 'while reading the index').toBeLessThanOrEqual(1);
    await page.evaluate(() => window.dispatchEvent(new Event('release-index')));
    await expect(page.locator('.screen .meta')).toBeVisible();
    await settled(page);
    expect(await overhang(), 'when settings are available').toBeLessThanOrEqual(1);
  }
);

test(
  'Next keeps the previous recording available until the new one has loaded (R347)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await openListen(page);
    await page.getByRole('button', { name: 'Play my list' }).click();
    await page.getByRole('button', { name: 'Skip intro' }).click();
    await expect(positionOf(page, 1)).toBeVisible();
    const watch = async (leave = false) => {
      // The displayed position moves before the recording has started, especially after Skip intro.
      await page.waitForFunction(() => {
        const el = (window as unknown as { fluentAudio: HTMLMediaElement }).fluentAudio;
        return el.currentSrc === el.src && !el.paused && el.currentTime > 0;
      });
      return page.evaluateHandle((hold) => {
        const el = (window as unknown as { fluentAudio: HTMLMediaElement }).fluentAudio;
        const previous = el.src;
        const events: string[] = [];
        const revoke = URL.revokeObjectURL.bind(URL);
        el.addEventListener(
          'loadedmetadata',
          (event) => {
            if (el.currentSrc === previous) return;
            if (hold) event.stopImmediatePropagation();
            events.push(hold ? 'waiting' : 'ready');
          },
          { capture: true, once: true }
        );
        // CI's WebKit can refuse a copy made a moment ago (R33). The new one is then known to be refused, the player
        // lets the previous one go and tries a fresh copy.
        el.addEventListener(
          'error',
          () => {
            if (!events.includes('ready') && !events.includes('waiting')) events.push('refused');
          },
          { capture: true }
        );
        URL.revokeObjectURL = (url) => {
          if (url === previous) events.push('released');
          revoke(url);
        };
        return events;
      }, leave);
    };
    const handoff = await watch();
    await page.getByRole('button', { name: 'Next expression' }).click();
    await expect(positionOf(page, 2)).toBeVisible();
    await expect.poll(() => handoff.jsonValue()).toEqual(expect.arrayContaining(['ready', 'released']));
    // Let go of only once the new recording has loaded or was refused
    expect(['ready', 'refused']).toContain((await handoff.jsonValue())[0]);
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();

    // Hold the next metadata event. A learner can leave mid-switch without retaining either recording.
    const interrupted = await watch(true);
    await page.getByRole('button', { name: 'Next expression' }).click();
    await expect.poll(() => interrupted.jsonValue()).toContain('waiting');
    // While the new one waits, the previous stays, unless a refused copy already let it go
    const held = await interrupted.jsonValue();
    expect(
      held[0] === 'refused' || held.join() === 'waiting',
      `released while the new one waited: ${held.join(', ')}`
    ).toBe(true);
    await page.getByRole('button', { name: 'Pause and go back', exact: true }).click();
    await openTab(page, 'Study');
    await expect.poll(() => interrupted.jsonValue()).toEqual(expect.arrayContaining(['waiting', 'released']));
  }
);

test.describe('a player whose code comes late', () => {
  // The service worker would answer from its copy; the test needs the network to hold the player's file
  test.use({ serviceWorkers: 'block' });

  test(
    'Play brings the player in with its code, never a loading screen sliding in (R510)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await openListen(page);
      // Counts the first sounds, and every frame that shows a screen still loading
      const seen = await page.evaluateHandle(() => {
        const state = { starts: 0, loading: 0 };
        const play = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function () {
          if (this.duration > 1) state.starts++;
          return play.call(this);
        };
        // A loading screen counts once any of it is on screen: a layer still waiting off to the right shows nothing
        const frame = () => {
          const shown = [...document.querySelectorAll<HTMLElement>('.stack > .layer')].filter(
            (layer) => layer.getBoundingClientRect().left < innerWidth - 1
          );
          if (shown.some((layer) => layer.querySelector('[role="status"]')?.textContent?.includes('Loading')))
            state.loading++;
          requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
        return state;
      });
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      const file = '**/assets/ListenPlayer-*.js';
      await page.route(file, async (route) => {
        await held;
        await route.continue();
      });
      // The test, not the clock, ends Play's wait for the file: a busy computer must not decide the result
      const waits = await holdSlowWaits(page, DUR_SLOW_MS);
      const requested = page.waitForRequest(file);
      await page.getByRole('button', { name: 'Play my list' }).click();
      try {
        await requested;
        // The file arrives after the first sound, as on a slow phone
        await expect.poll(() => seen.evaluate((state) => state.starts)).toBeGreaterThan(0);
      } finally {
        release();
      }
      await expect(page).toHaveURL(/\/listen\/player$/);
      await expect(page.locator('.layer .now')).toBeVisible();
      expect(await seen.evaluate((state) => state.loading), 'frames with a loading screen').toBe(0);
      await waits.evaluate((w) => w.run());
    }
  );

  // Beside R510: the wait for the player's code is bounded, so a file that never comes never holds Play
  test('a player file that never comes still opens the player, which says it is loading', async ({
    learner: { page }
  }) => {
    await openListen(page);
    const file = '**/assets/ListenPlayer-*.js';
    await page.route(file, () => new Promise<void>(() => undefined));
    await page.getByRole('button', { name: 'Play my list' }).click();
    await expect(page).toHaveURL(/\/listen\/player$/);
    await expect(page.locator('.layer:not([inert])').getByRole('status')).toHaveText('Loading…');
    await page.unroute(file);
  });
});
