/**
 * Audio (decisions 0005, 0006): the phone's own voice until a recording exists, speeds with the pitch kept,
 * and recorded clips served from the verified cache with byte ranges, offline. The recorded-clip tests need
 * a release with audio: the browser tests publish short test recordings for twelve cards (tools/audio/fixture-recordings.mjs).
 */
import type { Page } from '@playwright/test';
import { completedLibrary } from '../perf/library-download.ts';
import {
  cardAtRest,
  accountRecords,
  addExpression,
  heroText,
  keepLibraryForDownload,
  todaysPlan,
  offlineReady,
  openTab,
  planOnly,
  settingsSaved,
  settled,
  showMeaning,
  signIn,
  turnOnTranslationAssistance,
  uniqueEmail,
  useInterface,
  wait,
  WHOLE_IPHONE_15
} from '../support/fluent.ts';
import type { localNetwork } from '../support/local-network.ts';
import { expect, test } from './fixtures.ts';

type LocalNetwork = Awaited<ReturnType<typeof localNetwork>>;

interface Spoken {
  text: string;
  lang: string;
  rate: number;
  voice: string | undefined;
}

interface Sounds {
  __asked: string[];
  __said: Spoken[];
  voices: { name: string; lang: string; localService: boolean }[];
}

/** A phone with a known voice list. Keep real media playback and log the silence that unlocks it only on request. */
async function recordPlays(page: Page, { installed = true, unlock = false } = {}): Promise<void> {
  await page.context().addInitScript(
    ({ installed, unlock }) => {
      const asked: string[] = [];
      const said: Spoken[] = [];
      const voices = [{ name: 'Remote', lang: 'en-US', localService: false }];
      if (installed) voices.push({ name: 'Installed', lang: 'en_US', localService: true });
      Object.assign(window, { __asked: asked, __said: said, voices });
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        if (!this.src.startsWith('blob:')) asked.push(this.src);
        else if (unlock) asked.push('unlock');
        return play.call(this);
      };
      Object.defineProperty(window, 'SpeechSynthesisUtterance', {
        value: class {
          text: string;
          constructor(text: string) {
            this.text = text;
          }
        }
      });
      Object.defineProperty(window, 'speechSynthesis', {
        value: Object.assign(new EventTarget(), {
          getVoices: () => voices,
          cancel() {},
          speak(u: SpeechSynthesisUtterance) {
            if (u.text) asked.push(`say:${u.text}`);
            said.push({ text: u.text, lang: u.lang, rate: Math.round(u.rate * 100) / 100, voice: u.voice?.name });
            setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 50);
          }
        })
      });
    },
    { installed, unlock }
  );
}

const said = (page: Page) => page.evaluate(() => (window as unknown as Sounds).__said);
const requests = (page: Page) => page.evaluate(() => (window as unknown as Sounds).__asked);
const asked = async (page: Page) => (await requests(page)).length;

async function audioIndex(page: Page): Promise<Record<string, Record<string, [string, string, number]>>> {
  return page.evaluate(async () => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="fluent-release-manifest"]')!.content;
    const manifest = await (await fetch(meta)).json();
    return (await (await fetch(manifest.content.audioIndex)).json()).clips;
  });
}

/** The catalog ID of the card whose expression is on screen */
async function cardIdOf(page: Page, term: string): Promise<string> {
  return page.evaluate(async (t) => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="fluent-release-manifest"]')!.content;
    const manifest = await (await fetch(meta)).json();
    const catalog = await (await fetch(manifest.content.catalog)).json();
    const plain = (s: string) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...').trim();
    return (catalog.cards as { i: string; t: string }[]).find((c) => plain(c.t) === plain(t))?.i ?? '';
  }, term);
}

// Hyphens made nonbreaking for display (0159) stay ordinary hyphens in the catalog and in speech.
const spokenText = (text: string) => text.trim().replaceAll('‑', '-');

