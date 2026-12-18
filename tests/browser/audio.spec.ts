/**
 * Audio (decisions 0005, 0006): the phone's own voice until a recording exists, speeds with the pitch kept,
 * and recorded clips served from the verified cache with byte ranges, offline. The recorded-clip tests need
 * a release with audio: the browser tests publish short test recordings for twelve cards (tools/audio/fixture-recordings.mjs).
 */
import type { Page } from '@playwright/test';
import { completedLibrary } from '../perf/library-download.ts';
import {
  cardAtRest,
  offlineReady,
  settingsSaved,
  showMeaning,
  signIn,
  uniqueEmail,
  useInterface,
  wait,
  workerStatus
} from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

interface Spoken {
  text: string;
  lang: string;
  rate: number;
}

/** Stands in for the phone's speech engine and records what it is asked to say */
async function recordSpeech(page: Page): Promise<void> {
  await page.context().addInitScript(() => {
    const said: Spoken[] = [];
    (window as unknown as { __said: Spoken[] }).__said = said;
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        speak: (u: SpeechSynthesisUtterance) => {
          said.push({ text: u.text, lang: u.lang, rate: Math.round(u.rate * 100) / 100 });
          setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 50);
        },
        cancel: () => undefined,
        getVoices: () => [],
        addEventListener: () => undefined,
        speaking: false
      }
    });
  });
}

const said = (page: Page) => page.evaluate(() => (window as unknown as { __said: Spoken[] }).__said);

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
    test.skip(
      Object.keys(clips[await cardIdOf(page, term)] ?? {}).length > 0,
      'this card has recordings; the device voice is covered by a card without them'
    );
    await recordSpeech(page);
    await page.reload();
    await page.waitForSelector('article.card .hero');
    await page.getByRole('button', { name: 'Play pronunciation' }).click();
    await expect.poll(async () => (await said(page)).at(-1)).toEqual({ text: term, lang: 'en-US', rate: 0.95 });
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

/**
 * Records what the app asks to play, as clip URLs and `say:` text for the phone's voice. The moment of silence a
 * first tap plays to let the phone make sound later is left out. Both are recorded on the prototypes: Safari may
 * collect the object behind `speechSynthesis` as garbage and hand the page a new one, which loses a `speak` set on
 * the old one, so the app spoke but the test heard nothing (seen in CI, PR 45).
 */
async function recordPlays(page: Page): Promise<void> {
  await page.context().addInitScript(() => {
    const asked: string[] = [];
    (window as unknown as { __asked: string[] }).__asked = asked;
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      if (!this.src.startsWith('blob:')) asked.push(this.src);
      return play.call(this);
    };
    if ('speechSynthesis' in window) {
      const speak = SpeechSynthesis.prototype.speak;
      SpeechSynthesis.prototype.speak = function (this: SpeechSynthesis, u: SpeechSynthesisUtterance) {
        if (u.text) asked.push(`say:${u.text}`);
        speak.call(this, u);
      };
    }
  });
}

const asked = (page: Page) => page.evaluate(() => (window as unknown as { __asked: string[] }).__asked.length);

