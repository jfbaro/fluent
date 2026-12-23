// The learner's service worker, whole, in Node: what a browser gives it (its own IndexedDB, Cache Storage, open pages)
// and a small site that publishes releases and answers when the test says so. Browser tests prove what a person sees;
// this proves what they cannot tell apart: how many files go out at once, in which order and with which hint (0580).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { IDBFactory } from 'fake-indexeddb';
import { vi } from 'vitest';
import { SW_PROTOCOL } from '../../../apps/learner/src/lib/release/sw-protocol.ts';
import { requestResult } from '../../../apps/learner/src/lib/storage/idb.ts';
import { REQUEST_TIMEOUT_MS } from '../../../packages/shared/src/api.ts';
import { ROOT } from '../../local-files.mjs';

/** The learner page as it is before a release fills it */
const PAGE = readFileSync(join(ROOT, 'apps/learner/index.html'), 'utf8');
const ORIGIN = 'https://fluent.test';
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const startTimer = globalThis.setTimeout;
const stopTimer = globalThis.clearTimeout;
export const tick = (ms = 0) => new Promise((resolve) => startTimer(resolve, ms));

/** Waits until `done()` is true, for work the worker does on its own */
export async function until(done, what = 'the worker') {
  const giveUp = performance.now() + 4000;
  while (performance.now() < giveUp) {
    if (await done()) return;
    await tick(5);
  }
  throw new Error(`waited four seconds for ${what}`);
}

/** Cache Storage as the worker uses it: whole answers kept by path */
function cacheStorage() {
  const stores = new Map();
  const path = (key) => new URL(typeof key === 'string' ? key : key.url, ORIGIN).pathname;
  const open = async (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const kept = stores.get(name);
    return {
      match: async (key) => kept.get(path(key))?.clone(),
      put: async (key, answer) => void kept.set(path(key), answer),
      delete: async (key) => kept.delete(path(key)),
      keys: async () => {
        await storage.busy;
        return [...kept.keys()].map((key) => ({ url: ORIGIN + key }));
      }
    };
  };
  /** `busy` is a promise while a list of files takes long, as over the thousands of recordings of a whole library */
  const storage = { open, busy: null };
  return storage;
}

/**
 * The site: it publishes releases and records every request. An answer leaves at once, or waits for the test when
 * `holds(path)` says so: `out()` lists what is waiting, in the order it was asked, and `answer(path)` lets it go.
 */
export class Site {
  files = new Map();
  /** No request reaches the site */
  offline = false;
  /** Every request so far: { path, priority, cache, range } */
  asked = [];
  waiting = [];
  holds = () => false;
  generation = 0;