test.describe('the phone’s own voice', () => {
  test('reads the expression, meaning and example in US English at the chosen speed', async ({ learner: { page } }) => {
    const clips = await audioIndex(page);
    const term = spokenText((await page.locator('article.card .hero').textContent())!);
    expect(clips[await cardIdOf(page, term)] ?? {}, 'the first card of the test release has no recordings').toEqual({});
    await recordPlays(page);
    await page.reload();
    await page.waitForSelector('article.card .hero');
    await page.getByRole('button', { name: 'Play pronunciation' }).click();
    await expect
      .poll(async () => (await said(page)).at(-1))
      .toEqual({ text: term, lang: 'en-US', rate: 0.95, voice: 'Installed' });
    await showMeaning(page);
    const meaning = spokenText((await page.locator('article.card .meaning').textContent())!);
    await page.getByRole('button', { name: 'Play meaning' }).click();
    await expect.poll(async () => (await said(page)).at(-1)?.text).toBe(meaning);
    const example = spokenText((await page.locator('article.card .example').textContent())!);
    await page.getByRole('button', { name: 'Play example' }).click();
    await expect.poll(async () => (await said(page)).at(-1)?.text).toBe(example);

    await page.goto('/settings/pronunciation');
    await page.getByRole('radio', { name: '0.5×' }).click();
    await settingsSaved(page, { speed: 0.5 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Play pronunciation' }).click();
    await expect.poll(async () => (await said(page)).at(-1)?.rate).toBe(0.52);
  });
});

test.describe('Play automatically (decision 0059)', () => {
  const expressionSwitch = (page: Page) => page.getByRole('switch', { name: 'Expression on the front' });
  const meaningSwitch = (page: Page) => page.getByRole('switch', { name: 'Meaning on the back' });

  test('is off at first; on, the expression plays once as a card arrives and the meaning once as its back first shows @C-STUDY-19', async ({
    learner: { page }
  }) => {
    await recordPlays(page);
    await page.reload();
    await page.waitForSelector('article.card .hero');
    await showMeaning(page);
    await page.waitForTimeout(500);
    expect(await asked(page), 'nothing plays on its own until the learner asks').toBe(0);

    await page.goto('/settings/pronunciation');
    await expect(expressionSwitch(page)).toHaveAttribute('aria-checked', 'false');
    await expect(meaningSwitch(page)).toHaveAttribute('aria-checked', 'false');
    await expressionSwitch(page).click();
    await meaningSwitch(page).click();
    await settingsSaved(page, { autoPlayExpression: true, autoPlayMeaning: true });
    await page.goto('/');
    await page.waitForSelector('article.card .hero');
    await expect.poll(() => asked(page), 'the expression, as the card arrives').toBe(1);
    await showMeaning(page);
    await expect.poll(() => asked(page), 'the meaning, as the back first shows').toBe(2);
    // Back to the front and over again: nothing plays a second time
    await cardAtRest(page);
    await page.locator('article.card .meaning').click();
    await expect(page.locator('article.card')).toHaveAttribute('data-face', 'question');
    await showMeaning(page);
    await page.waitForTimeout(500);
    expect(await asked(page)).toBe(2);
    await cardAtRest(page);
    await page.keyboard.press('2');
    await expect.poll(() => asked(page), 'the next card’s expression').toBe(3);
    await cardAtRest(page);
    await page.keyboard.press('z');
    await expect(page.locator('article.card .meaning')).toBeVisible();
    await page.waitForTimeout(500);
    expect(await asked(page), 'a card brought back by Undo was heard already').toBe(3);
    await expect(page.getByRole('button', { name: 'Play meaning' }), 'the play buttons stay').toBeVisible();
  });

  test(
    'the first tap anywhere in the app, not only on the card, lets the phone play the first card’s expression (R137)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await page.goto('/settings/pronunciation');
      await expressionSwitch(page).click();
      await meaningSwitch(page).click();
      await settingsSaved(page, { autoPlayExpression: true, autoPlayMeaning: true });
      await recordPlays(page, { unlock: true });
      await page.goto('/settings/pronunciation');
      await expect(expressionSwitch(page)).toHaveAttribute('aria-checked', 'true');
      await page.getByRole('link', { name: 'Study' }).click();
      await page.waitForSelector('article.card .hero');
      await expect.poll(() => asked(page)).toBeGreaterThanOrEqual(2);
      const log = await requests(page);
      expect(log[0], 'silence first, played inside the tap on Study’s tab').toBe('unlock');
      expect(log[1], 'then the expression of the first card').toMatch(/\/audio\/|^say:/);
    }
  );

  test('each switch works on its own: with only the meaning on, the card stays quiet until it turns over', async ({
    learner: { page }
  }) => {
    await page.goto('/settings/pronunciation');
    await meaningSwitch(page).click();
    await settingsSaved(page, { autoPlayExpression: false, autoPlayMeaning: true });
    await recordPlays(page);
    await page.goto('/');
    await page.waitForSelector('article.card .hero');
    await page.waitForTimeout(500);
    expect(await asked(page)).toBe(0);
    await showMeaning(page);
    await expect.poll(() => asked(page)).toBe(1);
  });
});

test.describe('dragging from a card button', () => {
  test.use({ viewport: WHOLE_IPHONE_15 });

  for (const [selector, way, dx, dy, result, grade] of [
    ['.audio .play', 'up', 0, -148, 'Mastered', 4],
    ['.original .mini', 'left', -152, 0, 'Missed it', 1],
    ['.rating-left', 'right', 152, 0, 'Knew it', 3],
    ['.slot-up', 'down', 0, 130, 'Hide card', 0]
  ] as const) {
    test(
      `hold ${selector} and drag ${way} to ${result} without pressing the button (R469)`,
      { tag: '@regression' },
      async ({ page, browserName }) => {
        await recordPlays(page);
        await signIn(page, uniqueEmail('hold'));
        await recordedPair(page);
        if (way === 'left') await showMeaning(page);
        const card = page.locator('article.card');
        await expect(card).not.toHaveClass(/text-scrolls/);
        const term = await heroText(page);
        const start = (await card.boundingBox())!;
        const box = (await card.locator(selector).first().boundingBox())!;
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        const plays = await asked(page);
        const grades = async () => (await accountRecords<{ grade: number }>(page, 'reviews')).map((r) => r.grade);
        const cdp = browserName === 'chromium' ? await page.context().newCDPSession(page) : null;
        if (cdp) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
        else {
          await page.mouse.move(x, y);
          await page.mouse.down();
        }
        await wait(650);
        expect(await asked(page)).toBe(plays);
        for (let step = 1; step <= 10; step++) {
          const point = { x: x + (dx * step) / 10, y: y + (dy * step) / 10 };
          if (cdp) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point] });
          else await page.mouse.move(point.x, point.y);
          await wait(16);
        }
        await expect(card).toHaveAttribute('data-swipe', way, { timeout: 2000 });
        await expect(card).toHaveAttribute('data-armed', 'true');
        const moved = (await card.boundingBox())!;
        const travel = dx ? moved.x - start.x : moved.y - start.y;
        expect(travel * Math.sign(dx || dy), 'the card follows the held button before release').toBeGreaterThan(20);
        expect(await grades()).toEqual([]);
        await expect(page.locator('dialog[open]')).toHaveCount(0);
        if (cdp) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        else await page.mouse.up();
        if (grade) {
          await expect(page.locator('.toast')).toContainText(result);
          expect(await grades()).toEqual([grade]);
          await cardAtRest(page);
          await page.keyboard.press('z');
          await expect(card.locator('.hero')).toHaveText(term);
        } else {
          await page.locator('dialog[open]').getByRole('button', { name: 'Cancel' }).click();
        }
        await cardAtRest(page);
        expect(await asked(page)).toBe(plays);
        expect(await grades()).toEqual([]);
        expect(await heroText(page)).toBe(term);
      }
    );
  }

  test(
    'a short diagonal out and back over Play stays silent until a fresh tap (R470)',
    { tag: '@regression' },
    async ({ page }) => {
      await recordPlays(page);
      await signIn(page, uniqueEmail('return'));
      await recordedPair(page);
      const play = page.locator('article.card .audio');
      const box = (await play.boundingBox())!;
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      const count = await asked(page);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 13, y + 13);
      await page.mouse.move(x, y);
      await page.mouse.up();
      await cardAtRest(page);
      expect(await asked(page)).toBe(count);
      // Losing the window while still over Play must not be interpreted as a tap on return.
      await page.mouse.down();
      await page.evaluate(() => window.dispatchEvent(new Event('blur')));
      await page.mouse.up();
      expect(await asked(page)).toBe(count);
      await play.focus();
      await page.keyboard.press('Enter');
      await expect.poll(() => asked(page)).toBe(count + 1);
      await expect(play).toHaveAttribute('aria-pressed', 'true');
      await play.tap();
      await expect(play).toHaveAttribute('aria-pressed', 'false');
      await page.mouse.move(x, y);
      await page.mouse.down();
      await wait(650);
      expect(await asked(page)).toBe(count + 1);
      await page.mouse.move(x + 2, y - 3);
      await page.mouse.up();
      await expect.poll(() => asked(page)).toBe(count + 2);
      await expect(page.locator('article.card')).toHaveAttribute('data-face', 'question');
      expect(await accountRecords(page, 'reviews')).toEqual([]);
    }
  );
});

