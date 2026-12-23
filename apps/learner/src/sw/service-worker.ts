/// <reference lib="webworker" />
/**
 * Fluent learner service worker (docs/architecture/cache-offline-release-spec.md).
 *
 *  - Navigation: serve the last committed HTML snapshot immediately. Never race the network.
 *  - Immutable objects: verified local copy first; on a miss fetch the full object, check SHA-256, store.
 *  - Updates: discover new public HTML in the background (at launch, and when the page comes back to the front or
 *    online), stage its release, download only missing required objects, and commit the new snapshot at the next
 *    navigation (a safe boundary). A candidate that cannot be staged yet is tried again, never refused for good,
 *    and the status says what it waits for: the download, a sign-in or room on the phone (decision 0106).
 *  - Health: a page that renders its first card acknowledges its snapshot; two unacknowledged boots
 *    roll back to the previous healthy snapshot and quarantine the candidate.
 *  - Downloads: one coordinator with priorities (current card, next two cards, update staging, bulk).
 *  - Cleanup: reachability-based garbage collection, never age-based.
 *  - Faults: a rollback, a refused download, a full phone, an installed app missing its own files, and the worker's
 *    own errors are kept for the app to count at its next start (decision 0116), never awaited on a fetch.
 *
 * This file answers pages, finds and installs releases, and cleans up. Beside it: `records.ts` (what is kept in
 * IndexedDB), `release-files.ts` (which files a release needs, fetched and checked), `downloads.ts` (the queue, the full
 * library, Smart download and the status), `faults.ts`, `reminders.ts` and `usage-upload.ts`.
 *
 * The script URL /sw.js is stable; it changes only for worker fixes, never per content release.
 */
import { LOCAL_DATA_SCHEMA, WORKER_PROTOCOL, type AssetEntry } from '@fluent/shared/release';
import { sha256Hex } from '@fluent/shared/digest';
import { documentHeaders } from '@fluent/shared/security';
import { byteRange, contentRange, contentTypeFor } from '@fluent/shared/served-files';
import { whileHeard } from '@fluent/shared/silence';
import { ASSET_CACHE, SW_PROTOCOL, type PageMessage, type WorkerMessage } from '../lib/release/sw-protocol.ts';
import { fileKind } from '../lib/usage/faults.ts';
import {
  broadcast,
  bulk,
  chooseBulk,
  inflight,
  libraryGoesOn,
  request,
  restoredBulk,
  startBulk,
  startSmart,
  status,
  updateBegins,
  updateStops
} from './downloads.ts';
import { noteFault } from './faults.ts';
import { needsConnectionPage } from './offline-page.ts';
import {
  control,
  forgetVerified,
  getRelease,
  kvSet,
  loadVerified,
  pin,
  pinned,
  pinOf,
  putRelease,
  type Control,
  type ReleaseRecord
} from './records.ts';
import {
  cachedResponse,
  commitControl,
  expectedIndex,
  filesOf,
  forgetIndex,
  heldListenLocales,
  HTML_CACHE,
  inventory,
  isStorageFull,
  manifestOf,
  pageOf,
  SNAPSHOT_PREFIX
} from './release-files.ts';
import './reminders.ts';
import './usage-upload.ts';

declare const self: ServiceWorkerGlobalScope;

const IMMUTABLE = ['/assets/', '/content/', '/releases/', '/audio/'];
const MAX_BOOT_ATTEMPTS = 2;

// ---------------------------------------------------------------------------------------------
// Fetch routing (spec 6.1)
// ---------------------------------------------------------------------------------------------

self.addEventListener('install', () => {
  // Worker code is backward compatible with stored metadata of the same protocol, so it may take over.
  void self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await self.clients.claim();
      await loadVerified();
      void discover();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const path = url.pathname;
  if (req.mode === 'navigate') {
    // /privacy is a page of the Worker's, not a screen of the app (decision 0022).
    if (
      path.startsWith('/admin') ||
      path.startsWith('/api/') ||
      path === '/sw.js' ||
      path === '/privacy' ||
      /\.[a-z0-9]+$/i.test(path)
    )
      return;
    event.respondWith(navigate(event));
    return;
  }
  // The admin PWA is online-only and outside the learner's offline guarantees (spec 0, A25).
  if (req.referrer && new URL(req.referrer).pathname.startsWith('/admin')) return;
  if (req.method === 'GET' && IMMUTABLE.some((p) => path.startsWith(p)) && !url.search) {
    event.respondWith(immutable(req, path));
  }
});