  /** Publishes a release with `assets` app files and `cards` cards of three recordings, and answers its parts */
  publish({ assets = 3, cards = 4, packs = false, mark = 'a' } = {}) {
    const file = (url, body, kind = 'script', required = true) => {
      const bytes = Buffer.from(body);
      this.files.set(url, bytes);
      return { url, sha256: sha256(bytes), bytes: bytes.length, kind, type: 'text/plain', required };
    };
    const app = Array.from({ length: assets }, (_, i) => file(`/assets/app-${mark}-${i}.js`, `app ${mark} ${i}`));
    const clips = {};
    for (let card = 0; card < cards; card++) {
      clips[`card-${card}`] = {};
      for (const slot of ['t', 'm', 'x']) {
        const bytes = Buffer.from(`recording ${card} ${slot}`);
        const digest = sha256(bytes);
        this.files.set(`/audio/${digest}.mp3`, bytes);
        clips[`card-${card}`][slot] = [`/audio/${digest}.mp3`, digest, bytes.length];
      }
    }
    const index = { schema: 1, accent: 'us', clips, ...(packs ? { packs: 1 } : {}) };
    const catalog = file(`/content/catalog-${mark}.json`, `{"catalog":"${mark}"}`, 'text');
    const audio = file(`/content/audio-${mark}.json`, JSON.stringify(index), 'index');
    const manifest = {
      schema: 1,
      releaseId: sha256(mark).slice(0, 16),
      builtAt: '2026-01-01T00:00:00.000Z',
      minWorkerProtocol: 1,
      localDataSchema: { readMin: 1, readMax: 2, write: 1 },
      apiContract: 1,
      assets: [...app, catalog, audio],
      content: { catalog: catalog.url, locales: {}, audioIndex: audio.url },
      stats: { cards, audioClips: cards * 3, audioBytes: 0, requiredBytes: 0 }
    };
    const entry = file(`/releases/${mark}.json`, JSON.stringify(manifest), 'manifest');
    this.generation++;
    const page = PAGE.replace('__FLUENT_PUBLICATION__', String(this.generation))
      .replace('__FLUENT_RELEASE_MANIFEST__', entry.url)
      .replace('__FLUENT_RELEASE_MANIFEST_SHA256__', entry.sha256);
    this.files.set('/', Buffer.from(page));
    const wanted = Object.values(clips)
      .flatMap((slots) => Object.values(slots))
      .map(([url, digest, bytes]) => ({ url, sha256: digest, bytes }));
    return { generation: this.generation, assets: manifest.assets, clips: wanted, ids: Object.keys(clips) };
  }

  fetch = (input, init = {}) => {
    const path = new URL(typeof input === 'string' ? input : input.url, ORIGIN).pathname;
    const request = { path, priority: init.priority, cache: init.cache, range: init.headers?.Range };
    this.asked.push(request);
    if (this.offline) return Promise.reject(new TypeError('Failed to fetch'));
    if (!this.holds(path)) return Promise.resolve(this.reply(request));
    return new Promise((resolve, reject) => {
      const held = { path, go: () => resolve(this.reply(request)) };
      this.waiting.push(held);
      init.signal?.addEventListener('abort', () => {
        this.waiting = this.waiting.filter((one) => one !== held);
        reject(init.signal.reason);
      });
    });
  };

  reply({ path, range }) {
    const body = this.files.get(path);
    const [, from, to] = /^bytes=(\d+)-(\d+)$/.exec(range ?? '') ?? [];
    const headers = { 'Content-Type': path === '/' ? 'text/html; charset=utf-8' : 'application/octet-stream' };
    const answer = !body
      ? new Response('', { status: 404 })
      : new Response(from ? body.subarray(+from, +to + 1) : body, { status: from ? 206 : 200, headers });
    // Node calls a same-origin answer "default"; a browser calls it "basic", and the worker asks for that.
    Object.defineProperty(answer, 'type', { value: 'basic' });
    return answer;
  }

  out = () => this.waiting.map(({ path }) => path);
  timesAsked = (path) => this.asked.filter((request) => request.path === path).length;

  answer(path) {
    const [held] = this.waiting.splice(
      this.waiting.findIndex((request) => request.path === path),
      1
    );
    held.go();
  }

  answerAll() {
    this.holds = () => false;
    for (const { go } of this.waiting.splice(0)) go();
  }
}

