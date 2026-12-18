#!/usr/bin/env node
/**
 * Progress in your account (decisions 0114 and 0115) on a phone with a long history and the CPU slowed down
 * (CPU_SLOWDOWN, default 4: roughly a mid-range Android phone against a laptop). The history is two years of study
 * written the way the release before sync wrote it: 1,600 cards and 20,000 ratings, none with its memory after it.
 * Each moment is read with the frame pacing, the long tasks (work that held the page for 50 ms or more) and the
 * requests it took:
 *
 *   1. Baseline: that phone opens with Save automatically off and the learner answers cards for 30 seconds.
 *   2. The first round after an update: the same, with Save automatically on. Fluent gives every rating its memory
 *      after it and sends the whole history to the account while the learner answers. What it adds to the baseline
 *      is what sync costs; the rest (the profile and level read the whole history at launch) was there before.
 *   3. What an answer costs with that history and the queue on: the time from the key to the answer being stored.
 *   4. A new phone signed in to that account: how long until the first card and until all 20,000 ratings are there.
 *
 * Mouse input, rAF intervals and the long tasks API are proxies: only a physical phone shows touch-to-display
 * latency. The Worker runs on the same machine, so the network adds nothing here; the request counts and bytes are
 * what a phone would pay. Report only, like the frame timing: nothing here fails a build.
 *
 *   BASE=http://127.0.0.1:8787 CPU_SLOWDOWN=4 node tests/perf/progress-sync.mjs
 *   SYNC_CARDS, SYNC_RATINGS, SYNC_WINDOW_MS and SYNC_WAIT_MS change the history and how long each part runs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { savedProgress } from '../support/saved-progress.ts';
import { chromium } from '@playwright/test';

import {
  BASE,
  cardAtRest,
  chromiumLaunchOptions,
  PHONE,
  showMeaning,
  signIn,
  uniqueEmail,
  wait
} from '../support/fluent.ts';

const SLOWDOWN = Number(process.env.CPU_SLOWDOWN ?? 4);
const CARDS = Number(process.env.SYNC_CARDS ?? 1600);
const RATINGS = Number(process.env.SYNC_RATINGS ?? 20000);
const WINDOW_MS = Number(process.env.SYNC_WINDOW_MS ?? 30_000);
const WAIT_MS = Number(process.env.SYNC_WAIT_MS ?? 240_000);
const DAY = 86_400_000;
const startedAt = new Date().toISOString();

/**
 * In every page from its first moment: the intervals between frames, the long tasks and the time of the last key,
 * all in epoch milliseconds so the script here can ask about any window of time.
 */
function watchInEveryPage() {
  const frames = [];
  const tasks = [];
  const origin = performance.timeOrigin;
  let last = 0;
  const tick = (t) => {
    if (last) frames.push([origin + t, t - last]);
    last = t;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) tasks.push([origin + e.startTime, e.duration]);
    }).observe({ type: 'longtask', buffered: true });
  } catch {
    /* a browser without the long tasks API reports none */
  }
  const slow = [];
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries())
        slow.push({
          at: Math.round(origin + e.startTime),
          ms: Math.round(e.duration),
          scripts: e.scripts.map(
            (x) => `${x.invoker} ${x.sourceURL.split('/').pop()}:${x.sourceCharPosition} ${Math.round(x.duration)} ms`
          )
        });
    }).observe({ type: 'long-animation-frame', buffered: true });
  } catch {
    /* a browser without the Long Animation Frames API names none */
  }
  addEventListener('keydown', () => (window.__keyAt = performance.now()), true);
  window.__watch = {
    /** The longest frames in a window, and the scripts that ran in them: what to look at when a long task shows */
    slowest: (from, to, n) =>
      slow
        .filter((e) => e.at >= from && e.at <= to)
        .sort((a, b) => b.ms - a.ms)
        .slice(0, n),
    summary(from, to) {
      const f = frames.filter(([at]) => at >= from && at <= to).map(([, d]) => d);
      const t = tasks.filter(([at]) => at >= from && at <= to).map(([, d]) => d);
      const sorted = [...f].sort((a, b) => a - b);
      const q = (p) => (sorted.length ? Math.round(sorted[Math.ceil(p * sorted.length) - 1] * 10) / 10 : null);
      return {
        frames: f.length,
        p50: q(0.5),
        p95: q(0.95),
        worst: sorted.length ? Math.round(sorted.at(-1) * 10) / 10 : null,
        over34: f.filter((x) => x > 34).length,
        longTasks: t.length,
        longTaskMs: Math.round(t.reduce((a, b) => a + b, 0)),
        longestMs: Math.round(Math.max(0, ...t))
      };
    }
  };
}

