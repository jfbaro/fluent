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
import {
  cardTerms,
  inListenOrder,
  failingRecordings,
  mediaTrace,
  pauseOnPlayer,
  playbackRate,
  recordedCards,
  saveMisses,
  traceMedia
} from '../support/listen.ts';
import { playingSelection } from '../support/recording-end.ts';
import { expect, test } from './fixtures.ts';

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

/** Play and Pause share one button, named for what it does next */
const playButton = (page: Page) => page.getByRole('button', { name: 'Play', exact: true });
const pauseButton = (page: Page) => page.getByRole('button', { name: 'Pause', exact: true });

/** Opened again, Listen waits in silence on the expression the pass stopped on (decision 0533) */
async function stoppedOn(page: Page, number: number, term?: string): Promise<void> {
  await expect(page.getByText('You stopped here.')).toBeVisible();
  await expect(positionOf(page, number)).toBeVisible();
  await expect(page.locator('.hero')).toHaveText(term ?? /\S+/);
  await expect(playButton(page)).toBeVisible();
}

/** Leaves Listen for Study, which stops it, and comes back by its tab */
async function leaveAndReturn(page: Page): Promise<void> {
  await openTab(page, 'Study');
  await page.waitForSelector('article.card');
  await openTab(page, 'Listen');
}

/** What the audio was asked to play so far, the silence that unlocks it included (traceMedia) */
const playCalls = async (page: Page) =>
  (await mediaTrace(page)).split('\n').filter((l) => l.includes(' play() dur')).length;

/** The list sheet's words about the pass: how long it is, and what plays first or is left out */
async function listSummary(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Listening list' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('listitem').first()).toBeVisible();
  const words = (await sheet.locator('.caption').allInnerTexts()).join('\n');
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  return words;
}