async function navigate(event: FetchEvent): Promise<Response> {
  try {
    let ctl = await control();
    // Safe boundary: a fresh navigation adopts a verified, staged release.
    if (ctl.candidate && ctl.candidate !== ctl.active) {
      const cand = await getRelease(ctl.candidate);
      if (cand?.state === 'ready') ctl = await promote(ctl, cand);
    }
    if (ctl.active) {
      const rec = await getRelease(ctl.active);
      if (rec?.state === 'active-unconfirmed') {
        rec.bootAttempts += 1;
        if (rec.bootAttempts > MAX_BOOT_ATTEMPTS && ctl.previous) {
          ctl = await rollback(ctl, rec);
          noteFault('rollback', null, '', rec.generation);
        } else {
          await putRelease(rec);
        }
      }
      const activeId = ctl.active;
      const html = activeId ? await pageOf(activeId) : undefined;
      if (html && activeId) {
        if (event.resultingClientId) void pin(event.resultingClientId, activeId);
        // The snapshot keeps only its bytes; security headers are added on every navigation.
        return new Response(html.body, {
          headers: documentHeaders({ 'X-Fluent-Publication': html.headers.get('X-Fluent-Publication') ?? '' })
        });
      }
      // An installed app without its own page: the browser removed it while its records stayed (decision 0116)
      noteFault('offline', null, 'page');
      // A look at the network keeps the same bytes again, for the next launch without a connection (R508)
      event.waitUntil(discover(true));
    }
  } catch (err) {
    console.warn('navigation fallback', err);
    noteFault('worker', err, 'navigate');
  }
  // No committed snapshot yet (first visit) or metadata damage: use the network.
  try {
    return await fetch(event.request);
  } catch {
    return new Response(needsConnectionPage(self.navigator.languages ?? []), {
      status: 503,
      headers: documentHeaders()
    });
  }
}

async function promote(ctl: Control, cand: ReleaseRecord): Promise<Control> {
  const current = await getRelease(ctl.active);
  const next: Control = {
    ...ctl,
    active: cand.snapshotId,
    // Keep the last healthy release as the rollback target.
    previous: current?.state === 'healthy' ? current.snapshotId : ctl.previous,
    candidate: null
  };
  await commitControl(next, [{ ...cand, state: 'active-unconfirmed', bootAttempts: 0 }]);
  return next;
}

async function rollback(ctl: Control, failed: ReleaseRecord): Promise<Control> {
  const next: Control = { ...ctl, active: ctl.previous, previous: null, candidate: null };
  await commitControl(next, [{ ...failed, state: 'quarantined' }]);
  return next;
}

async function immutable(req: Request, path: string): Promise<Response> {
  const range = req.headers.get('Range');
  let full = await cachedResponse(path);
  if (!full) {
    const expected = (await expectedIndex()).get(path);
    if (expected && (await request(expected, 0))) full = await cachedResponse(path);
    if (!full) {
      // Unknown or unverifiable object: pass through without storing it as a trusted dependency.
      if (path.startsWith('/audio/')) return fetch(req);
      const { signal, read } = whileHeard();
      return fetch(req, { signal }).then(read, (err: unknown) => {
        // A file the app needs was neither on the phone nor reachable; a clip not downloaded is not a fault (0116)
        noteFault('offline', err, fileKind(path));
        throw err;
      });
    }
  }
  if (range && path.startsWith('/audio/')) return sliceRange(full, range);
  return full;
}

/** Serves a single byte range from a complete cached object, as media elements expect (spec 6.2). */
async function sliceRange(full: Response, header: string): Promise<Response> {
  const bytes = await full.arrayBuffer();
  const size = bytes.byteLength;
  const range = byteRange(header, size);
  if (!range || range === 'invalid') {
    return new Response(null, { status: 416, headers: { 'Content-Range': contentRange(null, size) } });
  }
  return new Response(bytes.slice(range.offset, range.offset + range.length), {
    status: 206,
    headers: {
      'Content-Type': full.headers.get('Content-Type') ?? contentTypeFor('.mp3'),
      'Content-Range': contentRange(range, size),
      'Content-Length': String(range.length),
      'Accept-Ranges': 'bytes'
    }
  });
}

// ---------------------------------------------------------------------------------------------
// Discovery and staging (spec 6, 7)
// ---------------------------------------------------------------------------------------------

let discovering: Promise<void> | null = null;
/** Whether the look in progress may begin a first installation */
let discoveringInstall = false;
let lastDiscovery = 0;

function meta(html: string, name: string): string | null {
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp -- name is one of our own constants
  const re = new RegExp(`<meta\\s+name="${name}"\\s+content="([^"]*)"`, 'i');
  return re.exec(html)?.[1] ?? null;
}

/**
 * Looks for a new release and downloads it. `install` comes only from the signed-in app's setup: the Worker serves
 * releases without a session (decision 0113), so a phone with nothing installed yet waits for it, and someone who never
 * signs in downloads nothing. A first installation that stopped halfway, and every update, go on at any look.
 */