test.describe('recordings', () => {
  test('a verified clip is served offline, whole or by byte range, and plays @smoke @C-STUDY-18', async ({
    learner: { page },
    context
  }) => {
    const clips = await audioIndex(page);
    const first = Object.values(clips).flatMap((c) => Object.values(c))[0];
    expect(first, 'the test release has recordings').toBeDefined();
    const [url, , bytes] = first!;
    await offlineReady(page);
    await page.evaluate((u) => fetch(u).then((r) => r.arrayBuffer()), url);
    await context.setOffline(true);
    const ranged = await page.evaluate(async (u) => {
      const r = await fetch(u, { headers: { Range: 'bytes=0-99' } });
      return { status: r.status, length: (await r.arrayBuffer()).byteLength };
    }, url);
    expect(ranged).toEqual({ status: 206, length: 100 });
    expect(await page.evaluate(async (u) => (await (await fetch(u)).arrayBuffer()).byteLength, url)).toBe(bytes);
    await context.setOffline(false);
  });
});

/** Two recorded cards in a known order. Keep the short test tones playing until the learner stops them. */
async function recordedPair(page: Page) {
  await offlineReady(page);
  const clips = await audioIndex(page);
  const [first, second] = Object.keys(clips);
  if (!first || !second) throw Error('These tests need the fixture recordings');
  await planOnly(page, first, second);
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      this.loop = true;
      (window as unknown as { studyClip: HTMLMediaElement }).studyClip = this;
      return play.call(this);
    };
  });
  await page.goto('/');
  await cardAtRest(page);
  return [clips[first]!, clips[second]!] as const;
}

const playing = (page: Page) =>
  page.evaluate(() => {
    const el = (window as unknown as { studyClip?: HTMLMediaElement }).studyClip;
    return !!el && !el.paused && el.currentTime > 0;
  });

test(
  'a tap plays the English line with translation assistance on, including after switching back offline (R436)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await turnOnTranslationAssistance(page);
    await recordPlays(page);
    const [card] = await recordedPair(page);
    const urls = [card.m![0], card.x![0]];
    await page.evaluate((paths) => Promise.all(paths.map(async (url) => (await fetch(url)).arrayBuffer())), urls);
    await page.context().setOffline(true);
    await showMeaning(page);
    const translate = page.locator('article.card button.translate');
    await expect(translate).toBeVisible();
    for (const name of ['Play meaning', 'Play example']) {
      const button = page.getByRole('button', { name });
      await button.scrollIntoViewIfNeeded();
      const box = (await button.boundingBox())!;
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      await expect(button).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('article.card')).toHaveAttribute('data-face', 'answer');
      if (name === 'Play meaning') {
        await translate.click();
        await settled(page);
        await expect(page.getByRole('button', { name: 'Play example' })).toHaveCount(0);
        await translate.click();
        await settled(page);
      }
    }
    const paths = (await requests(page)).map((url) => new URL(url).pathname);
    expect(paths).toEqual(urls);
    expect(await accountRecords(page, 'reviews')).toHaveLength(0);
  }
);

test(
  'Undo stops the meaning of the card it takes off screen (R437)',
  { tag: ['@regression', '@C-STUDY-19'] },
  async ({ learner: { page } }) => {
    const [, second] = await recordedPair(page);
    // Online the plan may replace an unstarted card. Keep this pair and its recording offline.
    await page.evaluate(async (url) => (await fetch(url)).arrayBuffer(), second.m![0]);
    await page.context().setOffline(true);
    const first = await heroText(page);
    await page.keyboard.press('2');
    await expect(page.locator('.toast button')).toHaveText('Undo');
    await showMeaning(page);
    await page.getByRole('button', { name: 'Play meaning' }).click();
    await expect.poll(() => playing(page)).toBe(true);
    await page.keyboard.press('z');
    await expect(page.locator('article.card .hero')).toHaveText(first);
    await cardAtRest(page);
    expect(await playing(page)).toBe(false);
    expect(await accountRecords(page, 'reviews')).toHaveLength(0);
  }
);

test(
  'leaving Study stops its recording and returning keeps the answer quiet (R438)',
  { tag: ['@regression', '@C-STUDY-19'] },
  async ({ learner: { page } }) => {
    await recordedPair(page);
    await showMeaning(page);
    const play = page.getByRole('button', { name: 'Play example' });
    await play.click();
    await expect.poll(() => playing(page)).toBe(true);
    await openTab(page, 'Library');
    await expect(page.locator('.entry').first()).toBeVisible();
    expect(await playing(page)).toBe(false);
    await openTab(page, 'Study');
    await expect(play).toHaveAttribute('aria-pressed', 'false');
    expect(await playing(page)).toBe(false);
  }
);

