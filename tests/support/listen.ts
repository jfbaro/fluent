/**
 * Helpers for Listen's browser tests and renders. The tests publish short test recordings for twelve catalog cards
 * (tools/audio/fixture-recordings.mjs); a learner's listening list is made by saving missed ratings for some of them
 * straight into the account database on the phone.
 */
import { expect, type Page } from '@playwright/test';
import { wholeWords } from '../../packages/shared/src/fit-text.ts';

/** Pauses the list; the player stays */
export async function pauseOnPlayer(page: Page) {
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
}

/** Catalog cards that have test recordings, in catalog order */
export async function recordedCards(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="fluent-release-manifest"]')!.content;
    const manifest = await (await fetch(meta)).json();
    const catalog = await (await fetch(manifest.content.catalog)).json();
    const audio = await (await fetch(manifest.content.audioIndex)).json();
    return (catalog.cards as { i: string }[]).map((c) => c.i).filter((id) => audio.clips[id]);
  });
}

/** The catalog wording of each card, as the player shows it */
export async function cardTerms(page: Page, ids: readonly string[]): Promise<string[]> {
  const raw = await page.evaluate(async (ids) => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="fluent-release-manifest"]')!.content;
    const manifest = await (await fetch(meta)).json();
    const catalog = await (await fetch(manifest.content.catalog)).json();
    const terms = new Map((catalog.cards as { i: string; t: string }[]).map((c) => [c.i, c.t]));
    return ids.map((id) => terms.get(id)!);
  }, ids);
  return raw.map((term) => wholeWords(term));
}

/**
 * Cards missed once each, given oldest miss first, in the order Listen plays them (decision 0410): the harder catalog
 * card first, and between cards of one difficulty the latest miss first.
 */
export async function inListenOrder(page: Page, missed: readonly string[]): Promise<string[]> {
  const bands = await page.evaluate(async (ids) => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="fluent-release-manifest"]')!.content;
    const manifest = await (await fetch(meta)).json();
    const catalog = await (await fetch(manifest.content.catalog)).json();
    const band = new Map((catalog.cards as { i: string; d?: number }[]).map((c) => [c.i, c.d ?? 0]));
    return ids.map((id) => band.get(id) ?? 0);
  }, missed);
  return missed
    .map((id, at) => ({ id, at, band: bands[at]! }))
    .sort((a, b) => b.band - a.band || b.at - a.at)
    .map(({ id }) => id);
}

/**
 * Saves one missed rating (Missed it, grade 1) for each card, `daysAgo` days back (one per card, oldest first
 * so the first card is the least recent miss), and turns Basic on. Reload the page afterwards.
 */