function discover(force = false, install = false): Promise<void> {
  // The app's setup arriving during a look that may not install looks again right after it
  if (discovering) return install && !discoveringInstall ? discovering.then(() => discover(true, true)) : discovering;
  if (!force && Date.now() - lastDiscovery < 60_000) return Promise.resolve();
  discoveringInstall = install;
  discovering = (async () => {
    lastDiscovery = Date.now();
    updateStops(null);
    try {
      const before = await control();
      if (!before.active && !before.candidate && !install) return;
      // Someone waits for a first installation, nobody for an update (0592)
      const waited = () => !before.active;
      // A worker-initiated request is not intercepted by this worker's navigation handler. A page that stops halfway
      // would otherwise hold every later check (decision 0106).
      const { signal, read } = whileHeard(waited);
      const res = await fetch('/', {
        cache: 'no-cache',
        credentials: 'same-origin',
        signal,
        headers: { Accept: 'text/html' }
      });
      if (res.status !== 200 || !(res.headers.get('Content-Type') ?? '').startsWith('text/html') || res.redirected)
        return;
      const html = await read(res).text();
      const generation = Number(meta(html, 'fluent-publication'));
      const manifestUrl = meta(html, 'fluent-release-manifest');
      const manifestSha = meta(html, 'fluent-release-manifest-sha256');
      if (
        !Number.isSafeInteger(generation) ||
        generation < 1 ||
        !manifestUrl?.startsWith('/releases/') ||
        !/^[0-9a-f]{64}$/.test(manifestSha ?? '')
      )
        return;
      await collecting?.catch(() => undefined);
      const ctl = await control();
      if (generation < ctl.highestGeneration) return; // stale edge response: never downgrade
      const snapshotId = await sha256Hex(html);
      const existing = await getRelease(snapshotId);
      // Only a release that failed to start is refused for good. Workers before decision 0055 (generation 3) also
      // refused one whose download a dropped connection cut off (R51), which never started: take that one afresh (R113).
      if (existing?.state === 'quarantined' && existing.bootAttempts > 0) return;
      if (existing?.state !== 'quarantined' && (snapshotId === ctl.active || snapshotId === ctl.candidate)) {
        if (snapshotId === ctl.candidate) await stage(snapshotId, waited);
        // The page of the release in use, gone while its records stayed, is kept again below with the same bytes
        // (R508). A phone too full to keep it still opens online, and the next look tries again.
        if (snapshotId === ctl.candidate || (await pageOf(snapshotId))) return;
      }
      await (
        await caches.open(HTML_CACHE)
      ).put(
        SNAPSHOT_PREFIX + snapshotId,
        new Response(html, {
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Fluent-Publication': String(generation) }
        })
      );
      if (snapshotId === ctl.active && existing?.state !== 'quarantined') return;
      const rec: ReleaseRecord = {
        snapshotId,
        generation,
        manifestUrl,
        manifestSha: manifestSha!,
        state: 'staging',
        bootAttempts: 0
      };
      await commitControl(
        { ...ctl, candidate: snapshotId, highestGeneration: Math.max(ctl.highestGeneration, generation) },
        [rec]
      );
      await stage(snapshotId, waited);
    } catch (err) {
      // A full phone cannot keep even the new release's page (R110)
      if (isStorageFull(err)) updateStops('space');
      else console.warn('discovery failed', err);
    } finally {
      discovering = null;
      void broadcast();
    }
  })();
  return discovering;
}

async function stage(snapshotId: string, waited: () => boolean): Promise<void> {
  const rec = await getRelease(snapshotId);
  if (!rec || rec.state !== 'staging') return;
  updateBegins();
  if (!(await request(manifestOf(rec), 3))) return updateStops();
  // A release that cannot be read or used yet stays the candidate, and the next check tries it again: a dropped
  // connection heals, and a release made for a newer worker is taken once the browser has installed that worker
  // (R51, decision 0055). Only a release that fails to start is refused for good (rollback()).
  const inv = await inventory(rec, waited);
  if (
    !inv ||
    inv.manifest.minWorkerProtocol > WORKER_PROTOCOL ||
    inv.manifest.localDataSchema.readMin > LOCAL_DATA_SCHEMA.write
  ) {
    // A manifest this worker cannot read or use may be made for a newer one: ask the browser for it now, not only at
    // the next launch, so an app that is only ever brought back to the front still gets it (decision 0106).
    void self.registration.update().catch(() => undefined);
    return;
  }
  const m = inv.manifest;
  // The Listen indexes of the languages this phone already listens in come with the release: Listen then opens offline
  // after the switch, and the cleanup knows which of its recordings the new release still uses (R290, R295).
  const listening = await heldListenLocales(await getRelease((await control()).active));
  const listenIndexes = listening
    .map((locale) => m.assets.find((a) => a.url === m.content.listen?.locales[locale]))
    .filter((a): a is AssetEntry => !!a);
  const results = await Promise.all([...inv.required, ...listenIndexes].map((a) => request(a, 3)));
  if (results.some((ok) => !ok)) return updateStops(); // incomplete: keep the working release and resume later
  const ctl = await control();
  if (!ctl.active) {
    // First installation: the running page already proved this release, so it starts healthy.
    await commitControl({ ...ctl, active: snapshotId, candidate: null }, [{ ...rec, state: 'healthy' }]);
    // Download library was tapped during setup (R48).
    if (bulk === 'running') void startBulk();
  } else {
    await putRelease({ ...rec, state: 'ready' });
  }
  void broadcast();
}