/** Shortest wait, so a test hears a whole expression in a few seconds */
async function shortWait(page: Page): Promise<void> {
  await page.getByRole('button', { name: '5 s to think' }).click();
  await page.getByRole('menuitemradio', { name: '2 s', exact: true }).click();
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
    await expect(playButton(page)).toHaveCount(0);

    await saveMisses(page, ids.slice(0, 4));
    await page.reload();
    await expect(page.getByText('4 of 5 expressions')).toBeVisible();

    await saveMisses(page, ids.slice(4, 5));
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Your listening list' })).toBeVisible();
    // The player itself, with one sentence and Play (decision 0533)
    await expect(page.getByText('Listen and try to recall the meaning.')).toBeVisible();
    await expect(playButton(page)).toBeVisible();
    await expect(page.getByText(/of 5 expressions/)).toHaveCount(0);
    // The five missed expressions, then the seven other recorded cards of the catalog (decision 0099)
    expect(await listSummary(page)).toMatch(/^12 expressions\s· [^\n]+\n5 missed expressions play first\.$/);
  });

  test('a direct visit before then explains how Listen unlocks', async ({ learner: { page } }) => {
    await page.goto('/listen');
    await expect(
      page.getByText('You can listen once you’ve marked 5 different catalog cards “Missed it” in recent reviews.')
    ).toBeVisible();
    await expect(page.getByText('0 of 5 expressions')).toBeVisible();
    await expect(playButton(page)).toHaveCount(0);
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
      await playButton(page).click();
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
      await leaveAndReturn(page);
      await stoppedOn(page, 9);
    }
  );

  test(
    'Play keeps the screen it is on and one busy button until the sound starts, and more taps start nothing more (R502)',
    { tag: ['@regression', '@C-LISTEN-12'] },
    async ({ learner: { page } }) => {
      await openListen(page);
      // Let the phone unlock audio normally. Hold the acknowledgement of the actual recording.
      const start = await page.evaluateHandle(() => {
        const play = HTMLMediaElement.prototype.play;
        let release!: () => void;
        const held = new Promise<void>((resolve) => (release = resolve));
        const state = { starts: 0, release };
        HTMLMediaElement.prototype.play = async function () {
          if (this.duration > 1) {
            state.starts++;
            await held;
          }
          await play.call(this);
        };
        return state;
      });
      const title = page.getByRole('heading', { name: 'Your listening list' });
      await playButton(page).click();
      try {
        await expect.poll(() => start.evaluate((state) => state.starts)).toBe(1);
        await expect(page).toHaveURL(/\/listen$/);
        await expect(title).toBeVisible();
        await expect(playButton(page)).toHaveAttribute('aria-busy', 'true');
        await expect(playButton(page)).toBeFocused();
        // Impatient taps
        for (let n = 0; n < 3; n++) await playButton(page).click();
        await expect(page.getByRole('button', { name: 'Skip intro' })).toHaveCount(0);
      } finally {
        await start.evaluate((state) => state.release());
      }
      await expect(pauseButton(page)).toBeVisible();
      await expect(pauseButton(page)).toHaveAttribute('aria-busy', 'false');
      await expect(title).toBeVisible();
      expect(await start.evaluate((state) => state.starts)).toBe(1);
      await page.getByRole('button', { name: 'Skip intro' }).click();
      await expect(positionOf(page, 1)).toBeVisible();
      await leaveAndReturn(page);
      await stoppedOn(page, 1);
    }
  );

  test('a new listener has a five-second pause and can keep a two-second pause after reopening', async ({
    learner: { page }
  }) => {
    await openListen(page);
    await expect(page.getByRole('button', { name: 'Speed 1×' })).toBeVisible();
    await page.getByRole('button', { name: '5 s to think' }).click();
    const choices = page.getByRole('menuitemradio');
    await expect(choices).toHaveText(['2 s', '5 s', '10 s']);
    await expect(page.getByRole('menuitemradio', { checked: true })).toHaveText('5 s');
    await choices.first().click();
    await settingsSaved(page, { listenThink: 2 });
    await page.reload();
    await expect(page.getByRole('button', { name: '2 s to think' })).toBeVisible();
    await playButton(page).click();
    await page.getByRole('button', { name: 'Skip intro' }).click();
    await expect(page.getByText(/^Meaning in [12]\u00a0s$/)).toBeVisible();
    await expect(page.locator('.meaning')).toBeVisible();
  });

  test('plays the list hands-free: expression, a wait, the meaning, then the next @smoke @C-LISTEN-02', async ({
    learner: { page }
  }) => {
    await openListen(page);
    await shortWait(page);
    await playButton(page).click();
    await expect(page).toHaveURL(/\/listen$/);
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
    await playButton(page).click();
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

  test('the first recording holds one expression, so its sound comes soon, and the next ones six (0128)', async ({
    learner: { page }
  }) => {
    // The sizes of the recordings the player makes, without the short silence that unlocks sound on the tap
    await page.addInitScript(() => {
      const made: number[] = [];
      (window as unknown as { recordingSizes: number[] }).recordingSizes = made;
      const create = URL.createObjectURL.bind(URL);
      URL.createObjectURL = (recording: Blob) => {
        if (recording.type === 'audio/wav' && recording.size > 50_000) made.push(recording.size);
        return create(recording);
      };
    });
    await openListen(page);
    await playButton(page).click();
    const sizes = () => page.evaluate(() => (window as unknown as { recordingSizes: number[] }).recordingSizes);
    await expect.poll(async () => (await sizes()).length).toBeGreaterThan(1);
    const [first, next] = await sizes();
    expect(first! * 2).toBeLessThan(next!);
  });

  test('how long Play took to the first sound is counted, with no card or text (0128)', async ({
    learner: { page }
  }) => {
    await openListen(page);
    await playButton(page).click();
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
      await playButton(page).click();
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
      await playButton(page).click();
      await page.getByRole('button', { name: 'Skip intro' }).click();
      await expect(positionOf(page, 1)).toBeVisible();
      await page.waitForFunction(playingSelection);
      await checkEnd();

      await pauseOnPlayer(page);
      await expect(page).toHaveURL(/\/listen$/);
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
    await playButton(page).click();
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
    expect(await listSummary(page)).toMatch(/^12 expressions\s· [^\n]+$/);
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
      expect(await listSummary(page)).toMatch(/^12 expressions\s· [^\n]+\n12 missed expressions play first\.$/);
      await playButton(page).click();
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
      await playButton(page).click();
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
    await playButton(page).click();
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
    await playButton(page).click();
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
      await playButton(page).click();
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
      await expect(page).toHaveURL(/\/listen$/);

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
      await playButton(page).click();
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
    await playButton(page).click();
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

    // Settings › Listen shows the same choice.
    await page.getByRole('button', { name: 'Listening settings' }).click();
    await expect(page).toHaveURL(/\/settings\/listen$/);
    await expect(page.getByRole('heading', { name: 'Listening settings' })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Shuffle' })).toBeChecked();
    await page.getByRole('radio', { name: 'Hardest first' }).click();
    await settingsSaved(page, { listenShuffle: false });
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(shuffle).toHaveAttribute('aria-pressed', 'false');
    await stoppedOn(page, 2, shuffled[1]!);
  });

  test('Shuffle on the last missed expression says there is nothing left to shuffle', async ({
    learner: { page },
    checkEnd
  }) => {
    await openListen(page);
    await playButton(page).click();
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

  test('leaving stops the list, and Listen opens again where it stopped, in silence, until Play @C-LISTEN-04 @C-LISTEN-12', async ({
    learner: { page }
  }) => {
    await openListen(page);
    await playButton(page).click();
    await page.getByRole('button', { name: 'Skip intro' }).click();
    await page.getByRole('button', { name: 'Next expression' }).click();
    await expect(positionOf(page, 2)).toBeVisible();
    const playing = (await page.locator('.hero').textContent())!.trim();
    await page.waitForFunction(playingSelection);
    await openTab(page, 'Study');
    await page.waitForSelector('article.card');
    expect(await page.evaluate(playingSelection), 'still playing in Study').toBe('');
    const asked = await playCalls(page);
    await openTab(page, 'Listen');
    await stoppedOn(page, 2, playing);
    // Nothing plays, counts down or moves on by itself
    await wait(1500);
    await stoppedOn(page, 2, playing);
    await expect(page.getByText(/^Meaning in/)).toHaveCount(0);
    expect(await playCalls(page), 'sound asked for before Play').toBe(asked);
    await playButton(page).click();
    await expect(pauseButton(page)).toBeVisible();
    await expect(positionOf(page, 2)).toBeVisible();
    await expect(page.locator('.hero')).toHaveText(playing);
    await expect(page.getByText('You stopped here.')).toHaveCount(0);
  });

  test(
    'the choices are in Settings, and the list keeps its position after a change there (R216)',
    { tag: ['@regression', '@C-LISTEN-12'] },
    async ({ learner: { page } }) => {
      await openListen(page);
      await playButton(page).click();
      await page.getByRole('button', { name: 'Skip intro' }).click();
      await expect(positionOf(page, 1)).toBeVisible();
      await page.waitForFunction(playingSelection);
      await expect(page.getByRole('radiogroup')).toHaveCount(0);
      // The icon in the top bar opens the choices in Settings, and stops the sound on the way
      await page.getByRole('button', { name: 'Listening settings' }).click();
      await expect(page).toHaveURL(/\/settings\/listen$/);
      await expect(page.getByRole('heading', { name: 'Listening settings' })).toBeVisible();
      expect(await page.evaluate(playingSelection), 'still playing in Settings').toBe('');
      const asked = await playCalls(page);
      await page.getByRole('radio', { name: '10 s', exact: true }).click();
      await settingsSaved(page, { listenThink: 10 });
      await page.getByRole('button', { name: 'Back', exact: true }).click();
      await expect(page).toHaveURL(/\/listen$/);
      await stoppedOn(page, 1);
      await expect(page.getByRole('button', { name: '10 s to think' })).toBeVisible();
      await screenSettled(page);
      expect(await playCalls(page), 'sound asked for before Play').toBe(asked);
      await playButton(page).click();
      await expect(pauseButton(page)).toBeVisible();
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
      await expect(playButton(page)).toBeEnabled();
      await expect(status).toHaveCount(0);

      // Once a pass has played, the player's own frame waits, and says so only when the wait is long enough to notice
      await settingsSaved(page, { listenIntroHeard: false });
      await playButton(page).click();
      await settingsSaved(page, { listenStarted: true });
      await page.reload();
      await page.waitForSelector('body[data-waiting-for-index]');
      await expect(playButton(page)).toBeDisabled();
      await expect(status).toBeVisible({ timeout: 3000 });
      await page.evaluate(() => window.dispatchEvent(new Event('release-index')));
      await expect(playButton(page)).toBeEnabled();
      await expect(status).toHaveCount(0);
    }
  );

  test(
    'a refused restart keeps the saved expression until playback begins (R179)',
    { tag: ['@regression', '@C-LISTEN-04'] },
    async ({ learner: { page } }) => {
      await openListen(page);
      await playButton(page).click();
      await page.getByRole('button', { name: 'Skip intro' }).click();
      await expect(positionOf(page, 1)).toBeVisible();
      for (let n = 2; n <= 5; n++) {
        await page.getByRole('button', { name: 'Next expression' }).click();
        await expect(positionOf(page, n)).toBeVisible();
      }
      // The position can come before the sound: the place to keep is one that was heard (0258)
      await page.waitForFunction(playingSelection);
      await leaveAndReturn(page);
      await stoppedOn(page, 5);
      await page.evaluate(() => {
        HTMLMediaElement.prototype.play = async () => {
          throw new DOMException('Blocked', 'NotAllowedError');
        };
      });
      await page.getByRole('button', { name: 'Start from the beginning' }).click();
      await expect(page.getByText('Tap Play to continue.')).toBeVisible();
      await leaveAndReturn(page);
      await stoppedOn(page, 5);
      await page.reload();
      await stoppedOn(page, 5);
      await page.getByRole('button', { name: 'Start from the beginning' }).click();
      await page.getByRole('button', { name: 'Skip intro' }).click();
      await expect(positionOf(page, 1)).toBeVisible();
      await page.waitForFunction(playingSelection);
      await page.goto('/listen');
      await stoppedOn(page, 1);
    }
  );

  test('Start from the beginning plays the list again from the hardest', async ({ learner: { page } }) => {
    await openListen(page);
    await playButton(page).click();
    await page.getByRole('button', { name: 'Skip intro' }).click();
    await expect(positionOf(page, 1)).toBeVisible();
    const first = (await page.locator('.hero').textContent())!.trim();
    await page.getByRole('button', { name: 'Next expression' }).click();
    await page.getByRole('button', { name: 'Next expression' }).click();
    await expect(positionOf(page, 3)).toBeVisible();
    await leaveAndReturn(page);
    await stoppedOn(page, 3);

    // Safari on iPhone does not focus a button that was tapped: stop that here, and a tap draws no ring on Play
    await page.reload();
    await stoppedOn(page, 3);
    await page.evaluate(() => document.addEventListener('mousedown', (e) => e.preventDefault(), true));
    await page.getByRole('button', { name: 'Start from the beginning' }).tap();
    await expect(page).toHaveURL(/\/listen$/);
    await page.getByRole('button', { name: 'Skip intro' }).tap();
    await expect(positionOf(page, 1)).toBeVisible();
    await expect(page.locator('.hero')).toHaveText(first);
    await expect(page.locator('.transport :focus-visible')).toHaveCount(0);
    // Counted (decision 0064): two passes started by the learner.
    await expect.poll(() => localCount(page, 'listen.started')).toBe(2);

    // From a keyboard, the button that goes away leaves the focus on Play and Pause
    await page.getByRole('button', { name: 'Next expression' }).click();
    await expect(positionOf(page, 2)).toBeVisible();
    await page.waitForFunction(playingSelection);
    await leaveAndReturn(page);
    await stoppedOn(page, 2);
    await page.getByRole('button', { name: 'Start from the beginning' }).focus();
    await page.keyboard.press('Enter');
    await expect(pauseButton(page)).toBeFocused();
  });

  test(
    'expressions missed since then come right after the one it stopped on, the harder first, and the place is kept (R495)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      const ids = await openListen(page);
      await playButton(page).click();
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
      await stoppedOn(page, 2, playing);
      await playButton(page).click();
      await expect(pauseButton(page)).toBeVisible();
      await expect(positionOf(page, 2)).toBeVisible();
      await expect(page.locator('.hero')).toHaveText(playing);
      await page.getByRole('button', { name: 'Listening list' }).click();
      const rows = page.getByRole('dialog').getByRole('listitem');
      const terms = await cardTerms(page, await inListenOrder(page, more));
      for (const [k, term] of terms.entries()) await expect(rows.nth(2 + k)).toContainText(term);
    }
  );
});

test.describe('silent until Play', () => {
  test('opening, reopening and the network coming back never play, count or move the pass on @smoke @C-LISTEN-12', async ({
    learner: { page },
    context
  }) => {
    await offlineReady(page);
    await openListen(page);
    await expect(playButton(page)).toBeEnabled();
    const silent = async (when: string) => {
      await wait(1200);
      await expect(playButton(page), when).toBeEnabled();
      await expect(page.getByText('Listen and try to recall the meaning.'), when).toBeVisible();
      await expect(page.getByText(/^Meaning in/), when).toHaveCount(0);
      expect(await playCalls(page), when).toBe(0);
    };
    await silent('opened by its tab');
    await leaveAndReturn(page);
    await silent('opened again');
    await context.setOffline(true);
    await context.setOffline(false);
    await silent('back online');
    // The address the player had before decision 0533, as an open app or a Back may still have it
    await page.goto('/listen/player');
    await silent('opened at its address');
    await expect(page.getByRole('link', { name: 'Listen' })).toHaveAttribute('aria-current', 'page');

    // Nothing says that Listen has played: no first listening, no place, no count
    const db = await userDb(page);
    const meta = await page.evaluate(async (name) => {
      const open = indexedDB.open(name);
      await new Promise((done) => (open.onsuccess = done));
      const store = open.result.transaction('meta').objectStore('meta');
      const read = (key: string) =>
        new Promise<unknown>((done) => {
          const r = store.get(key);
          r.onsuccess = () => done(r.result);
        });
      const [place, saved] = await Promise.all([read('listenPass'), read('settings')]);
      open.result.close();
      return { place, started: (saved as { listenStarted?: boolean } | undefined)?.listenStarted ?? false };
    }, db);
    expect(meta).toEqual({ place: undefined, started: false });
    for (const counter of ['listen.started', 'listen.resumed', 'listen.playMs'])
      expect(await localCount(page, counter), counter).toBe(0);
  });

  test('before Play, Next, Previous and the list choose where it starts, in silence', async ({ learner: { page } }) => {
    await openListen(page);
    await expect(page.getByRole('button', { name: 'Previous expression' })).toBeDisabled();
    await page.getByRole('button', { name: 'Next expression' }).click();
    await expect(positionOf(page, 1)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Previous expression' })).toBeDisabled();
    await page.getByRole('button', { name: 'Next expression' }).click();
    await expect(positionOf(page, 2)).toBeVisible();
    await page.getByRole('button', { name: 'Listening list' }).click();
    await page.getByRole('dialog').getByRole('listitem').nth(11).getByRole('button').click();
    await expect(positionOf(page, 12)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next expression' })).toBeDisabled();
    await page.getByRole('button', { name: 'Previous expression' }).click();
    await expect(positionOf(page, 11)).toBeVisible();
    await expect(page.getByText('You stopped here.')).toHaveCount(0);
    expect(await playCalls(page)).toBe(0);
    // Left without Play, the pass has not begun
    await leaveAndReturn(page);
    await expect(page.getByText('Listen and try to recall the meaning.')).toBeVisible();
    await page.getByRole('button', { name: 'Next expression' }).click();
    await page.getByRole('button', { name: 'Next expression' }).click();
    const chosen = (await page.locator('.hero').textContent())!.trim();
    await playButton(page).click();
    await page.waitForFunction(playingSelection);
    await expect(positionOf(page, 2)).toBeVisible();
    await expect(page.locator('.hero')).toHaveText(chosen);
  });

  test('leaving before the first sound cancels it: nothing plays later and the place stays @C-LISTEN-12', async ({
    learner: { page }
  }) => {
    await openListen(page);
    // Hold the recordings the first sound needs, so the tap finds them still on their way
    await page.addInitScript(() => {
      const original = window.fetch;
      window.fetch = async (input, ...args) => {
        if (/\/audio\//.test(String(input)))
          await new Promise<void>((done) => window.addEventListener('release-audio', () => done(), { once: true }));
        return original(input, ...args);
      };
    });
    await page.goto('/listen');
    await playButton(page).click();
    await expect(playButton(page)).toHaveAttribute('aria-busy', 'true');
    await expect(page.locator('.controls').getByText('Preparing audio…')).toBeVisible();
    await openTab(page, 'Study');
    await page.waitForSelector('article.card');
    const asked = await playCalls(page);
    await page.evaluate(() => window.dispatchEvent(new Event('release-audio')));
    await wait(1500);
    expect(await playCalls(page), 'sound asked for after leaving').toBe(asked);
    expect(await page.evaluate(playingSelection)).toBe('');
    expect(await localCount(page, 'listen.started')).toBe(0);
  });

  test('with no connection the player says what it needs, and once back online waits for Play @C-LISTEN-09 @C-LISTEN-12', async ({
    learner: { page },
    context
  }) => {
    await offlineReady(page);
    await openListen(page);
    await playButton(page).click();
    await page.getByRole('button', { name: 'Skip intro' }).click();
    await expect(positionOf(page, 1)).toBeVisible();
    await page.waitForFunction(playingSelection);
    await page.goto('/');
    await page.waitForSelector('article.card');
    // The phone let go of the recordings meanwhile
    await context.setOffline(true);
    await page.evaluate(async () => {
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        for (const kept of await cache.keys())
          if (new URL(kept.url).pathname.includes('/audio/')) await cache.delete(kept);
      }
    });
    await openTab(page, 'Listen');
    await expect(positionOf(page, 1)).toBeVisible();
    await expect(page.getByRole('alert')).toContainText('Your list needs a connection.');
    // Play tries, says so again and stays ready for another try
    await playButton(page).click();
    await expect(page.getByRole('alert')).toContainText('Your list needs a connection.');
    await expect(playButton(page)).toHaveAttribute('aria-busy', 'false');
    const asked = await playCalls(page);
    await context.setOffline(false);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await stoppedOn(page, 1);
    await wait(1000);
    expect(await playCalls(page), 'sound asked for before Play').toBe(asked);
    await playButton(page).click();
    await page.waitForFunction(playingSelection);
    await expect(positionOf(page, 1)).toBeVisible();
  });

  test('leaving keeps the expression on the screen until it is gone', async ({ learner: { page } }) => {
    await openListen(page);
    await playButton(page).click();
    await page.getByRole('button', { name: 'Skip intro' }).click();
    await expect(positionOf(page, 1)).toBeVisible();
    await page.waitForFunction(playingSelection);
    const term = (await page.locator('.hero').textContent())!.trim();
    const seen = await page.evaluateHandle(() => {
      const shown = new Set<string>();
      const now = document.querySelector('.now')!;
      const frame = () => {
        if (!now.isConnected) return;
        shown.add(now.querySelector('h1, h2, .hero')?.textContent?.trim() ?? 'nothing');
        requestAnimationFrame(frame);
      };
      frame();
      return shown;
    });
    // The settings slide over it
    await page.getByRole('button', { name: 'Listening settings' }).click();
    await expect(page.getByRole('heading', { name: 'Listening settings' })).toBeVisible();
    await screenSettled(page);
    expect(await seen.evaluate((shown) => [...shown])).toEqual([term]);
  });
});

test.describe('Play when opened', () => {
  async function turnOn(page: Page) {
    await page.goto('/settings/listen');
    const choice = page.getByRole('switch', { name: 'Play when opened' });
    await expect(choice).not.toBeChecked();
    await choice.click();
    await settingsSaved(page, { listenAutoPlay: true });
    await page.goto('/');
    await page.waitForSelector('article.card');
  }

  test('a tap on Listen’s tab plays from where it stopped, once; nothing else does @C-LISTEN-13', async ({
    learner: { page }
  }) => {
    await turnOn(page);
    await openListen(page);
    // The first time, from the introduction
    await expect(page.getByRole('button', { name: 'Skip intro' })).toBeVisible();
    await page.waitForFunction(playingSelection);
    await page.getByRole('button', { name: 'Skip intro' }).click();
    await page.getByRole('button', { name: 'Next expression' }).click();
    await expect(positionOf(page, 2)).toBeVisible();
    await page.waitForFunction(playingSelection);
    const term = (await page.locator('.hero').textContent())!.trim();

    // Back from Listen's settings: silence
    await page.getByRole('button', { name: 'Listening settings' }).click();
    await expect(page).toHaveURL(/\/settings\/listen$/);
    let asked = await playCalls(page);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await stoppedOn(page, 2, term);
    await wait(1200);
    expect(await playCalls(page), 'played by Back').toBe(asked);

    // The app opened again on Listen by itself: silence, until a tap on the tab
    await page.reload();
    await stoppedOn(page, 2, term);
    await wait(1200);
    expect(await playCalls(page), 'played by opening the app').toBe(0);
    await page.getByRole('link', { name: 'Listen' }).click();
    await page.waitForFunction(playingSelection);
    await expect(positionOf(page, 2)).toBeVisible();

    // Paused by the learner, the tab leaves it paused
    await pauseButton(page).click();
    asked = await playCalls(page);
    await page.getByRole('link', { name: 'Listen' }).click();
    await wait(800);
    await expect(playButton(page)).toBeVisible();
    expect(await playCalls(page), 'played after Pause').toBe(asked);

    // From another tab: one tap, one start
    await openTab(page, 'Library');
    await openTab(page, 'Listen');
    await page.waitForFunction(playingSelection);
    await expect(positionOf(page, 2)).toBeVisible();
    await expect(page.locator('.hero')).toHaveText(term);
    await expect.poll(() => localCount(page, 'listen.started')).toBe(1);
    await expect.poll(() => localCount(page, 'listen.resumed')).toBe(2);
  });

  test('a phone that refuses the sound leaves it paused and says to tap Play @C-LISTEN-13', async ({
    learner: { page }
  }) => {
    await turnOn(page);
    await page.addInitScript(() => {
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = async function () {
        if (!navigator.userActivation.isActive || (window as { fluentRefuse?: boolean }).fluentRefuse !== false)
          throw new DOMException('Blocked', 'NotAllowedError');
        return play.call(this);
      };
    });
    await openListen(page);
    await expect(page.getByText('Tap Play to continue.')).toBeVisible();
    expect(await localCount(page, 'listen.started')).toBe(0);
    await page.evaluate(() => ((window as { fluentRefuse?: boolean }).fluentRefuse = false));
    await playButton(page).click();
    await page.waitForFunction(playingSelection);
    await expect(page.getByText('Tap Play to continue.')).toHaveCount(0);
    await expect.poll(() => localCount(page, 'listen.started')).toBe(1);
  });

  test('a tap on another tab before Listen opens keeps it silent, and a locked list never plays @C-LISTEN-13', async ({
    learner: { page }
  }) => {
    await turnOn(page);
    // Locked: the tap explains, and unlocking later does not play by itself
    await openTab(page, 'Listen');
    await expect(page.getByText('0 of 5 expressions')).toBeVisible();
    await saveMisses(page, (await recordedCards(page)).slice(0, 5));
    await page.reload();
    await expect(playButton(page)).toBeEnabled();
    await wait(1000);
    expect(await playCalls(page)).toBe(0);
    await openTab(page, 'Study');
    await page.waitForSelector('article.card');
    await page.evaluate(() => {
      const tab = (path: string) => document.querySelector<HTMLElement>(`nav.tabs a[href="${path}"]`)!;
      tab('/listen').click();
      tab('/library').click();
    });
    await expect(page).toHaveURL(/\/library$/);
    await wait(1200);
    await expect(page).toHaveURL(/\/library$/);
    expect(await page.evaluate(playingSelection)).toBe('');
    // Arriving later by Back is not the tap
    await page.goto('/listen');
    await expect(playButton(page)).toBeEnabled();
    await wait(1000);
    expect(await playCalls(page)).toBe(0);
  });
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
      await page.getByRole('button', { name: 'Lire', exact: true }).click();
      await page.getByRole('button', { name: 'Passer l’introduction' }).click();
      await page.getByRole('button', { name: 'Pause', exact: true }).click();
      await settingsSaved(page, { interface: 'fr', explanations: 'fr' });
      await context.setOffline(true);
      try {
        await page.goto('/listen');
        await english.click();
        await expect(page.getByText('Vous en étiez là.')).toBeVisible();
        await page.getByRole('button', { name: 'Lire', exact: true }).click();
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
    await expect(playButton(page)).toBeEnabled();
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

  test('a missed expression without its meaning recorded is left out, and the list says so', async ({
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
    await expect(playButton(page)).toBeEnabled();
    expect(await listSummary(page)).toMatch(
      /^11 expressions\s· [^\n]+\n5 missed expressions play first\.\n1 missed expression has no recording yet and is left out\.$/
    );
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
    await page.locator('.transport .main:enabled').waitFor();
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
        await page.locator('.transport .main').click();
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
      // Still locked, on a screen so short that how Listen unlocks continues below Go to Study: the last visible line
      // fades and the buttons' area shows its edge, which still shows where the cut falls between two blocks and the
      // fade has nothing to fade
      await page.setViewportSize({ width: 320, height: 420 });
      await page.goto('/listen');
      await page.locator('.foot .btn-primary').waitFor();
      await expect.poll(() => fadesAtEnd(page)).toBe(true);
      await expect.poll(() => footShowsEdge(page)).toBe(true);
      await page.setViewportSize({ width: 430, height: 932 });
      await expect.poll(() => fadesAtEnd(page)).toBe(false);
      await expect.poll(() => footShowsEdge(page)).toBe(false);
      await listenWithMisses(page);

      // On a small phone the introduction fits, and only the space under Skip intro runs past the edge: no fade
      await page.setViewportSize({ width: 320, height: 568 });
      await page.locator('.transport .main').click();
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
      await playButton(page).click();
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
      await playButton(page).click();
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
      await playButton(page).click();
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
      await playButton(page).click();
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
      await playButton(page).click();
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
    await playButton(page).click();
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
    await expect(playButton(page)).toBeEnabled({ timeout: 15_000 });
    // The player is ready: nothing plays until the learner taps Play
    await wait(1000);
    expect(await playCalls(page), 'sound asked for before Play').toBe(0);
    await expect(page.getByText('Listen and try to recall the meaning.')).toBeVisible();
  });

  test(
    'when the browser wrongly says it is offline, Listen still gets a list that is not on the phone, and plays it (R607)',
    { tag: ['@regression', '@C-LISTEN-09'] },
    async ({ learner: { page } }) => {
      await saveMisses(page, (await recordedCards(page)).slice(0, 5));
      await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'onLine', { get: () => false }));
      await page.reload();
      await page.waitForSelector('article.card');
      await openTab(page, 'Listen');
      await expect(playButton(page)).toBeEnabled({ timeout: 20_000 });
      await playButton(page).click();
      await page.getByRole('button', { name: 'Skip intro' }).click();
      await expect(positionOf(page, 1)).toBeVisible();
    }
  );

  test('a list played once resumes with no network, after the app was closed @C-LISTEN-04', async ({
    learner: { page },
    context
  }) => {
    await offlineReady(page);
    await openListen(page);
    await playButton(page).click();
    await page.getByRole('button', { name: 'Skip intro' }).click();
    await page.getByRole('button', { name: 'Next expression' }).click();
    await expect(positionOf(page, 2)).toBeVisible();
    await page.getByRole('button', { name: 'Pause', exact: true }).click();

    // Opened again from the Home Screen, with no network.
    await context.setOffline(true);
    await page.goto('/');
    await page.waitForSelector('article.card .hero', { timeout: 15_000 });
    await openTab(page, 'Listen');
    await stoppedOn(page, 2);
    await playButton(page).click();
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
    await playButton(page).click();
    await page.getByRole('button', { name: 'Skip intro' }).click();
    await page.getByRole('button', { name: 'Hear meaning now' }).click({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Next expression' }).click();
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
  'the list never promises hardest first when Shuffle is on (R344)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await openListen(page);
    const shuffle = page.getByRole('button', { name: 'Shuffle missed expressions' });
    await shuffle.click();
    await settingsSaved(page, { listenShuffle: true });
    await expect(shuffle).toHaveAttribute('aria-pressed', 'true');
    // Nothing has played yet, so there is no order to explain
    await expect(page.locator('.controls [role=status]')).toHaveText('');
    const intro = page.locator('.screen .lead');
    await expect(intro).toHaveText('Listen and try to recall the meaning.');
    const summary = await listSummary(page);
    expect(summary).not.toMatch(/hardest first|whole catalog/i);
    expect(summary).toContain('5 missed expressions play first.');
    await page.reload();
    await expect(shuffle).toHaveAttribute('aria-pressed', 'true');
    expect(await listSummary(page)).toBe(summary);
  }
);

test(
  'Play, its neighbours and both choices fit above the tabs on a 390 point phone (R345)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await useInterface(page, 'Português', 'pt-BR');
    await saveMisses(page, (await recordedCards(page)).slice(0, 10));
    await page.goto('/listen');
    await expect(page.getByRole('button', { name: 'Reproduzir', exact: true })).toBeEnabled();
    await screenSettled(page);
    const card = (await page.locator('.now').boundingBox())!;
    const tabs = (await page.locator('nav.tabs').boundingBox())!;
    for (const button of await page.locator('.controls button').all()) {
      await expect.soft(button).toBeInViewport({ ratio: 1 });
      const box = (await button.boundingBox())!;
      const name = await button.getAttribute('aria-label');
      expect.soft(box.y, name!).toBeGreaterThanOrEqual(card.y + card.height);
      expect.soft(box.y + box.height, name!).toBeLessThanOrEqual(tabs.y);
    }
    await expect(page.locator('.controls button')).toHaveCount(5);
    // All four choices, one of each chosen, are one tap away
    await page.getByRole('button', { name: 'Ajustes de Ouvir' }).click();
    for (const name of ['Tempo para pensar', 'Velocidade', 'Orientação', 'Para rever'])
      await expect(
        page.getByRole('radiogroup', { name, exact: true }).getByRole('radio', { checked: true })
      ).toHaveCount(1);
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
    let heading = page.getByRole('heading', { name: 'Escuchar', exact: true });
    const overhang = () =>
      heading.evaluate((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        return r.getBoundingClientRect().width - el.getBoundingClientRect().width;
      });
    expect(await overhang(), 'while reading the index').toBeLessThanOrEqual(1);
    await page.evaluate(() => window.dispatchEvent(new Event('release-index')));
    // The player has no title of its own: its list's name takes the place
    heading = page.getByRole('heading', { name: 'Tu lista para escuchar', exact: true });
    await expect(page.locator('.transport')).toBeVisible();
    await settled(page);
    expect(await overhang(), 'on the player').toBeLessThanOrEqual(1);
  }
);

test(
  'Next keeps the previous recording available until the new one has loaded (R347)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await openListen(page);
    await playButton(page).click();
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
    await openTab(page, 'Study');
    await expect.poll(() => interrupted.jsonValue()).toEqual(expect.arrayContaining(['waiting', 'released']));
  }
);

test(
  'Play starts on the screen it is on, with no other code to wait for and no loading screen (R510)',
  { tag: ['@regression', '@C-LISTEN-12'] },
  async ({ learner: { page } }) => {
    await openListen(page);
    await expect(playButton(page)).toBeEnabled();
    await screenSettled(page);
    // Every screen on show from the tap on: a second one sliding in, or one still loading, would be counted
    const seen = await page.evaluateHandle(() => {
      const state = { layers: 1, loading: 0 };
      const frame = () => {
        state.layers = Math.max(state.layers, document.querySelectorAll('.stack > .layer').length);
        if (document.querySelector('.stack')!.textContent!.includes('Loading')) state.loading++;
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
      return state;
    });
    const code: string[] = [];
    page.on('request', (r) => r.resourceType() === 'script' && code.push(r.url()));
    await playButton(page).click();
    await page.waitForFunction(playingSelection);
    await expect(page.locator('.layer .now')).toBeVisible();
    expect(await seen.jsonValue()).toEqual({ layers: 1, loading: 0 });
    expect(code, 'code fetched after Play').toEqual([]);
  }
);