test(
  'a personal expression waits for an installed voice and never goes to a remote or unknown voice (R439)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await offlineReady(page);
    await recordPlays(page, { installed: false });
    await page.context().setOffline(true);
    await addExpression(page, 'raise the bar privately', 'Set a higher standard internally', {
      note: 'For my eyes only'
    });
    const term = page.getByRole('button', { name: 'Play pronunciation' });
    const meaning = page.getByRole('button', { name: 'Play meaning' });
    const spoken = async () => (await said(page)).map((u) => `${u.voice}:${u.text}`);
    await term.click();
    expect(await spoken()).toEqual([]);
    await expect(page.locator('.toast')).toHaveText('Install a US English voice on this phone.');
    await page.evaluate(() => {
      (window as unknown as Sounds).voices.length = 0;
      speechSynthesis.dispatchEvent(new Event('voiceschanged'));
    });
    await meaning.click();
    expect(await spoken()).toEqual([]);
    await page.evaluate(() => {
      (window as unknown as Sounds).voices.push({
        name: 'Installed',
        lang: 'en_US',
        localService: true
      });
      speechSynthesis.dispatchEvent(new Event('voiceschanged'));
    });
    await term.click();
    await meaning.click();
    expect(await spoken()).toEqual(['Installed:raise the bar privately', 'Installed:Set a higher standard internally']);
    await expect(page.locator('.toast')).toHaveCount(0);
  }
);

test(
  'a missing recording offline explains how to hear it without taking Undo away (R440)',
  { tag: ['@regression', '@C-STUDY-18'] },
  async ({ learner: { page }, consoleErrors }) => {
    const [, second] = await recordedPair(page);
    const url = second.t![0];
    await page.evaluate(async (path) => (await fetch(path)).arrayBuffer(), url);
    await page.context().setOffline(true);
    // Simulate eviction after the download in this phone's disposable cache.
    await page.evaluate(async (path) => {
      for (const name of await caches.keys()) await (await caches.open(name)).delete(path, { ignoreVary: true });
    }, url);
    await page.reload();
    await cardAtRest(page);
    await page.keyboard.press('2');
    const undo = page.locator('.toast button');
    await expect(undo).toHaveText('Undo');
    const play = page.getByRole('button', { name: 'Play pronunciation' });
    const before = consoleErrors.length;
    await play.click();
    await page.waitForFunction(() => !!(window as unknown as { studyClip?: HTMLMediaElement }).studyClip?.error);
    await expect(undo).toHaveText('Undo');
    await expect(page.locator('.toast')).toHaveText('Reconnect to play this recording.', { timeout: 9000 });
    // WebKit reports the deliberate offline miss for this file in the console as well as on the element.
    const missing = new URL(url, page.url()).href;
    const failure = 'FetchEvent.respondWith received an error: TypeError: Load failed';
    const expected = [failure, `Cannot load ${missing}.`, `Failed to load resource: ${failure} (${missing})`];
    for (const error of consoleErrors.splice(before)) expect(expected).toContain(error);
    await page.context().setOffline(false);
    await play.click();
    await expect.poll(() => playing(page)).toBe(true);
    await expect(page.locator('.toast')).toHaveCount(0);
    await page.keyboard.press('z');
    await expect(page.locator('button.count')).toHaveAccessibleName(/^Today’s plan: 0 of 2 cards/);
    expect(await accountRecords(page, 'reviews')).toHaveLength(0);
  }
);

test(
  'a late cancellation cannot turn off the pause button of a restarted recording (R441)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await recordedPair(page);
    await page.evaluate(() => {
      const play = HTMLMediaElement.prototype.play;
      let cancel: (() => void) | undefined;
      HTMLMediaElement.prototype.play = function () {
        if (!cancel)
          return new Promise<void>((_, reject) => (cancel = () => reject(new DOMException('Stopped', 'AbortError'))));
        cancel();
        return play.call(this);
      };
    });
    const button = page.getByRole('button', { name: 'Play pronunciation' });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await button.click();
    await expect.poll(() => playing(page)).toBe(true);
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await button.click();
    expect(await playing(page)).toBe(false);
  }
);

test(
  'at triple text an offline notice leaves Play meaning visible and ready to retry (R442)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    const [first] = await recordedPair(page);
    await page.evaluate(async (url) => (await fetch(url)).arrayBuffer(), first.m![0]);
    await page.context().setOffline(true);
    await page.setViewportSize({ width: 320, height: 568 });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '48px';
      const play = HTMLMediaElement.prototype.play;
      // Only the first play fails. The next tap can already use the cached recording.
      HTMLMediaElement.prototype.play = function () {
        HTMLMediaElement.prototype.play = play;
        return Promise.reject(new DOMException('Unavailable', 'NotSupportedError'));
      };
    });
    await showMeaning(page);
    const button = page.getByRole('button', { name: 'Play meaning' });
    await button.tap();
    const notice = page.locator('.toast');
    await expect(notice).toHaveText('Reconnect to play this recording.');
    await settled(page);
    const box = (await button.boundingBox())!;
    const feedback = (await notice.boundingBox())!;
    expect(feedback.y + feedback.height).toBeLessThanOrEqual(box.y);
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect.poll(() => playing(page)).toBe(true);
    await expect(notice).toHaveCount(0);
    await expect(page.locator('article.card')).toHaveAttribute('data-face', 'answer');
  }
);