// ---------------------------------------------------------------------------------------------
// Health and cleanup (spec 7, 10.2)
// ---------------------------------------------------------------------------------------------

async function acknowledge(clientId: string): Promise<void> {
  const snapshotId = await pinOf(clientId);
  const ctl = await control();
  if (!snapshotId || snapshotId !== ctl.active) return;
  const rec = await getRelease(snapshotId);
  if (rec?.state === 'active-unconfirmed') {
    await putRelease({ ...rec, state: 'healthy', bootAttempts: 0 });
    setTimeout(collectGarbage, 10_000);
  }
}

/**
 * The cleanup after a release proves itself. It and a look for a new release take turns: the files of a release that
 * arrives halfway belong to none it knows, and it would delete them (R581).
 */
let collecting: Promise<void> | null = null;

function collectGarbage(): void {
  if (collecting || discovering) return;
  collecting = sweep().finally(() => (collecting = null));
}

async function sweep(): Promise<void> {
  const ctl = await control();
  const roots = new Set(
    [ctl.active, ctl.previous, ctl.candidate, ...(await pinned('readwrite'))].filter((x): x is string => !!x)
  );
  const reachable = new Set<string>();
  for (const id of roots) {
    const rec = await getRelease(id);
    const inv = await inventory(rec);
    if (!rec || !inv) return; // uncertain ownership: repair first, never sweep blindly
    reachable.add(rec.manifestUrl);
    for (const file of filesOf(inv)) reachable.add(file.url);
  }
  const cache = await caches.open(ASSET_CACHE);
  const keys = await cache.keys();
  const removed: string[] = [];
  for (const req of keys) {
    const path = new URL(req.url).pathname;
    if (reachable.has(path) || inflight.has(path)) continue;
    await cache.delete(req);
    removed.push(path);
  }
  await forgetVerified(removed);
  const htmlCache = await caches.open(HTML_CACHE);
  for (const req of await htmlCache.keys()) {
    const id = new URL(req.url).pathname.slice(SNAPSHOT_PREFIX.length);
    if (!roots.has(id)) await htmlCache.delete(req);
  }
  forgetIndex();
}

// ---------------------------------------------------------------------------------------------
// Messages from pages
// ---------------------------------------------------------------------------------------------

self.addEventListener('message', (event) => {
  const msg = event.data as PageMessage & { protocol?: number };
  if (!msg || msg.protocol !== SW_PROTOCOL || typeof msg.type !== 'string') return;
  const port = event.ports[0];
  const source = event.source as Client | null;
  /** Answers at once, and keeps the worker alive for as long as a download it started goes on */
  const reply = async (download?: Promise<void>) => {
    port?.postMessage({ type: 'status', status: await status() } satisfies WorkerMessage);
    return download;
  };

  const work = (async () => {
    switch (msg.type) {
      case 'status':
      case 'setup':
        await restoredBulk;
        if (msg.type === 'setup') await discover(true, true);
        return reply(libraryGoesOn(msg.type === 'setup') ? startBulk() : undefined);
      case 'check-update':
        await discover(true);
        return reply();
      case 'discover':
        await discover();
        return;
      case 'booted':
        if (source) await acknowledge(source.id);
        void discover();
        return;
      case 'want': {
        if (!Array.isArray(msg.items) || ![0, 1, 2].includes(msg.priority)) return;
        const known = await expectedIndex();
        for (const it of msg.items.slice(0, 12)) {
          const file = known.get(it.url);
          if (file && file.sha256 === it.sha256) void request(file, msg.priority);
        }
        return;
      }
      case 'smart':
        if (source && Array.isArray(msg.ids)) await startSmart(msg.ids, msg.allowCellular === true, source.id);
        return;
      case 'bulk':
        await restoredBulk;
        return reply(chooseBulk(msg.action === 'start', !!msg.allowCellular));
      case 'reminder-copy':
        if (typeof msg.title === 'string' && typeof msg.body === 'string')
          await kvSet('reminderCopy', { title: msg.title.slice(0, 80), body: msg.body.slice(0, 200) });
        return reply();
    }
  })();
  event.waitUntil(
    work.catch((err) => port?.postMessage({ type: 'error', message: String(err) } satisfies WorkerMessage))
  );
});