/** Every request to the sync endpoint: how many, how big, and how many ratings went out or came in */
function tapSync(context) {
  const tap = {
    requests: 0,
    upBytes: 0,
    downBytes: 0,
    failures: 0,
    lastFailure: null,
    firstAt: null,
    completedAt: null,
    sent: new Map(),
    pulled: new Map()
  };
  /** Only ratings older than this count: the ones the learner answers during the run are not the history */
  let cutoff = Infinity;
  /** The ratings that make the history complete on the server */
  let target = Infinity;
  const ratingsIn = (changes) => changes.filter((c) => c.k === 'review' && c.at < cutoff).length;
  const sum = (map) => [...map.values()].reduce((a, b) => a + b, 0);
  const isSync = (req) => req.method() === 'POST' && new URL(req.url()).pathname === '/api/v1/progress/sync';
  context.on('request', (req) => {
    if (!isSync(req)) return;
    tap.requests++;
    tap.firstAt ??= Date.now();
  });
  context.on('response', async (res) => {
    const req = res.request();
    if (!isSync(req)) return;
    try {
      const sizes = await req.sizes();
      tap.upBytes += sizes.requestBodySize;
      tap.downBytes += sizes.responseBodySize;
      if (res.status() !== 200) {
        tap.failures++;
        tap.lastFailure = `${res.status()} ${(await res.text()).slice(0, 160)}`;
        return;
      }
      const body = await res.json();
      const stored = new Set(body.stored.map((s) => s.id));
      for (const b of req.postDataJSON().push ?? []) if (stored.has(b.id)) tap.sent.set(b.id, ratingsIn(b.changes));
      for (const b of body.pull) tap.pulled.set(b.id, ratingsIn(b.changes));
      if (sum(tap.sent) >= target) tap.completedAt ??= Date.now();
    } catch {
      tap.failures++;
    }
  });
  return {
    tap,
    /** Counts from here: only ratings older than `before` are history, and `history` of them make it complete */
    reset(before, history) {
      Object.assign(tap, {
        requests: 0,
        upBytes: 0,
        downBytes: 0,
        failures: 0,
        lastFailure: null,
        firstAt: null,
        completedAt: null
      });
      tap.sent.clear();
      tap.pulled.clear();
      cutoff = before;
      target = history;
    },
    ratingsSent: () => sum(tap.sent)
  };
}

/**
 * The history of a phone on the release before sync, written straight into the account's database: card states
 * with the memory after the latest rating, ratings with the memory before them and none after, a few hidden cards
 * and monthly snapshots. Today's plan is left alone and the catalog keeps cards this phone never studied, so the
 * learner has cards to answer. The sync keys are cleared, as on a phone that has never synced.
 */