test.describe('offline downloads', () => {
  test(
    'Smart download is on, and Full library shows its size and progress (R314)',
    { tag: '@regression' },
    async ({ page }) => {
      await prepareLibrary(page);
      await page.goto('/settings/downloads');
      await expect(page.locator('.smart-title')).toHaveText('Smart download');
      await expect(page.getByText('On', { exact: true })).toBeVisible();
      await expect(page.getByRole('progressbar', { name: 'Full library' })).toBeVisible();
      await expect(page.getByText(/MB of [\d.,]+\sMB/)).toBeVisible();
      const clips = await audioIndex(page);
      if (Object.values(clips).every((c) => Object.keys(c).length === 0)) {
        // Text only: the library is complete once the release is installed.
        await expect(page.getByText('Cards and pronunciations downloaded')).toBeVisible({ timeout: 20_000 });
        return;
      }
      await page.getByRole('button', { name: 'Download library' }).click();
      // The test recordings are a few small files, so the download can finish before Pause is pressed.
      const pause = page.getByRole('button', { name: 'Pause download' });
      const done = page.getByText('Cards and pronunciations downloaded');
      await expect(pause.or(done)).toBeVisible();
      if (
        await pause.click({ timeout: 1_000 }).then(
          () => true,
          () => false
        )
      )
        await expect(page.getByRole('button', { name: /Resume download|Download library/ }).or(done)).toBeVisible();
    }
  );

  test(
    'Download library tapped while Fluent is still setting up starts once setup is done (R48)',
    { tag: '@regression' },
    async ({ page, context }) => {
      // Holds one file of the first setup, so the tap comes before Fluent is set up. Only Chrome lets a test hold a
      // request of the service worker; in Safari the tap can come after setup, which this test accepts too.
      let finishSetup!: () => void;
      const setupHeld = new Promise<void>((resolve) => (finishSetup = resolve));
      await context.route('**/content/fr.*.json', async (route) => {
        await setupHeld;
        await route.continue();
      });
      await signIn(page, uniqueEmail('downloads-during-setup'));
      await page.goto('/settings/downloads');
      await page.getByRole('button', { name: 'Download library' }).click();
      const done = page.getByText('Cards and pronunciations downloaded');
      await expect(page.getByRole('button', { name: 'Pause download' }).or(done)).toBeVisible();
      finishSetup();
      await expect(done).toBeVisible({ timeout: 20_000 });
    }
  );

  test(
    'Download library finishes when the app asks for recordings that it is still downloading (R54)',
    { tag: '@regression' },
    async ({ page, network }) => {
      await prepareLibrary(page, network.origin);
      // Holds what Download library fetches first (a library pack, decision 0351) until the app has asked for two of
      // the library's recordings too, as it does when the learner plays an expression the download is still fetching.
      const held: string[] = [];
      const clips = [
        ...new Set(Object.values(await audioIndex(page)).flatMap((c) => Object.values(c).map((r) => r[0])))
      ];
      await page.goto(network.origin + '/settings/downloads');
      let release!: () => void;
      const released = new Promise<void>((resolve) => (release = resolve));
      network.interrupt = async (path, library) => {
        if (library && held.length < 2) {
          held.push(path);
          await released;
        }
        return 0;
      };
      await page.getByRole('button', { name: 'Download library' }).click();
      await expect.poll(() => held.length).toBeGreaterThan(0);
      const asked = page.evaluate(
        (paths) => Promise.all(paths.map((p) => fetch(p).then((r) => r.status))),
        clips.slice(0, 2)
      );
      // Nothing outside the service worker shows when it has taken the app's requests, so give it a moment.
      await wait(1000);
      release();
      expect(await asked).toEqual([200, 200]);
      await expect(page.getByText('Cards and pronunciations downloaded')).toBeVisible({ timeout: 20_000 });
    }
  );
});

test(
  'Smart download caches all three clips for the next round before the last card leaves (R172)',
  { tag: '@regression' },
  async ({ learner: { page }, context }) => {
    await offlineReady(page);
    const index = await audioIndex(page);
    const ids = Object.keys(index)
      .filter((id) => Object.keys(index[id]!).length === 3)
      .slice(0, 11);
    expect(ids, 'the test release has eleven cards with all three recordings').toHaveLength(11);
    // Leave one card in the plan and exactly ten more visible. The test release records only twelve cards.
    await page.evaluate(async (ids) => {
      const meta = document.querySelector<HTMLMetaElement>('meta[name="fluent-release-manifest"]')!.content;
      const manifest = await (await fetch(meta)).json();
      const catalog = await (await fetch(manifest.content.catalog)).json();
      const name = (await indexedDB.databases()).find((d) => d.name?.startsWith('fluent-user-'))!.name!;
      const db = await new Promise<IDBDatabase>((resolve) => {
        const r = indexedDB.open(name);
        r.onsuccess = () => resolve(r.result);
      });
      const tx = db.transaction(['meta', 'cards'], 'readwrite');
      const store = tx.objectStore('meta');
      const plan = store.get('plan');
      plan.onsuccess = () => store.put({ ...plan.result, ids: ids.slice(0, 1) }, 'plan');
      // The test recordings are mostly of basic cards, which a round leaves out unless Basic is on (0485)
      const settings = store.get('settings');
      settings.onsuccess = () =>
        store.put({ ...settings.result, topics: ['general', 'operations', 'legal', 'basic'] }, 'settings');
      for (const { i } of catalog.cards)
        if (!ids.includes(i)) tx.objectStore('cards').put({ id: i, hidden: true, memory: null, updatedAt: Date.now() });
      await new Promise((resolve) => (tx.oncomplete = resolve));
      db.close();
    }, ids);
    // Test tones reuse three URLs. Check the logical requests as well as the verified bytes.
    await page.addInitScript(() => {
      const post = ServiceWorker.prototype.postMessage;
      ServiceWorker.prototype.postMessage = function (message, transfer) {
        if (message.type === 'want') {
          const lengths = JSON.parse(document.body.dataset.wants ?? '[]') as number[];
          document.body.dataset.wants = JSON.stringify([...lengths, message.items.length]);
        }
        return Reflect.apply(post, this, [message, transfer]);
      };
    });
    await page.reload();
    await expect(page.locator('article.card .hero')).toBeVisible();
    const urls = ids.flatMap((id) => Object.values(index[id]!).map((clip) => clip[0]));
    await expect
      .poll(() =>
        page.evaluate(
          async (urls) => (await Promise.all(urls.map((u) => caches.match(u)))).filter(Boolean).length,
          urls
        )
      )
      .toBe(33);
    await expect(page.locator('body')).toHaveAttribute('data-wants', /./);
    const lengths = JSON.parse((await page.locator('body').getAttribute('data-wants'))!) as number[];
    expect(Math.max(...lengths), 'the worker reads at most twelve clips from one message').toBeLessThanOrEqual(12);
    expect(lengths.reduce((sum, n) => sum + n, 0)).toBeGreaterThanOrEqual(33);
    await context.setOffline(true);
    await cardAtRest(page);
    await page.keyboard.press('2');
    await page.getByRole('button', { name: 'Learn 10 more' }).click({ timeout: 5000 });
    await expect(page.locator('article.card .hero')).toBeVisible();
    expect(
      await page.evaluate(
        async (urls) => (await Promise.all(urls.map(async (url) => (await fetch(url)).ok))).every(Boolean),
        urls
      )
    ).toBe(true);
  }
);