/** A phone that opens the site: the worker's own modules, fresh, over what the phone keeps */
export async function openPhone(site) {
  const listeners = new Map();
  const page = { id: 'page-1', url: `${ORIGIN}/`, visibilityState: 'visible', messages: [] };
  page.postMessage = (message) => page.messages.push(message);
  const pages = [page];
  const navigator = { onLine: true, languages: ['en'], storage: { estimate: async () => ({ usage: 0, quota: 1e10 }) } };
  const self = {
    location: new URL(`${ORIGIN}/sw.js`),
    navigator,
    addEventListener: (type, run) => listeners.set(type, run),
    skipWaiting: async () => undefined,
    registration: { update: async () => undefined },
    clients: {
      claim: async () => undefined,
      matchAll: async () => pages,
      get: async (id) => pages.find((one) => one.id === id)
    }
  };
  vi.stubGlobal('self', self);
  vi.stubGlobal('navigator', navigator);
  const files = cacheStorage();
  vi.stubGlobal('caches', files);
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('fetch', site.fetch);
  // The worker's own timers, to stop them with the phone
  const timers = [];
  // `silence` moves the worker's clock forward
  let later = 0;
  const clock = performance.now.bind(performance);
  const time = vi.spyOn(performance, 'now').mockImplementation(() => clock() + later);
  vi.stubGlobal('setTimeout', (run, wait, ...args) => {
    const timer = startTimer(run, wait, ...args);
    timers.push({ timer, run, wait, at: performance.now() });
    return timer;
  });
  vi.stubGlobal('clearTimeout', (timer) => {
    stopTimer(timer);
    const left = timers.filter((one) => one.timer !== timer);
    timers.splice(0, timers.length, ...left);
  });
  vi.resetModules();
  await import('../../../apps/learner/src/sw/service-worker.ts');

  /** Sends an event as the browser does and waits for everything the worker asked it to wait for */
  const dispatch = async (type, event) => {
    const work = [];
    let answer;
    listeners.get(type)({
      ...event,
      waitUntil: (promise) => work.push(promise),
      respondWith: (promise) => (answer = promise)
    });
    const response = await answer;
    await Promise.all(work);
    return response;
  };
  const send = (message) => {
    const replies = [];
    return dispatch('message', {
      data: { protocol: SW_PROTOCOL, ...message },
      source: page,
      ports: [{ postMessage: (reply) => replies.push(reply) }]
    }).then(() => replies[0]);
  };
  return {
    page,
    pages,
    navigator,
    files,
    send,
    status: async () => (await send({ type: 'status' })).status,
    /** Runs now what the worker left for `wait` milliseconds later */
    elapse: (wait) => {
      const [due] = timers.splice(
        timers.findIndex((one) => one.wait === wait),
        1
      );
      stopTimer(due.timer);
      due.run();
    },
    /** `ms` pass in which no file on its way sends a byte (0592) */
    silence: (ms = REQUEST_TIMEOUT_MS) => {
      later += ms;
      const limits = timers.filter(({ wait }) => wait > 10_000 && wait <= REQUEST_TIMEOUT_MS);
      for (const { timer, run, wait, at } of limits) {
        if (at + wait > performance.now()) continue;
        clearTimeout(timer);
        run();
      }
    },
    /** The pauses before a download is tried again pass at once */
    skipPauses: () => {
      const due = timers.filter((one) => one.wait > 500 && one.wait < 10_000);
      for (const { timer, run } of due) {
        clearTimeout(timer);
        run();
      }
    },
    /** What a page gets when it asks for a file of the release */
    read: (path) => dispatch('fetch', { request: new Request(ORIGIN + path) }),
    /** Every file on the phone */
    cached: async () => {
      const kept = await (await files.open('fluent-assets-v1')).keys();
      return kept.map(({ url }) => new URL(url).pathname);
    },
    /** The rows of one of the worker's tables */
    rows: async (table) => {
      const db = await requestResult(indexedDB.open('fluent-release'));
      const keys = await requestResult(db.transaction(table).objectStore(table).getAllKeys());
      db.close();
      return keys;
    },
    /** Opens Fluent in a page, as at every launch, and gives the page the worker served */
    launch: async (id = page.id) => {
      page.id = id;
      const request = { mode: 'navigate', method: 'GET', url: `${ORIGIN}/`, referrer: '' };
      const response = await dispatch('fetch', { request, resultingClientId: id });
      return Number(response.headers.get('X-Fluent-Publication'));
    },
    /** Ends the worker, as the browser does with one that has nothing left to do */
    close: async () => {
      site.answerAll();
      await tick(20);
      timers.forEach(({ timer }) => stopTimer(timer));
      await tick(20);
      time.mockRestore();
      vi.unstubAllGlobals();
    }
  };
}