async function seedLegacyHistory(page, { cards, ratings, auto }) {
  return page.evaluate(
    async ({ cards: wantedCards, ratings: wantedRatings, auto }) => {
      const DAY = 86_400_000;
      const open = (name) =>
        new Promise((resolve, reject) => {
          const r = indexedDB.open(name);
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        });
      const get = (db, store, key) =>
        new Promise((resolve) => {
          const r = db.transaction(store).objectStore(store).get(key);
          r.onsuccess = () => resolve(r.result);
        });
      const dayKey = (ms) => {
        const d = new Date(ms);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      };
      const account = await get(await open('fluent-shell'), 'kv', 'account');
      const db = await open(`fluent-user-${account.id}`);
      const manifest = await (
        await fetch(document.querySelector('meta[name="fluent-release-manifest"]').content)
      ).json();
      const planned = new Set(((await get(db, 'meta', 'plan')) ?? {}).ids ?? []);
      const pool = (await (await fetch(manifest.content.catalog)).json()).cards
        .filter((card) => !planned.has(card.i))
        .slice(0, wantedCards);
      const settings = (await get(db, 'meta', 'settings')) ?? {};
      const now = Date.now();
      const memory = (id, j, at) => {
        const stability = Math.min(300, 1.5 * 1.8 ** j);
        return {
          stability,
          difficulty: 3 + ((j * 7) % 50) / 10,
          dueAt: new Date(at + stability * DAY),
          lastReviewAt: new Date(at),
          state: j === 0 ? 1 : 2,
          scheduleStatus: j === 0 ? 'learning' : 'review',
          cardId: id,
          reps: j + 1,
          lapses: Math.floor(j / 6),
          scheduledDays: Math.round(stability),
          learningStep: 0
        };
      };
      const states = [];
      const reviews = [];
      const each = Math.floor(wantedRatings / pool.length);
      const extra = wantedRatings - each * pool.length;
      pool.forEach((card, c) => {
        const n = each + (c < extra ? 1 : 0);
        let before = null;
        let last = now;
        for (let j = 0; j < n; j++) {
          // The card's ratings spread over two years and end at least two days ago; a minute apart across cards
          const at = now - 2 * DAY - Math.round(((n - 1 - j) / Math.max(1, n - 1)) * 700 * DAY) - c * 60_000;
          reviews.push({
            cardId: card.i,
            grade: j % 5 === 4 ? 1 : 3,
            at,
            day: dayKey(at),
            before,
            early: false,
            durationMs: 2500 + ((c * 31 + j * 17) % 5000)
          });
          before = memory(card.i, j, at);
          last = at;
        }
        const hidden = c % 100 === 99;
        states.push({
          id: card.i,
          memory: before,
          hidden,
          ...(hidden ? { hiddenAt: last + 1000 } : {}),
          updatedAt: last
        });
      });
      await new Promise((resolve, reject) => {
        const tx = db.transaction(['cards', 'reviews', 'snapshots', 'meta'], 'readwrite');
        tx.objectStore('cards').clear();
        tx.objectStore('reviews').clear();
        for (const s of states) tx.objectStore('cards').put(s);
        for (const r of reviews) tx.objectStore('reviews').add(r);
        for (let m = 1; m <= 20; m++)
          tx.objectStore('snapshots').put({
            day: dayKey(now - m * 30 * DAY),
            estimate: 400 + m * 5,
            studied: 300 + m * 4
          });
        // A phone that never synced has none of these
        tx.objectStore('meta').delete(IDBKeyRange.bound('sync:', 'sync:￿'));
        tx.objectStore('meta').put({ ...settings, autoSync: auto }, 'settings');
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      return { cards: states.length, ratings: reviews.length };
    },
    { cards, ratings, auto }
  );
}

const inPage = (page, fn, arg) => page.evaluate(fn, arg);

/** Every answer the phone has stored: a count, no records read */
const storedAnswers = (page) =>
  inPage(page, async () => {
    const name = (await indexedDB.databases()).map((d) => d.name ?? '').find((n) => n.startsWith('fluent-user-'));
    const db = await new Promise((resolve, reject) => {
      const r = indexedDB.open(name);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const n = await new Promise((resolve, reject) => {
      const r = db.transaction('reviews').objectStore('reviews').count();
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    db.close();
    return n;
  });

/** One answer on the open card (Knew it); resolves with the time to the answer being stored, in milliseconds */
async function answerOne(page) {
  // After the day's cards, Keep going brings the next round (decision 0110)
  const more = page.getByRole('button', { name: 'Learn 10 more', exact: true });
  if (await more.isVisible().catch(() => false)) await more.click();
  await cardAtRest(page);
  await showMeaning(page);
  const before = await storedAnswers(page);
  await page.keyboard.press('2');
  return inPage(
    page,
    async ({ before }) => {
      const name = (await indexedDB.databases()).map((d) => d.name ?? '').find((n) => n.startsWith('fluent-user-'));
      const db = await new Promise((resolve) => {
        const r = indexedDB.open(name);
        r.onsuccess = () => resolve(r.result);
      });
      const count = () =>
        new Promise((resolve) => {
          const r = db.transaction('reviews').objectStore('reviews').count();
          r.onsuccess = () => resolve(r.result);
        });
      const from = window.__keyAt ?? performance.now();
      while ((await count()) <= before) {
        if (performance.now() - from > 20_000) break;
        await new Promise((r) => setTimeout(r, 4));
      }
      db.close();
      return performance.now() - from;
    },
    { before }
  );
}

/** The learner answers a card every few seconds for `ms`; the window is what the frames and long tasks are read over */
async function studyFor(page, ms) {
  const answers = [];
  const from = Date.now();
  let answering = true;
  while (Date.now() - from < ms) {
    if (answering)
      try {
        answers.push(await answerOne(page));
      } catch {
        answering = false; // no card to answer: Fluent goes on alone
      }
    await wait(2500);
  }
  return { from, to: Date.now(), answers };
}

const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const round = (n) => Math.round(n * 10) / 10;
const summary = (page, from, to) => inPage(page, ([a, b]) => window.__watch.summary(a, b), [from, to]);
/** SYNC_FRAMES=8 prints the 8 longest frames of each window with the scripts that ran in them */
async function showSlowest(name, page, from, to) {
  const n = Number(process.env.SYNC_FRAMES ?? 0);
  if (!n) return;
  console.log(`-- longest frames: ${name}`);
  for (const f of await inPage(page, ([a, b, k]) => window.__watch.slowest(a, b, k), [from, to, n]))
    console.log(`   ${f.ms} ms  ${f.scripts.join(' | ').slice(0, 300)}`);
}
const traffic = ({ tap }) => ({
  requests: tap.requests,
  failures: tap.failures,
  upKb: round(tap.upBytes / 1024),
  downKb: round(tap.downBytes / 1024)
});

/** A phone on the release before sync with its history, signed in, the CPU slowed and the app opened again */
async function phoneWithHistory(browser, { auto }) {
  const context = await browser.newContext({ ...PHONE, baseURL: BASE });
  await context.addInitScript(watchInEveryPage);
  const synced = tapSync(context);
  const page = await context.newPage();
  const email = uniqueEmail('perf-sync');
  await signIn(page, email);
  await page.waitForSelector('article.card .hero');
  const seeded = await seedLegacyHistory(page, { cards: CARDS, ratings: RATINGS, auto });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOWDOWN });
  synced.reset(Date.now() - DAY, seeded.ratings);
  await page.reload();
  await page.waitForSelector('article.card .hero');
  await cardAtRest(page);
  return { context, page, synced, email, seeded };
}

const rows = [];
const browser = await chromium.launch(chromiumLaunchOptions());
try {
  // 1. Baseline: the history, nothing sent
  const baseline = await phoneWithHistory(browser, { auto: false });
  const quiet = await studyFor(baseline.page, WINDOW_MS);
  rows.push({
    name: `baseline: Save automatically off, ${round(WINDOW_MS / 1000)} s of answering (${baseline.seeded.ratings} ratings, ${baseline.seeded.cards} cards)`,
    answersGiven: quiet.answers.length,
    ...traffic(baseline.synced),
    ...(await summary(baseline.page, quiet.from, quiet.to))
  });
  await showSlowest('baseline', baseline.page, quiet.from, quiet.to);
  await baseline.context.close();
  if (process.env.SYNC_STOP === 'baseline') process.exit(0);

  // 2. The first round after an update, while the learner answers; then until every rating is on the server
  const { context, page, synced, email, seeded } = await phoneWithHistory(browser, { auto: true });
  const busy = await studyFor(page, WINDOW_MS);
  const during = await summary(page, busy.from, busy.to);
  const duringTraffic = traffic(synced);
  await showSlowest('first round', page, busy.from, busy.to);
  if (process.env.SYNC_STOP === 'first') process.exit(0);
  while (Date.now() - busy.from < WAIT_MS && synced.tap.completedAt === null) await wait(1000);
  rows.push({
    name: `first round after an update: Save automatically on, the same ${round(WINDOW_MS / 1000)} s of answering`,
    answersGiven: busy.answers.length,
    ...duringTraffic,
    ...during
  });
  rows.push({
    name: 'first round after an update: the whole history on the server',
    complete: synced.tap.completedAt !== null,
    secondsToAllRatings: synced.tap.completedAt ? round((synced.tap.completedAt - busy.from) / 1000) : null,
    ...traffic(synced)
  });

  // 3. An answer, with that history and everything saved
  const stored = [];
  for (let i = 0; i < 12; i++) {
    try {
      stored.push(await answerOne(page));
    } catch {
      break;
    }
  }
  rows.push({
    name: `an answer is stored (key to saved), median and slowest of ${stored.length}`,
    medianMs: stored.length ? round(median(stored)) : null,
    worstMs: stored.length ? round(Math.max(...stored)) : null
  });

  // What the account holds now
  const batches = await savedProgress(page);
  const kept = {
    batches: batches.length,
    changes: batches.reduce((n, b) => n + b.changes.length, 0),
    bytes: batches.reduce((n, b) => n + Buffer.byteLength(JSON.stringify(b.changes)), 0)
  };
  // The learner leaves the app: what is still waiting goes out as it hides, so the account holds every answer
  const flushed = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/progress/sync');
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await flushed;
  await wait(1000);

  // 4. A new phone signed in to the account
  const other = await browser.newContext({ ...PHONE, baseURL: BASE });
  await other.addInitScript(watchInEveryPage);
  const second = tapSync(other);
  const page2 = await other.newPage();
  const cdp2 = await other.newCDPSession(page2);
  await cdp2.send('Emulation.setCPUThrottlingRate', { rate: SLOWDOWN });
  const wanted = await storedAnswers(page);
  second.reset(Infinity, Infinity);
  const signInStart = Date.now();
  await signIn(page2, email);
  const cardAt = Date.now();
  const onFirstCard = await storedAnswers(page2);
  // The restore goes on after the first card when it takes longer than the wait: until every answer is here
  while (Date.now() - cardAt < WAIT_MS && (await storedAnswers(page2)) < wanted) await wait(1000);
  const restored = Date.now();
  const began = second.tap.firstAt ?? signInStart;
  rows.push({
    name: `a new phone signs in to the account (${wanted} answers to restore)`,
    complete: (await storedAnswers(page2)) >= wanted,
    secondsToFirstCard: round((cardAt - began) / 1000),
    answersOnFirstCard: onFirstCard,
    secondsToAllAnswers: round((restored - began) / 1000),
    ...traffic(second),
    ...(await summary(page2, began, restored))
  });
  await showSlowest('new phone', page2, began, restored);

  console.log(
    `CPU slowdown ${SLOWDOWN}x, viewport ${PHONE.viewport.width}x${PHONE.viewport.height}, headless Chromium, ` +
      `${seeded.cards} cards and ${seeded.ratings} ratings from the release before sync`
  );
  console.log(`The account keeps ${kept.batches} batches, ${kept.changes} changes, ${round(kept.bytes / 1024)} KB`);
  for (const row of rows) console.log(JSON.stringify(row));
  const report = {
    startedAt,
    revision: process.env.GITHUB_SHA ?? null,
    browser: browser.version(),
    cpuSlowdown: SLOWDOWN,
    viewport: PHONE.viewport,
    mode: 'Chromium keyboard, rAF and long tasks proxy; the Worker on the same machine',
    history: seeded,
    account: kept,
    rows
  };
  mkdirSync('build/quality', { recursive: true });
  writeFileSync('build/quality/progress-sync.json', JSON.stringify(report, null, 2) + '\n');
  await context.close();
  await other.close();
} finally {
  await browser.close();
}