test(
  'a finished library download distinguishes pronunciation from Listen recordings (R195)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await offlineReady(page);
    await page.goto('/settings/downloads');
    const done = page.getByText('Cards and pronunciations downloaded');
    const download = page.getByRole('button', { name: 'Download library' });
    await expect(download.or(done)).toBeVisible();
    if (await download.isVisible()) await download.click();
    await expect(done).toBeVisible({ timeout: 20000 });
    await expect(page.getByText('Recordings for Listen download separately.')).toBeVisible();
  }
);

test(
  'the network measurement ends at 100% even when the confirmation is translated (R199)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await offlineReady(page);
    await useInterface(page, 'Français', 'fr');
    await page.goto('/settings/downloads');
    const done = completedLibrary(page);
    const start = page.locator('.screen .btn-primary');
    await expect(start.or(done)).toBeVisible();
    if (await start.isVisible()) {
      await expect(done).toHaveCount(0);
      await start.click();
    }
    await expect(done).toBeVisible({ timeout: 20000 });
    await expect(page.locator('.state')).toContainText('Cartes et prononciations téléchargées');
  }
);

test('Smart download keeps a 200-card forecast separate from the daily plan across an offline restart', async ({
  learner: { page },
  context
}) => {
  await offlineReady(page);
  await page.addInitScript(() => {
    const post = ServiceWorker.prototype.postMessage;
    ServiceWorker.prototype.postMessage = function (message, transfer) {
      if (message.type === 'smart') {
        document.body.dataset.smart = JSON.stringify(message.ids);
        document.body.dataset.launched = String(!!document.querySelector('article.card'));
      }
      return Reflect.apply(post, this, [message, transfer]);
    };
  });
  await page.reload();
  await expect(page.locator('article.card').first()).toBeVisible();
  await expect(page.locator('body')).not.toHaveAttribute('data-smart', /./);
  await expect(page.locator('body')).toHaveAttribute('data-launched', 'true', { timeout: 20_000 });
  const ids = JSON.parse((await page.locator('body').getAttribute('data-smart'))!) as string[];
  expect(ids).toHaveLength(200);
  expect(new Set(ids).size).toBe(200);
  const plan = await todaysPlan(page);
  expect(plan.length).toBeLessThan(200);
  expect(ids.slice(0, plan.length)).toEqual(plan);
  const extra = ids.slice(plan.length);
  await expect
    .poll(async () => (await accountRecords<{ upcoming?: string[] }>(page, 'meta')).find((v) => v?.upcoming)?.upcoming)
    .toEqual(extra);
  // Only one card remains in the test plan when the phone goes offline.
  await page.evaluate(async () => {
    const name = (await indexedDB.databases()).find((d) => d.name?.startsWith('fluent-user-'))!.name!;
    const db = await new Promise<IDBDatabase>((resolve) => {
      const r = indexedDB.open(name);
      r.onsuccess = () => resolve(r.result);
    });
    const tx = db.transaction('meta', 'readwrite');
    const store = tx.objectStore('meta');
    const read = store.get('plan');
    read.onsuccess = () => store.put({ ...read.result, ids: read.result.ids.slice(0, 1) }, 'plan');
    await new Promise((resolve) => (tx.oncomplete = resolve));
    db.close();
  });
  await context.setOffline(true);
  await page.reload();
  await cardAtRest(page);
  await page.keyboard.press('2');
  await page.getByRole('button', { name: 'Learn 10 more' }).click();
  await expect.poll(async () => (await todaysPlan(page)).slice(1)).toEqual(extra.slice(0, 10));
  await expect(page.locator('article.card .hero')).toBeVisible();
});

test('the background queue prepares recordings far beyond the next round for an offline day', async ({
  learner: { page },
  context
}) => {
  await offlineReady(page);
  const index = await audioIndex(page);
  const id = Object.keys(index).find((id) => Object.keys(index[id]!).length === 3);
  expect(id, 'the test release has a card with all three recordings').toBeDefined();
  const urls = Object.values(index[id!]!).map((clip) => clip[0]);
  await page.evaluate((id) => {
    const ids = Array.from({ length: 199 }, (_, i) => 'absent' + i);
    navigator.serviceWorker.controller!.postMessage({
      protocol: 1,
      type: 'smart',
      ids: [...ids, id],
      allowCellular: true
    });
  }, id);
  await expect
    .poll(() =>
      page.evaluate(async (urls) => (await Promise.all(urls.map((u) => caches.match(u)))).filter(Boolean).length, urls)
    )
    .toBe(3);
  await context.setOffline(true);
  expect(
    await page.evaluate(async (urls) => Promise.all(urls.map(async (url) => (await fetch(url)).ok)), urls)
  ).toEqual([true, true, true]);
});

/**
 * What the phone keeps: every Cache Storage address and download receipt, and each stored recording with its
 * status, headers, digest and receipt
 */
async function storedLibrary(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('fluent-release');
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const receipts = await new Promise<{ url: string; sha256: string; bytes: number }[]>((resolve, reject) => {
      const all = db.transaction('verified').objectStore('verified').getAll();
      all.onsuccess = () => resolve(all.result);
      all.onerror = () => reject(all.error);
    });
    db.close();
    const keys: string[] = [];
    for (const name of await caches.keys())
      for (const req of await (await caches.open(name)).keys()) keys.push(new URL(req.url).pathname);
    const hex = (buffer: ArrayBuffer) =>
      [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
    const clips = [];
    for (const receipt of receipts.filter((r) => /^\/audio\/[0-9a-f]{64}\.mp3$/.test(r.url))) {
      const stored = (await caches.match(receipt.url))!;
      const bytes = await stored.arrayBuffer();
      clips.push({
        receipt,
        status: stored.status,
        headers: [...stored.headers].sort(([a], [b]) => (a < b ? -1 : 1)),
        digest: hex(await crypto.subtle.digest('SHA-256', bytes)),
        size: bytes.byteLength
      });
    }
    return { keys, receipts: receipts.map((r) => r.url), clips };
  });
}

/** Whether a page's request for this address reaches the network, or a copy in the browser's HTTP cache answers it */
async function reachesNetwork(page: Page, network: LocalNetwork, path: string) {
  let reached = false;
  network.interrupt = (asked) => {
    if (asked === path) reached = true;
    return 0;
  };
  await page.evaluate((p) => fetch(p, { cache: 'force-cache' }).then((r) => r.arrayBuffer()), path);
  return reached;
}