export async function saveMisses(page: Page, ids: readonly string[], daysAgo = 1): Promise<void> {
  await page.evaluate(
    async ({ ids, daysAgo }) => {
      const open = (name: string) =>
        new Promise<IDBDatabase>((resolve, reject) => {
          const r = indexedDB.open(name);
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        });
      const shell = await open('fluent-shell');
      const account = await new Promise<{ id: string }>((resolve) => {
        const r = shell.transaction('kv').objectStore('kv').get('account');
        r.onsuccess = () => resolve(r.result);
      });
      shell.close();
      const db = await open(`fluent-user-${account.id}`);
      const dayKey = (ms: number) => {
        const d = new Date(ms);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      };
      const base = Date.now() - daysAgo * 86_400_000;
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('reviews', 'readwrite');
        ids.forEach((cardId, k) => {
          const at = base + k * 60_000;
          tx.objectStore('reviews').add({
            cardId,
            grade: 1,
            at,
            day: dayKey(at),
            before: null,
            early: false,
            durationMs: 4000
          });
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      // The test recordings are mostly of basic cards, which Listen leaves out unless Basic is on (0485)
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('meta', 'readwrite');
        const get = tx.objectStore('meta').get('settings');
        get.onsuccess = () => {
          const saved = get.result ?? {};
          tx.objectStore('meta').put({ ...saved, topics: ['general', 'operations', 'legal', 'basic'] }, 'settings');
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    { ids: [...ids], daysAgo }
  );
}

/**
 * Records what the page's audio elements are asked to do and what they report, with times, from the next page load.
 * Safari's audio runs only in CI, where the printed trace of a failed test is the quickest way to see what happened.
 */
export async function traceMedia(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const lines: string[] = [];
    (window as unknown as { fluentMediaTrace: string[] }).fluentMediaTrace = lines;
    const start = performance.now();
    const ids = new WeakMap<HTMLMediaElement, number>();
    let count = 0;
    const note = (el: HTMLMediaElement, what: string) => {
      if (!ids.has(el)) {
        ids.set(el, ++count);
        const events =
          'loadstart durationchange loadedmetadata canplay play playing waiting stalled pause ended error abort';
        for (const e of events.split(' ')) el.addEventListener(e, () => note(el, `event ${e}`));
      }
      // The length it knows and how much of it it holds tell a recording read whole from one it read as empty.
      // Each read returns a new snapshot. The next one can already be empty (R293).
      const buffered = el.buffered;
      const held = buffered.length ? buffered.end(buffered.length - 1).toFixed(2) : '-';
      const state =
        `t=${el.currentTime.toFixed(2)} duration=${el.duration.toFixed(2)} buffered=${held} paused=${el.paused} ` +
        `ended=${el.ended} ready=${el.readyState} network=${el.networkState} error=${el.error?.code ?? '-'}`;
      lines.push(`${Math.round(performance.now() - start)}ms audio ${ids.get(el)} ${what} ${state}`);
    };
    /** The functions that called pause() or load(), nearest first, as Safari names them: "holdStill < finish < onEnded" */
    const callers = () =>
      (new Error().stack ?? '')
        .split('\n')
        .filter((line) => line.trim() !== 'Error')
        .slice(2, 5)
        .map((line) => line.trim().replace(/^at /, '').split(/[@ (]/)[0] || '?')
        .join(' < ');
    const proto = HTMLMediaElement.prototype;
    const { play, pause } = proto;
    proto.play = function (this: HTMLMediaElement) {
      (window as unknown as { fluentAudio: HTMLMediaElement }).fluentAudio = this;
      note(this, 'play()');
      const p = play.call(this);
      p.then(
        () => note(this, 'play() resolved'),
        (err: DOMException) => note(this, `play() rejected ${err.name}`)
      );
      return p;
    };
    proto.pause = function (this: HTMLMediaElement) {
      note(this, `pause() by ${callers()}`);
      pause.call(this);
    };
    const { load } = proto;
    proto.load = function (this: HTMLMediaElement) {
      note(this, `load() by ${callers()}`);
      load.call(this);
    };
    const src = Object.getOwnPropertyDescriptor(proto, 'src')!;
    Object.defineProperty(proto, 'src', {
      ...src,
      set(this: HTMLMediaElement, value: string) {
        src.set!.call(this, value);
        note(this, 'src set');
      }
    });
  });
}

/** The playback rate of the audio element that last played, from traceMedia */
export async function playbackRate(page: Page): Promise<number | null> {
  return page.evaluate(
    () => (window as unknown as { fluentAudio?: HTMLMediaElement }).fluentAudio?.playbackRate ?? null
  );
}

/** The trace traceMedia recorded on this page */
export async function mediaTrace(page: Page): Promise<string> {
  return page
    .evaluate(() => (window as unknown as { fluentMediaTrace?: string[] }).fluentMediaTrace?.join('\n') ?? '')
    .catch((err: Error) => `no trace: ${err.message}`);
}

/**
 * How Safari sometimes fails a session recording made a moment ago. `refuse`: the element is given a few bytes that are
 * not audio, so it reports an error before it knows the length (R33, R34). `end`: it is given the tenth of a second of
 * silence that unlocked audio on the tap, so it ends almost at once, long before the recording would (R49).
 */
type RecordingFailure = 'refuse' | 'end';

/**
 * From the next page load, lets the test make the audio element fail its next `n` session recordings in one of those
 * ways. The short silence that unlocks audio on the tap is never failed.
 */
export async function failingRecordings(page: Page): Promise<(n: number, how?: RecordingFailure) => Promise<void>> {
  await page.addInitScript(() => {
    const w = window as unknown as { fluentFail: { n: number; how: RecordingFailure } };
    w.fluentFail = { n: 0, how: 'refuse' };
    const sizes = new Map<string, number>();
    let unlockSilence: Blob | null = null;
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (obj: Blob | MediaSource) => {
      const url = create(obj);
      if (obj instanceof Blob) {
        sizes.set(url, obj.size);
        if (obj.size <= 10_000) unlockSilence = obj;
      }
      return url;
    };
    const proto = HTMLMediaElement.prototype;
    const src = Object.getOwnPropertyDescriptor(proto, 'src')!;
    Object.defineProperty(proto, 'src', {
      ...src,
      set(this: HTMLMediaElement, value: string) {
        const session = (sizes.get(value) ?? 0) > 10_000;
        if (session && w.fluentFail.n > 0) {
          w.fluentFail.n--;
          const notAudio = new Blob(['not a recording'], { type: 'audio/wav' });
          value = create(w.fluentFail.how === 'end' ? unlockSilence! : notAudio);
        }
        src.set!.call(this, value);
      }
    });
  });
  return (n, how = 'refuse') =>
    page.evaluate(
      (fail) => {
        (window as unknown as { fluentFail: typeof fail }).fluentFail = fail;
      },
      { n, how }
    );
}

/** While the selected file loads, currentSrc can still name the previous one. */
export function playingSelection(): string {
  const audio = (window as unknown as { fluentAudio?: HTMLMediaElement }).fluentAudio;
  return audio && audio.currentSrc === audio.src && !audio.paused && !audio.error && audio.currentTime > 0
    ? audio.currentSrc
    : '';
}

/**
 * The recordings that really play during a journey, noted as they play, so a visit that moves on or reloads keeps what
 * it proved (0258, R491). Call it before the page loads.
 */
export async function notePlayed(page: Page): Promise<ReadonlySet<string>> {
  const played = new Set<string>();
  await page.exposeFunction('fluentPlayed', (url: string) => void played.add(url));
  await page.addInitScript(() => {
    const { play } = HTMLMediaElement.prototype;
    const watched = new WeakSet<HTMLMediaElement>();
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      if (!watched.has(this)) {
        watched.add(this);
        // The same facts as playingSelection: the selected address is the one on the clock, with no error
        this.addEventListener('timeupdate', () => {
          if (this.currentSrc === this.src && !this.paused && !this.error && this.currentTime > 0)
            (window as unknown as { fluentPlayed: (url: string) => void }).fluentPlayed(this.currentSrc);
        });
      }
      return play.call(this);
    };
  });
  return played;
}

/**
 * WebKit can ask for the first byte past a WAV. Only account for that probe, once for each recording, if the same file
 * plays (0258): now, or earlier in the journey when `played` noted it. A journey that moves on before the sound proves
 * the file another way: WebKit was given it up to its last byte.
 */
export function watchWavEnd(page: Page, browser: string, played: ReadonlySet<string> = new Set()) {
  const accounted = new Set<string>();
  const lengths = new Map<string, number>();
  const probes = new Set<string>();
  const readToEnd = new Set<string>();
  if (browser === 'webkit') {
    page.on('response', (res) => {
      if (!res.url().startsWith('blob:')) return;
      const headers = res.headers();
      const [, last, size] = headers['content-range']?.match(/^bytes \d+-(\d+)\/(\d+)$/) ?? [];
      if (res.status() === 206 && size && Number(size) === Number(last) + 1) readToEnd.add(res.url());
      if (res.status() !== 200) return;
      const bytes = Number(headers['content-length']);
      if (headers['content-type'] === 'audio/wav' && Number.isSafeInteger(bytes) && bytes > 0)
        lengths.set(res.url(), bytes);
    });
    page.on('requestfailed', (req) => {
      const bytes = lengths.get(req.url());
      if (bytes && req.headers().range === `bytes=${bytes}-`) probes.add(req.url());
    });
  }
  return async (errors: string[]) => {
    if (!errors.length || accounted.size === probes.size) return;
    const playing = await page.evaluate(playingSelection);
    for (const url of new Set([playing, ...played, ...readToEnd])) {
      if (!probes.has(url) || accounted.has(url)) continue;
      const index = errors.indexOf(`Failed to load resource (${url})`);
      if (index === -1) continue;
      errors.splice(index, 1);
      accounted.add(url);
    }
  };
}