test.describe('Play automatically (decision 0059)', () => {
  const expressionSwitch = (page: Page) => page.getByRole('switch', { name: 'The expression, when a card appears' });
  const meaningSwitch = (page: Page) => page.getByRole('switch', { name: 'The meaning, when you turn the card over' });

  test('is off at first; on, the expression plays once as a card arrives and the meaning once as its back first shows', async ({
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
      // What the app plays, in order: 'unlock' for the moment of silence a tap plays so the phone allows sound later,
      // and the clip's address for a recording or `say:` text for the phone's voice (the first card may have no
      // recording). A phone refuses sound asked for before that silence.
      await page.context().addInitScript(() => {
        const log: string[] = [];
        (window as unknown as { __log: string[] }).__log = log;
        const play = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
          log.push(this.src.startsWith('blob:') ? 'unlock' : this.src);
          return play.call(this);
        };
        if ('speechSynthesis' in window) {
          const speak = SpeechSynthesis.prototype.speak;
          SpeechSynthesis.prototype.speak = function (this: SpeechSynthesis, u: SpeechSynthesisUtterance) {
            if (u.text) log.push(`say:${u.text}`);
            speak.call(this, u);
          };
        }
      });
      await page.goto('/settings/pronunciation');
      await expect(expressionSwitch(page)).toHaveAttribute('aria-checked', 'true');
      await page.getByRole('link', { name: 'Study' }).click();
      await page.waitForSelector('article.card .hero');
      await expect
        .poll(() => page.evaluate(() => (window as unknown as { __log: string[] }).__log.length))
        .toBeGreaterThanOrEqual(2);
      const log = await page.evaluate(() => (window as unknown as { __log: string[] }).__log);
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

test.describe('recordings', () => {
  test('a verified clip is served offline, whole or by byte range, and plays @smoke', async ({
    learner: { page },
    context
  }) => {
    const clips = await audioIndex(page);
    const first = Object.values(clips).flatMap((c) => Object.values(c))[0];
    test.skip(!first, 'this release has no recordings');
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

test.describe('offline downloads', () => {
  test('Smart download is on, and Full library shows its size and progress', async ({ learner: { page } }) => {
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
  });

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
    async ({ networkPage: page, network }) => {
      await offlineReady(page);
      // Holds the first two recordings Download library fetches until the app has asked for them too, as it does when
      // the learner plays an expression whose recording the download is still fetching.
      const held: string[] = [];
      await page.goto(network.origin + '/settings/downloads');
      let release!: () => void;
      const released = new Promise<void>((resolve) => (release = resolve));
      network.interrupt = async (path) => {
        if (/^\/audio\/[0-9a-f]{64}\.mp3$/.test(path) && held.length < 2) {
          held.push(path);
          await released;
        }
        return 0;
      };
      await page.getByRole('button', { name: 'Download library' }).click();
      await expect.poll(() => held.length).toBe(2);
      const asked = page.evaluate((paths) => Promise.all(paths.map((p) => fetch(p).then((r) => r.status))), held);
      // Nothing outside the service worker shows when it has taken the app's requests, so give it a moment.
      await wait(1000);
      release();
      expect(await asked).toEqual([200, 200]);
      await expect(page.getByText('Cards and pronunciations downloaded')).toBeVisible({ timeout: 20_000 });
    }
  );

  test('Download library takes up again by itself after the connection drops, and never fetches a recording twice', async ({
    networkPage: page,
    network
  }) => {
    await offlineReady(page);
    await page.goto(network.origin + '/settings/downloads');
    // Lets one recording through, then refuses every recording for ten seconds: longer than one file's own retries
    // (decision 0250), so the round ends with files missing while the phone still says it is online. The test library
    // leaves only a few recordings to Download library once Smart download has run.
    const arrived: string[] = [];
    const after: string[] = [];
    let refused = 0;
    let healAt = Infinity;
    network.interrupt = (path) => {
      if (!/^\/audio\/[0-9a-f]{64}\.mp3$/.test(path)) return 0;
      if (Date.now() >= healAt) {
        after.push(path);
        return 0;
      }
      if (arrived.length < 1) {
        arrived.push(path);
        return 0;
      }
      if (!refused++) healAt = Date.now() + 10_000;
      return 503;
    };
    await page.getByRole('button', { name: 'Download library' }).click();
    await expect.poll(() => refused, { timeout: 20_000 }).toBeGreaterThan(0);
    // Nobody taps Resume: the next round starts on its own and takes only what is missing.
    await expect(page.getByText('Cards and pronunciations downloaded')).toBeVisible({ timeout: 45_000 });
    expect(after.length).toBeGreaterThan(0);
    expect(after.filter((p) => arrived.includes(p))).toEqual([]);
    expect(new Set(after).size).toBe(after.length);
  });

  test('Download library says how much room to free instead of starting when the phone is short of space', async ({
    learner: { page }
  }) => {
    await offlineReady(page);
    await page.goto('/settings/downloads');
    const download = page.getByRole('button', { name: 'Download library' });
    await expect(download).toBeVisible();
    // A phone with 1 MB left: less than the rest of the library and the 20 MB kept free (spec 10.1, decision 0250)
    await page.evaluate(() => {
      StorageManager.prototype.estimate = async () => ({ quota: 50_000_000, usage: 49_000_000 });
    });
    await download.click();
    await expect(page.getByRole('status').filter({ hasText: 'room' })).toHaveText(
      /^There isn’t room on this phone for the library\. Free up \d+\sMB and try again\.$/
    );
    await expect(page.getByRole('button', { name: 'Pause download' })).toHaveCount(0);
    expect((await workerStatus(page)).bulk).not.toBe('running');
  });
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
    test.skip(ids.length !== 11, 'requires eleven complete recordings');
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