async function prepareLibrary(page: Page, origin?: string, httpCache = false) {
  await keepLibraryForDownload(page);
  await signIn(page, uniqueEmail('downloadLibrary'), undefined, { origin, httpCache });
  await offlineReady(page);
}

test(
  'Full library waits an hour under high load while the same study clip stays available (R304)',
  { tag: '@regression' },
  async ({ admin, page }) => {
    await prepareLibrary(page);
    const clips = await audioIndex(page);
    const clip = Object.values(clips).flatMap((fields) => Object.values(fields))[0]!;
    const url = clip[0];
    try {
      expect((await admin.call('PATCH', '/api/v1/admin/settings', { highLoad: 'on' })).status).toBe(200);
      const bulk = await page.request.get(url, { headers: { 'X-Fluent-Download': 'library' } });
      expect(bulk.status()).toBe(503);
      expect(bulk.headers()['retry-after']).toBe('3600');
      expect((await page.request.get(url)).status()).toBe(200);
      await page.goto('/settings/downloads');
      const download = page.getByRole('button', { name: 'Download library' });
      await expect(download).toBeVisible();
      await download.click();
      await expect(page.getByText(/Your library download will resume/)).toBeVisible();
      await page.reload();
      await expect(page.getByText(/Your library download will resume/)).toBeVisible();
      await page.getByRole('button', { name: 'Pause download' }).click();
      await expect(page.getByText(/Your library download will resume/)).toHaveCount(0);
    } finally {
      await admin.call('PATCH', '/api/v1/admin/settings', { highLoad: 'automatic' });
    }
  }
);

test(
  'a paused library stays paused on reopening and resumes with just the missing clips (R364)',
  { tag: '@regression' },
  async ({ page, network }) => {
    await prepareLibrary(page, network.origin);
    await page.goto(network.origin + '/settings/downloads');
    // A library request is a recording or a byte range of a library pack (decision 0351): none may come twice.
    const requested: string[] = [];
    let release!: () => void;
    const hold = new Promise<void>((resolve) => (release = resolve));
    network.interrupt = async (path, library, range) => {
      if (library) {
        requested.push(`${path} ${range ?? 'whole'}`);
        if (requested.length > 1) await hold;
      }
      return 0;
    };
    const resume = page.getByRole('button', { name: 'Resume download' });
    const before = (await storedLibrary(page)).clips.length;
    let sameNotice!: () => Promise<boolean>;
    try {
      await page.getByRole('button', { name: 'Download library' }).click();
      await expect.poll(() => requested.length).toBeGreaterThan(1);
      await expect.poll(async () => (await storedLibrary(page)).clips.length).toBeGreaterThan(before);
      await page.getByRole('button', { name: 'Pause download' }).click();
      await expect(resume).toBeVisible();
      const status = page.locator('.screen [role="status"]');
      await expect.soft(status).toHaveText('Download paused. You can resume at any time.', { timeout: 2000 });
      await page.reload();
      await expect(resume).toBeVisible();
      await expect.soft(status).toHaveText('Download paused. You can resume at any time.', { timeout: 2000 });
      const notice = await status.elementHandle();
      sameNotice = () => notice.evaluate((node) => node.isConnected);
      await resume.click();
    } finally {
      release();
    }
    await expect(page.getByText('Cards and pronunciations downloaded')).toBeVisible();
    await expect(page.getByRole('progressbar', { name: 'Full library' })).toHaveAttribute('aria-valuenow', '100');
    await expect.soft(page.locator('.screen .sizes')).not.toContainText('left');
    await expect.soft(page.locator('.screen .state')).toHaveAttribute('role', 'status');
    expect(await sameNotice()).toBe(true);
    expect(new Set(requested).size).toBe(requested.length);
  }
);

test(
  'the waveform on the study card plays its pronunciation instead of turning to the answer (R340)',
  { tag: '@regression' },
  async ({ page }) => {
    await recordPlays(page);
    await signIn(page, uniqueEmail('wave'));
    await cardAtRest(page);
    const play = page.getByRole('button', { name: 'Play pronunciation' });
    await expect(play).toBeVisible();
    await expect(play).toHaveAccessibleName('Play pronunciation US');
    const wave = page.locator('article.card .audio .wave');
    await expect(wave).toBeVisible();
    const rect = (await wave.boundingBox())!;
    const count = await asked(page);
    await page.touchscreen.tap(rect.x + rect.width * 0.8, rect.y + rect.height / 2);
    await expect.poll(() => asked(page)).toBe(count + 1);
    await expect(play).toBeVisible();
    await expect(page.locator('article.card .hero')).toBeVisible();
  }
);

test(
  'a swipe from the pronunciation wave rates once and a cancelled drag plays nothing (R341)',
  { tag: '@regression' },
  async ({ page }) => {
    await recordPlays(page);
    await signIn(page, uniqueEmail('drag-audio'));
    await cardAtRest(page);
    const wave = page.locator('article.card .wave');
    await expect(wave).toBeVisible();
    const area = (await wave.boundingBox())!;
    const x = area.x + area.width / 2;
    const y = area.y + area.height / 2;
    const before = await asked(page);
    const front = page.locator('article.card .hero');
    const term = await front.innerText();
    const drag = async (release: number) => {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 60, y, { steps: 5 });
      await page.mouse.move(x + release, y, { steps: 6 });
      await page.mouse.up();
    };
    await drag(0);
    await cardAtRest(page);
    await expect(front).toHaveText(term);
    await expect(page.locator('article.card .audio')).toBeVisible();
    expect(await asked(page), 'reversing the drag is not a tap').toBe(before);
    await drag(168);
    await expect(page.locator('.toast')).toContainText('Knew it');
    await expect(page.locator('.count .tally')).toHaveText('1');
    expect(await asked(page), 'a swipe is not a tap either').toBe(before);
  }
);

test(
  'the English preview stays playable with meanings in Portuguese, without promising automatic sound on translated cards (R365)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await recordPlays(page);
    await page.goto('/settings/pronunciation');
    await expect(page.locator('.preview')).toHaveText('on the dot');
    await expect(page.getByRole('button', { name: 'Play example' })).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.example')).toBeInViewport({ ratio: 1 });
    await page.goto('/settings/explanations');
    await page.getByRole('radiogroup', { name: 'Meaning language' }).getByRole('radio', { name: 'Português' }).click();
    await settingsSaved(page, { explanations: 'pt-BR' });
    await page.goto('/settings/pronunciation');
    await page.getByRole('switch').nth(1).click();
    await settingsSaved(page, { autoPlayMeaning: true });
    await expect.soft(page.locator('p.note').last()).toHaveText('To listen, tap Play.', { timeout: 2000 });
    await expect(page.locator('.meaning')).toHaveAttribute('lang', 'en');
    const play = page.getByRole('button', { name: 'Play meaning' });
    await expect(play).toBeVisible({ timeout: 2000 });
    const box = await play.boundingBox();
    const text = await page.locator('.meaning').boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(text!.x + text!.width);
    expect(box!.y + box!.height / 2).toBeCloseTo(text!.y + text!.height / 2, 0);
    await play.click();
    await expect.poll(() => asked(page)).toBe(1);
    await page.goto('/');
    await cardAtRest(page);
    await showMeaning(page);
    await expect(page.locator('article.card .meaning')).toHaveAttribute('lang', 'pt-BR');
    await expect(play).toHaveCount(0);
    expect(await asked(page)).toBe(0);
  }
);

test.describe('library packs (decision 0351)', () => {
  test.describe.configure({ mode: 'serial' });
  /** The recordings as the packed download stored them, to compare with a download one by one */
  let packed: Awaited<ReturnType<typeof storedLibrary>>['clips'] = [];

  /**
   * Downloads the library with `answer` deciding each library request, and checks what stays on the phone: each
   * recording on its own under its address with its receipt, and no pack in Cache Storage, in the receipts or in the
   * browser's HTTP cache
   */
  async function downloadLibrary(page: Page, network: LocalNetwork, answer: (path: string, range?: string) => number) {
    // The HTTP cache stays on, as on a phone, so a pack copy kept there would show (no request route turns it off).
    await prepareLibrary(page, network.origin, true);
    const clips = [...new Set(Object.values(await audioIndex(page)).flatMap((c) => Object.values(c).map((r) => r[0])))];
    const asked: string[] = [];
    network.interrupt = (path, library, range) => {
      if (!library) return 0;
      asked.push(path);
      return answer(path, range);
    };
    await page.goto(network.origin + '/settings/downloads');
    await page.getByRole('button', { name: 'Download library' }).click();
    await expect(page.getByText('Cards and pronunciations downloaded')).toBeVisible({ timeout: 30_000 });
    const packs = [...new Set(asked.filter((p) => p.startsWith('/audio/pack-')))];
    expect(packs.length, 'the release publishes its library in packs').toBeGreaterThan(0);
    const stored = await storedLibrary(page);
    expect(
      stored.keys.filter((k) => k.includes('pack-')),
      'no pack in Cache Storage'
    ).toEqual([]);
    expect(
      stored.receipts.filter((k) => k.includes('pack-')),
      'no pack among the receipts'
    ).toEqual([]);
    for (const clip of clips) expect(stored.receipts, `${clip} stored on its own`).toContain(clip);
    for (const pack of packs)
      expect(await reachesNetwork(page, network, pack), `${pack} left no copy in the HTTP cache`).toBe(true);
    return { asked, packs, clips, stored };
  }

  test('a downloaded library keeps each recording on its own and no pack', async ({ page, network }) => {
    const { asked, stored } = await downloadLibrary(page, network, () => 0);
    expect(
      asked.filter((p) => p.endsWith('.mp3')),
      'every recording came in a pack'
    ).toEqual([]);
    packed = stored.clips;
  });

  test('a recording from a pack is stored exactly as one downloaded on its own', async ({ page, network }) => {
    expect(packed.length, 'the packed download above stored its recordings').toBeGreaterThan(0);
    // Every pack fails, so each recording comes on its own as before decision 0351.
    const { asked, stored } = await downloadLibrary(page, network, (path) =>
      path.startsWith('/audio/pack-') ? 500 : 0
    );
    expect(
      asked.some((p) => p.endsWith('.mp3')),
      'a failed pack falls back to recordings one by one'
    ).toBe(true);
    const alone = new Map(stored.clips.map((c) => [c.receipt.url, c]));
    for (const clip of packed) expect(alone.get(clip.receipt.url)).toEqual(clip);
    for (const clip of packed) {
      expect(clip.digest).toBe(clip.receipt.sha256);
      expect(clip.headers).toEqual([
        ['content-length', String(clip.size)],
        ['content-type', 'audio/mpeg'],
        ['etag', `"${clip.digest}"`]
      ]);
    }
  });

  async function interruptedPack(page: Page, network: LocalNetwork, reply: -1 | -2) {
    let cut = '';
    const { asked, packs } = await downloadLibrary(page, network, (path, range) => {
      if (cut || range || !path.startsWith('/audio/pack-')) return 0;
      cut = path;
      return reply;
    });
    expect(packs).toContain(cut);
    expect(
      asked.filter((p) => p === cut),
      'the cut pack was asked again'
    ).toHaveLength(2);
    expect(
      asked.filter((p) => p.endsWith('.mp3')),
      'no individual downloads for a recovered pack'
    ).toEqual([]);
  }

  test(
    'a pack cut off during its body is fetched again exactly once and leaves nothing behind (R416)',
    { tag: '@regression' },
    async ({ page, network }) => {
      // Prove the interruption is in the body. A socket closed before headers can trigger a transparent browser retry.
      network.interrupt = () => -1;
      const started = await fetch(network.origin + '/partial');
      expect(started.status).toBe(200);
      await expect(started.arrayBuffer()).rejects.toThrow();
      network.interrupt = () => 0;
      await interruptedPack(page, network, -1);
    }
  );

  test(
    'a readable but incomplete library pack is fetched again before any individual download (R422)',
    { tag: '@regression' },
    async ({ page, network }) => {
      await interruptedPack(page, network, -2);
    }
  );
});
