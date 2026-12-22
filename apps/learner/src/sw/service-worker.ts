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
 * The script URL /sw.js is stable; it changes only for worker fixes, never per content release.
 */
import {
  validateManifest,
  WORKER_PROTOCOL,
  LOCAL_DATA_SCHEMA,
  type AssetEntry,
  type ListenLocale,
  type ReleaseManifest
} from '@fluent/shared/release';
import { clipRefs, type AudioIndexShard, type ListenIndexShard } from '@fluent/shared/catalog';
import {
  ASSET_CACHE,
  SW_PROTOCOL,
  type BulkState,
  type PageMessage,
  type SwStatus,
  type WantItem,
  type WorkerMessage
} from '../lib/release/sw-protocol.ts';
import { openOnce, requestResult, transactionDone } from '../lib/storage/idb.ts';
import { codePlace, eventPlace, faultName, fileKind } from '../lib/usage/faults.ts';
import { addUnclaimed, uploadIfDue } from '../lib/usage/usage-store.ts';
import { USAGE_SYNC_TAG, type FaultKind } from '@fluent/shared/usage';
import { libraryFits, PACKS_AT_ONCE, transfer } from './library-transfer.ts';
import { libraryPacks, missingRuns, type LibraryPack } from '@fluent/shared/library-packs';
import { smartBatches, smartRoom } from './smart-download.ts';
import { needsConnectionPage } from './offline-page.ts';
import { sha256Hex } from '@fluent/shared/digest';
import { documentHeaders } from '@fluent/shared/security';
import { HOUR_MS, DAY_MS, pause } from '@fluent/shared/time';
import { byteRange, contentRange, contentTypeFor } from '@fluent/shared/served-files';

declare const self: ServiceWorkerGlobalScope;

const HTML_CACHE = 'fluent-html-v1';
const IMMUTABLE = ['/assets/', '/content/', '/releases/', '/audio/'];
const SNAPSHOT_PREFIX = '/__fluent/snapshot/';
/** Listen's optional indexes (content/listen-<voice>-<locale>.<sha>.json), loaded only when Listen opens */
const LISTEN_SHARD_PREFIX = '/content/listen-';
/**
 * Downloads in flight at once. HTTP/2 and HTTP/3 carry them all on one connection, so several in flight hide each
 * other's round trip instead of waiting for it; two stay free for the card on screen (decision 0073).
 */
const MAX_CONCURRENT = 6;
const BULK_SLOTS = 4;
const MAX_BOOT_ATTEMPTS = 2;

type ReleaseState = 'staging' | 'ready' | 'active-unconfirmed' | 'healthy' | 'quarantined';

interface ReleaseRecord {
  snapshotId: string;
  generation: number;
  manifestUrl: string;
  manifestSha: string;
  state: ReleaseState;
  bootAttempts: number;
  createdAt: number;
}

interface Control {
  active: string | null;
  previous: string | null;
  candidate: string | null;
  highestGeneration: number;
}

interface Verified {
  url: string;
  sha256: string;
  bytes: number;
}

// ---------------------------------------------------------------------------------------------
// IndexedDB: release metadata. Bytes always live in Cache Storage and are written first.
// ---------------------------------------------------------------------------------------------

/** Release records: a refused open is tried again at the next call, never kept as the answer (openOnce) */
const db = openOnce('fluent-release', 1, (d) => {
  d.createObjectStore('kv');
  d.createObjectStore('releases', { keyPath: 'snapshotId' });
  d.createObjectStore('verified', { keyPath: 'url' });
  d.createObjectStore('pins');
});

async function kvGet<T>(key: string): Promise<T | undefined> {
  const d = await db();
  return requestResult(d.transaction('kv').objectStore('kv').get(key)) as Promise<T | undefined>;
}

async function kvSet(key: string, value: unknown): Promise<void> {
  const d = await db();
  const tx = d.transaction('kv', 'readwrite');
  tx.objectStore('kv').put(value, key);
  await transactionDone(tx);
}

async function getRelease(id: string | null): Promise<ReleaseRecord | undefined> {
  if (!id) return undefined;
  const d = await db();
  return requestResult(d.transaction('releases').objectStore('releases').get(id)) as Promise<ReleaseRecord | undefined>;
}

async function putRelease(rec: ReleaseRecord): Promise<void> {
  const d = await db();
  const tx = d.transaction('releases', 'readwrite');
  tx.objectStore('releases').put(rec);
  await transactionDone(tx);
}

const EMPTY_CONTROL: Control = { active: null, previous: null, candidate: null, highestGeneration: 0 };
async function control(): Promise<Control> {
  return { ...EMPTY_CONTROL, ...((await kvGet<Control>('control')) ?? {}) };
}

/** Commits release control and release states in one transaction: the atomic pointer switch. */
async function commitControl(next: Control, releases: ReleaseRecord[]): Promise<void> {
  const d = await db();
  const tx = d.transaction(['kv', 'releases'], 'readwrite');
  tx.objectStore('kv').put(next, 'control');
  for (const r of releases) tx.objectStore('releases').put(r);
  await transactionDone(tx);
  indexCache = null;
}

const verified = new Map<string, Verified>();
let verifiedLoaded: Promise<void> | null = null;
function loadVerified(): Promise<void> {
  verifiedLoaded ??= (async () => {
    const d = await db();
    const all = (await requestResult(d.transaction('verified').objectStore('verified').getAll())) as Verified[];
    for (const v of all) verified.set(v.url, v);
  })();
  return verifiedLoaded;
}

async function markVerified(v: Verified): Promise<void> {
  verified.set(v.url, v);
  const d = await db();
  const tx = d.transaction('verified', 'readwrite');
  tx.objectStore('verified').put(v);
  await transactionDone(tx);
}

async function forgetVerified(urls: string[]): Promise<void> {
  if (!urls.length) return;
  const d = await db();
  const tx = d.transaction('verified', 'readwrite');
  for (const u of urls) {
    verified.delete(u);
    tx.objectStore('verified').delete(u);
  }
  await transactionDone(tx);
}

// ---------------------------------------------------------------------------------------------
// Hashing and verified storage
// ---------------------------------------------------------------------------------------------

class AuthRequired extends Error {}
class IntegrityError extends Error {}

/** The phone has no room left for Fluent: Cache Storage or IndexedDB refused a write */
const isStorageFull = (err: unknown) => err instanceof DOMException && err.name === 'QuotaExceededError';

/** A pause or an expired session stops the whole download, including individual clips. */
function usableResponse(res: Response, library: boolean, status: number): boolean {
  if (library && res.status === 503 && res.headers.get('Retry-After') === '3600') throw new LibraryPause();
  if (res.status === 401) throw new AuthRequired();
  return res.status === status && !res.redirected && res.type === 'basic';
}

/**
 * Fetches a complete object, verifies its digest and stores it. Never stores unverified bytes.
 *
 * Every object's address names its bytes, so a copy the browser already holds is the object: the default cache mode
 * uses it with no request at all (0306). Cache Storage owns the verified recordings, so they skip a second copy in
 * the HTTP cache. A held copy that fails the digest was damaged on the phone and is fetched once more past it.
 */
async function fetchAndStore(
  url: string,
  expectedSha: string,
  priority: RequestPriority = 'auto',
  library = false,
  mode: RequestCache = url.startsWith('/audio/') ? 'no-store' : 'default'
): Promise<Response> {
  const res = await fetch(url, {
    credentials: 'same-origin',
    cache: mode,
    priority,
    ...(library ? { headers: { 'X-Fluent-Download': 'library' } } : {})
  });
  if (!usableResponse(res, library, 200)) throw new Error(`${url}: HTTP ${res.status}`);
  const bytes = await res.arrayBuffer();
  const actual = await sha256Hex(bytes);
  if (actual !== expectedSha) {
    if (mode === 'default') return fetchAndStore(url, expectedSha, priority, library, 'reload');
    throw new IntegrityError(`${url}: digest mismatch`);
  }
  return keepVerified(url, bytes, actual);
}

/** Stores bytes whose digest was just checked, with their receipt. */
async function keepVerified(url: string, bytes: ArrayBuffer, sha256: string): Promise<Response> {
  const stored = new Response(bytes, {
    status: 200,
    headers: { 'Content-Type': contentTypeFor(url), 'Content-Length': String(bytes.byteLength), ETag: `"${sha256}"` }
  });
  const cache = await caches.open(ASSET_CACHE);
  await cache.put(url, stored.clone());
  await markVerified({ url, sha256, bytes: bytes.byteLength });
  // A Listen index now held locally makes its clips known: rebuild the inventories that list them.
  if (url.startsWith(LISTEN_SHARD_PREFIX)) {
    inventories.clear();
    indexCache = null;
  }
  return stored;
}

/**
 * Fetches the recordings this phone lacks from one library pack, one byte range per run of missing neighbours, and
 * stores each recording on its own, verified, exactly as if it had come alone (decision 0351). Answers false when
 * the pack cannot help, for example a release published before packs or a pack the site lacks: its recordings then
 * come one by one.
 */
async function fetchPack(pack: LibraryPack, urlOf: Map<string, string>): Promise<boolean> {
  const runs = missingRuns(pack, (sha) => verified.get(urlOf.get(sha)!)?.sha256 === sha);
  for (const run of runs) {
    const first = run[0]!;
    const end = run.at(-1)!.offset + run.at(-1)!.bytes;
    const whole = run.length === pack.clips.length;
    const res = await fetch(pack.url, {
      credentials: 'same-origin',
      cache: 'no-store',
      priority: 'low',
      headers: { 'X-Fluent-Download': 'library', ...(whole ? {} : { Range: `bytes=${first.offset}-${end - 1}` }) }
    });
    if (!usableResponse(res, true, whole ? 200 : 206)) return false;
    const bytes = await res.arrayBuffer();
    // A broken stream can also resolve with just the first bytes. Use the same recovery as a rejected read.
    const expected = end - first.offset;
    if (bytes.byteLength < expected) throw new Error();
    if (bytes.byteLength > expected) return false;
    for (const clip of run) {
      const part = bytes.slice(clip.offset - first.offset, clip.offset - first.offset + clip.bytes);
      if ((await sha256Hex(part)) !== clip.sha256) return false;
      await keepVerified(urlOf.get(clip.sha256)!, part, clip.sha256);
    }
    onProgress();
  }
  return true;
}

async function cachedResponse(url: string): Promise<Response | undefined> {
  const cache = await caches.open(ASSET_CACHE);
  return cache.match(url);
}

// ---------------------------------------------------------------------------------------------
// Download coordinator: one queue, deduplicated by URL, prioritized (spec 9.4)
// P0 current card / user request, P1 next card, P2 second card, P3 update staging, P4 bulk, P5 Smart download
// ---------------------------------------------------------------------------------------------

interface Job {
  url: string;
  sha256: string;
  bytes: number;
  priority: number;
  promise: Promise<boolean>;
  resolve: (ok: boolean) => void;
}

const queue: Job[] = [];
const inflight = new Map<string, Job>();
let running = 0;
let runningBulk = 0;
/** The Worker refused a download because this phone's session has ended (HTTP 401) */
let authBlocked = false;
/** A download could not be stored because the phone is out of space */
let storageFull = false;
/**
 * Why the last look for a new release found one and could not keep it (decision 0106): the Worker refused it (the
 * session has ended) or the phone had no room. Before 0106 both were silent, and Check for updates said "up to date".
 */
let updateStopped: 'sign-in' | 'space' | null = null;

function request(item: WantItem, priority: number): Promise<boolean> {
  const existing = inflight.get(item.url) ?? queue.find((j) => j.url === item.url);
  if (existing) {
    if (priority < existing.priority) existing.priority = priority;
    pump();
    return existing.promise;
  }
  let resolve!: (ok: boolean) => void;
  const promise = new Promise<boolean>((r) => (resolve = r));
  const pending = { ...item, priority, promise, resolve };
  // Only transfer() admits library files, a window at a time. Never fill the study and update slots (0303).
  if (priority === 4) startJob(pending);
  else {
    queue.push(pending);
    pump();
  }
  return promise;
}

function pump(): void {
  queue.sort((a, b) => a.priority - b.priority);
  while (running < MAX_CONCURRENT && queue.length) {
    const idx = queue.findIndex((j) => j.priority < 3 || (j.priority >= 3 && runningBulk < BULK_SLOTS));
    if (idx < 0) break;
    const job = queue.splice(idx, 1)[0]!;
    startJob(job);
  }
}

function startJob(job: Job): void {
  // Release the original slot even if a learner asks for this URL during a download (R54).
  const shared = job.priority !== 4;
  const background = shared && job.priority >= 3;
  if (shared) running++;
  if (background) runningBulk++;
  inflight.set(job.url, job);
  void runJob(job).finally(() => {
    inflight.delete(job.url);
    if (background) runningBulk--;
    if (shared) {
      running--;
      pump();
    }
  });
}

/**
 * The priority the browser sends to Cloudflare with the request (HTTP/3 priorities, RFC 9218): the card on screen
 * first, updates and Download library after it (decision 0073). A browser without the hint ignores it.
 */
function fetchPriority(priority: number): RequestPriority {
  return priority === 0 ? 'high' : priority >= 3 ? 'low' : 'auto';
}

async function runJob(job: Job): Promise<void> {
  await loadVerified();
  const have = verified.get(job.url);
  if (have?.sha256 === job.sha256 && (await cachedResponse(job.url))) {
    job.resolve(true);
    return;
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    if (job.priority === 4 && !bulkMayRun()) break;
    try {
      await fetchAndStore(
        job.url,
        job.sha256,
        fetchPriority(job.priority),
        job.priority === 4 && job.url.startsWith('/audio/')
      );
      job.resolve(true);
      onProgress();
      return;
    } catch (err) {
      if (stopsDownload(err, job.priority === 4, job.url)) break;
      if (job.priority === 5) break; // The next study window can retry a speculative download.
      await retryDelay(attempt);
    }
  }
  job.resolve(false);
}

/** Records why a download failed. True when trying the same download again cannot help now. */
function stopsDownload(err: unknown, library: boolean, url: string): boolean {
  if (err instanceof LibraryPause) {
    if (bulk === 'running') {
      bulkRetryAt = Date.now() + HOUR_MS;
      setBulkState('paused');
      scheduleBulk();
    }
    return true;
  }
  if (err instanceof AuthRequired) {
    authBlocked = true;
    return true;
  }
  if (err instanceof IntegrityError) {
    noteFault('integrity', null, fileKind(url), 'candidate');
    return true; // a deployment fault: never retry into a poisoned store
  }
  if (isStorageFull(err)) {
    // Trying again fills nothing: the status says so until the next check finds room (R110, decision 0106)
    storageFull = true;
    if (library && bulk === 'running') setBulkState('space');
    noteFault('space', err, 'download', 'candidate');
    return true;
  }
  if (!navigator.onLine) {
    if (library && bulk === 'running') setBulkState('offline');
    return true;
  }
  return false;
}

const retryDelay = (attempt: number) => pause(Math.min(30_000, 1000 * 2 ** attempt) * (0.8 + Math.random() * 0.4));

/** A pack still under way when the download resumes is awaited, never fetched a second time. */
const packsInFlight = new Map<string, Promise<boolean>>();
function startPack(pack: LibraryPack, urlOf: Map<string, string>): Promise<boolean> {
  let running = packsInFlight.get(pack.url);
  if (!running) {
    running = runPack(pack, urlOf).finally(() => packsInFlight.delete(pack.url));
    packsInFlight.set(pack.url, running);
  }
  return running;
}

/** One library pack, tried like a single download; if the pack cannot help, its recordings come one by one. */
async function runPack(pack: LibraryPack, urlOf: Map<string, string>): Promise<boolean> {
  for (let attempt = 0; attempt < 4; attempt++) {
    if (!bulkMayRun()) return false;
    try {
      if (await fetchPack(pack, urlOf)) return true;
      break;
    } catch (err) {
      if (stopsDownload(err, true, pack.url)) return false;
      await retryDelay(attempt);
    }
  }
  const left = pack.clips
    .map((c) => ({ url: urlOf.get(c.sha256)!, sha256: c.sha256, bytes: c.bytes }))
    .filter((c) => verified.get(c.url)?.sha256 !== c.sha256);
  return (await Promise.all(left.map((c) => request(c, 4)))).every(Boolean);
}

// ---------------------------------------------------------------------------------------------
// Release inventory index: what each protected release needs
// ---------------------------------------------------------------------------------------------

interface ReleaseInventory {
  manifest: ReleaseManifest;
  required: AssetEntry[];
  clips: AudioIndexShard['clips'];
  /** Study's clips: what Full library downloads */
  optional: { url: string; sha256: string; bytes: number }[];
  /** Whether the release also publishes Study's clips in library packs (decision 0351) */
  packs: boolean;
  /**
   * Listen's clips in the languages whose index this phone holds (it fetched them when Listen opened): verified on
   * download and kept by cleanup, never part of Full library (decision 0051).
   */
  listen: { url: string; sha256: string; bytes: number }[];
}

const inventories = new Map<string, Promise<ReleaseInventory | null>>();
let indexCache: Map<string, { sha256: string; bytes: number }> | null = null;

async function readJson<T>(url: string, sha: string): Promise<T> {
  let res = await cachedResponse(url);
  if (!res) res = await fetchAndStore(url, sha);
  return (await res.json()) as T;
}

async function inventory(rec: ReleaseRecord | undefined): Promise<ReleaseInventory | null> {
  if (!rec) return null;
  let p = inventories.get(rec.snapshotId);
  if (!p) {
    p = (async () => {
      try {
        const manifest = validateManifest(await readJson<unknown>(rec.manifestUrl, rec.manifestSha));
        const audioEntry = manifest.assets.find((a) => a.url === manifest.content.audioIndex)!;
        const audio = await readJson<AudioIndexShard>(audioEntry.url, audioEntry.sha256);
        const ref = ([url, sha256, bytes]: [string, string, number]) => ({ url, sha256, bytes });
        const optional = clipRefs(audio).map(ref);
        const listen: ReleaseInventory['listen'] = [];
        for (const url of Object.values(manifest.content.listen?.locales ?? {})) {
          const held = await cachedResponse(url);
          if (held) listen.push(...clipRefs((await held.json()) as ListenIndexShard).map(ref));
        }
        return {
          manifest,
          required: manifest.assets.filter((a) => a.required),
          clips: audio.clips,
          optional,
          packs: audio.packs === 1,
          listen
        };
      } catch {
        return null;
      }
    })();
    inventories.set(rec.snapshotId, p);
    void p.then((v) => v === null && inventories.delete(rec.snapshotId));
  }
  return p;
}

/** The languages whose Listen index this phone holds for a release */
async function heldListenLocales(rec: ReleaseRecord | undefined): Promise<ListenLocale[]> {
  const locales = (await inventory(rec))?.manifest.content.listen?.locales ?? {};
  const held: ListenLocale[] = [];
  for (const [locale, url] of Object.entries(locales) as [ListenLocale, string][])
    if (await cachedResponse(url)) held.push(locale);
  return held;
}

/** Expected digests for every URL reachable from a protected release. */
async function expectedIndex(): Promise<Map<string, { sha256: string; bytes: number }>> {
  if (indexCache) return indexCache;
  const ctl = await control();
  const map = new Map<string, { sha256: string; bytes: number }>();
  for (const id of [ctl.active, ctl.candidate, ctl.previous, ...(await livePinned())]) {
    const rec = await getRelease(id);
    if (!rec) continue;
    map.set(rec.manifestUrl, { sha256: rec.manifestSha, bytes: 0 });
    const inv = await inventory(rec);
    if (!inv) continue;
    for (const a of inv.required) map.set(a.url, a);
    for (const a of inv.manifest.assets) map.set(a.url, a);
    for (const a of inv.optional) map.set(a.url, a);
    for (const a of inv.listen) map.set(a.url, a);
  }
  indexCache = map;
  return map;
}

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
  /** The installed release whose page is gone: the network answer may give it back (R508) */
  let lost: string | null = null;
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
      const html = activeId ? await (await caches.open(HTML_CACHE)).match(SNAPSHOT_PREFIX + activeId) : undefined;
      if (html && activeId) {
        if (event.resultingClientId) void pin(event.resultingClientId, activeId);
        // The snapshot keeps only its bytes; security headers are added on every navigation.
        return new Response(html.body, {
          status: 200,
          headers: documentHeaders({ 'X-Fluent-Publication': html.headers.get('X-Fluent-Publication') ?? '' })
        });
      }
      // An installed app without its own page: the browser removed it while its records stayed (decision 0116)
      noteFault('offline', null, 'page');
      lost = activeId;
    }
  } catch (err) {
    console.warn('navigation fallback', err);
    noteFault('worker', err, 'navigate');
  }
  // No committed snapshot yet (first visit) or metadata damage: use the network.
  try {
    const res = await fetch(event.request);
    if (lost) event.waitUntil(keepPageAgain(lost, res.clone()));
    return res;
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
    if (expected && expected.sha256) {
      const ok = await request({ url: path, sha256: expected.sha256, bytes: expected.bytes }, 0);
      if (ok) full = await cachedResponse(path);
    }
    if (!full) {
      // Unknown or unverifiable object: pass through without storing it as a trusted dependency.
      return fetch(req).catch((err: unknown) => {
        // A file the app needs was neither on the phone nor reachable; a clip not downloaded is not a fault (0116)
        if (!path.startsWith('/audio/')) noteFault('offline', err, fileKind(path));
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

/** Keeps a release's page under its id. The id is the SHA-256 of these bytes, so only that release's page fits. */
async function keepPage(snapshotId: string, html: string): Promise<void> {
  await (
    await caches.open(HTML_CACHE)
  ).put(
    SNAPSHOT_PREFIX + snapshotId,
    new Response(html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'X-Fluent-Publication': meta(html, 'fluent-publication') ?? ''
      }
    })
  );
}

const hasPage = async (snapshotId: string) =>
  !!(await (await caches.open(HTML_CACHE)).match(SNAPSHOT_PREFIX + snapshotId));

/**
 * An installed release whose page the browser no longer has opens from the network (R508). When the network sends
 * the same bytes, they are kept again, so the next launch without a connection opens too. Nothing changes which
 * release is active. A phone too full to keep them still opens online, and tries again at the next launch.
 */
async function keepPageAgain(snapshotId: string, res: Response): Promise<void> {
  try {
    if (res.status !== 200 || res.redirected || !(res.headers.get('Content-Type') ?? '').startsWith('text/html'))
      return;
    const html = await res.text();
    if ((await sha256Hex(html)) === snapshotId) await keepPage(snapshotId, html);
  } catch (err) {
    if (isStorageFull(err)) updateStopped = 'space';
  }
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
    updateStopped = null;
    try {
      const before = await control();
      if (!before.active && !before.candidate && !install) return;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15_000);
      // A worker-initiated request is not intercepted by this worker's navigation handler. The timer covers the whole
      // page: a body that stops halfway would otherwise hold every later check (decision 0106).
      const html = await fetch('/', {
        cache: 'no-cache',
        credentials: 'same-origin',
        signal: controller.signal,
        headers: { Accept: 'text/html' }
      })
        .then((res) =>
          res.status !== 200 || !(res.headers.get('Content-Type') ?? '').startsWith('text/html') || res.redirected
            ? null
            : res.text()
        )
        .finally(() => clearTimeout(timer));
      if (html === null) return;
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
      const ctl = await control();
      if (generation < ctl.highestGeneration) return; // stale edge response: never downgrade
      const snapshotId = await sha256Hex(html);
      const existing = await getRelease(snapshotId);
      // Only a release that failed to start is refused for good. Workers before decision 0055 (generation 3) also
      // refused one whose download a dropped connection cut off (R51), which never started: take that one afresh (R113).
      if (existing?.state === 'quarantined' && existing.bootAttempts > 0) return;
      if (existing?.state !== 'quarantined' && (snapshotId === ctl.active || snapshotId === ctl.candidate)) {
        if (snapshotId === ctl.candidate) await stage(snapshotId);
        // The page of the release in use, gone while its records stayed, comes back with the same bytes (R508)
        else if (!(await hasPage(snapshotId))) await keepPage(snapshotId, html);
        return;
      }
      await keepPage(snapshotId, html);
      const rec: ReleaseRecord = {
        snapshotId,
        generation,
        manifestUrl,
        manifestSha: manifestSha!,
        state: 'staging',
        bootAttempts: 0,
        createdAt: Date.now()
      };
      await commitControl(
        { ...ctl, candidate: snapshotId, highestGeneration: Math.max(ctl.highestGeneration, generation) },
        [rec]
      );
      await stage(snapshotId);
    } catch (err) {
      // A full phone cannot keep even the new release's page (R110)
      if (isStorageFull(err)) updateStopped = 'space';
      else console.warn('discovery failed', err);
    } finally {
      discovering = null;
      void broadcast();
    }
  })();
  return discovering;
}

async function stage(snapshotId: string): Promise<void> {
  const rec = await getRelease(snapshotId);
  if (!rec || rec.state !== 'staging') return;
  authBlocked = false;
  storageFull = false;
  const stopped = () => (updateStopped = authBlocked ? 'sign-in' : storageFull ? 'space' : null);
  const okManifest = await request({ url: rec.manifestUrl, sha256: rec.manifestSha, bytes: 0 }, 3);
  if (!okManifest) return void stopped();
  // A release that cannot be read or used yet stays the candidate, and the next check tries it again: a dropped
  // connection heals, and a release made for a newer worker is taken once the browser has installed that worker
  // (R51, decision 0055). Only a release that fails to start is refused for good (rollback()).
  const inv = await inventory(rec);
  if (!inv) {
    // A manifest this worker cannot read may be made for a newer one: ask the browser for it now, not only at the
    // next launch, so an app that is only ever brought back to the front still gets it (decision 0106).
    void self.registration.update().catch(() => undefined);
    return;
  }
  const m = inv.manifest;
  if (m.minWorkerProtocol > WORKER_PROTOCOL || m.localDataSchema.readMin > LOCAL_DATA_SCHEMA.write) {
    void self.registration.update().catch(() => undefined);
    return;
  }
  // The Listen indexes of the languages this phone already listens in come with the release: Listen then opens offline
  // after the switch, and the cleanup knows which of its recordings the new release still uses (R290, R295).
  const listening = await heldListenLocales(await getRelease((await control()).active));
  const listenIndexes = listening
    .map((locale) => m.assets.find((a) => a.url === m.content.listen?.locales[locale]))
    .filter((a): a is AssetEntry => !!a);
  const results = await Promise.all([...inv.required, ...listenIndexes].map((a) => request(a, 3)));
  if (results.some((ok) => !ok)) return void stopped(); // incomplete: keep the working release and resume later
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
// Pins, health and garbage collection (spec 7, 10.2)
// ---------------------------------------------------------------------------------------------

async function pin(clientId: string, snapshotId: string): Promise<void> {
  const d = await db();
  const tx = d.transaction('pins', 'readwrite');
  tx.objectStore('pins').put({ snapshotId, at: Date.now() }, clientId);
}

async function pinOf(clientId: string): Promise<string | null> {
  const d = await db();
  const v = (await requestResult(d.transaction('pins').objectStore('pins').get(clientId))) as
    { snapshotId: string } | undefined;
  return v?.snapshotId ?? null;
}

async function livePinned(): Promise<string[]> {
  const d = await db();
  const store = d.transaction('pins').objectStore('pins');
  const [keys, values] = await Promise.all([requestResult(store.getAllKeys()), requestResult(store.getAll())]);
  const live = new Set((await self.clients.matchAll({ includeUncontrolled: true })).map((c) => c.id));
  const out = new Set<string>();
  keys.forEach((k, i) => {
    const v = values[i] as { snapshotId: string; at: number };
    // Unknown liveness is treated conservatively for a day.
    if (live.has(String(k)) || Date.now() - v.at < DAY_MS) out.add(v.snapshotId);
  });
  return [...out];
}

async function acknowledge(clientId: string): Promise<void> {
  const snapshotId = await pinOf(clientId);
  const ctl = await control();
  if (!snapshotId || snapshotId !== ctl.active) return;
  const rec = await getRelease(snapshotId);
  if (rec && rec.state === 'active-unconfirmed') {
    await putRelease({ ...rec, state: 'healthy', bootAttempts: 0 });
    setTimeout(() => void collectGarbage(), 10_000);
  }
}

let collecting = false;
async function collectGarbage(): Promise<void> {
  if (collecting || discovering) return;
  collecting = true;
  try {
    const ctl = await control();
    const roots = new Set(
      [ctl.active, ctl.previous, ctl.candidate, ...(await livePinned())].filter((x): x is string => !!x)
    );
    const reachable = new Set<string>();
    for (const id of roots) {
      const rec = await getRelease(id);
      const inv = await inventory(rec);
      if (!rec || !inv) return; // uncertain ownership: repair first, never sweep blindly
      reachable.add(rec.manifestUrl);
      for (const a of inv.manifest.assets) reachable.add(a.url);
      for (const a of inv.optional) reachable.add(a.url);
      for (const a of inv.listen) reachable.add(a.url);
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
    indexCache = null;
  } finally {
    collecting = false;
  }
}

// ---------------------------------------------------------------------------------------------
// Bulk download (spec 9.1, 9.2) and status
// ---------------------------------------------------------------------------------------------

class LibraryPause extends Error {}
let bulkRetryAt = 0;
let resumeTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleBulk() {
  clearTimeout(resumeTimer);
  if (bulkRetryAt)
    resumeTimer = setTimeout(
      () => {
        if (bulkRetryAt && navigator.onLine) void startBulk();
      },
      Math.max(0, bulkRetryAt - Date.now())
    );
}
let bulk: BulkState = 'idle';
let allowCellular = false;

function setBulkState(s: BulkState): void {
  bulk = s;
  void kvSet('bulk', { state: s, allowCellular, bulkRetryAt });
  void broadcast();
}

function onCellular(): boolean {
  const c = (navigator as WorkerNavigator & { connection?: { type?: string } }).connection;
  return c?.type === 'cellular';
}

function bulkMayRun(): boolean {
  if (bulk !== 'running') return false;
  if (onCellular() && !allowCellular) {
    setBulkState('waiting-wifi');
    return false;
  }
  return true;
}

// Keep one card at a time in the background slots. A new prediction supersedes earlier work across tabs.
let smartRun = 0;
async function startSmart(ids: string[], mobile: boolean, clientId: string): Promise<void> {
  const run = ++smartRun;
  const connection = (navigator as WorkerNavigator & { connection?: { saveData?: boolean } }).connection;
  const allowed = () =>
    run === smartRun &&
    navigator.onLine &&
    !connection?.saveData &&
    (mobile || !onCellular()) &&
    bulk !== 'running' &&
    bulk !== 'waiting-wifi' &&
    !storageFull;
  if (!allowed() || !navigator.storage?.estimate) return;
  const estimate = await navigator.storage.estimate().catch(() => null);
  if (!estimate) return;
  const release = (await pinOf(clientId)) ?? (await control()).active;
  const inv = await inventory(await getRelease(release));
  if (!inv) return;
  await loadVerified();
  let used = 0;
  for (const item of verified.values()) used += item.bytes;
  let count = 0;
  for (const batch of smartBatches(ids, inv.clips, verified, smartRoom(estimate, used))) {
    if (!allowed()) return;
    if (count++ % 8 === 0) {
      const client = (await self.clients.get(clientId)) as WindowClient | undefined;
      if (client?.visibilityState !== 'visible') return;
    }
    if (!(await Promise.all(batch.map((item) => request(item, 5)))).every(Boolean)) return;
  }
}

let bulkRun = 0;
let interrupted = false;

async function startBulk(): Promise<void> {
  if (bulkRetryAt > Date.now()) return;
  bulkRetryAt = 0;
  interrupted = false;
  const run = ++bulkRun;
  const ctl = await control();
  const inv = await inventory(await getRelease(ctl.active));
  await loadVerified();
  if (run !== bulkRun) return;
  if (onCellular() && !allowCellular) return setBulkState('waiting-wifi');
  // During first setup stage() starts the download as soon as the release is ready (R48).
  if (!inv) return setBulkState('running');
  const missing = [...inv.required, ...inv.optional].filter((a) => verified.get(a.url)?.sha256 !== a.sha256);
  if (!missing.length) return setBulkState('complete');
  const estimate = await navigator.storage?.estimate?.().catch(() => undefined);
  if (run !== bulkRun) return;
  if (
    estimate &&
    !libraryFits(
      missing.reduce((total, file) => total + file.bytes, 0),
      estimate
    )
  )
    return setBulkState('space');
  if (!navigator.onLine) return setBulkState('offline');
  setBulkState('running');
  // Study's recordings come in packs when the release has them (0351); the rest, and any pack that fails, one by one
  const urlOf = new Map(inv.optional.map((a) => [a.sha256, a.url]));
  const packs = inv.packs ? await libraryPacks(inv.optional) : [];
  // libraryPacks groups every distinct digest in the optional index (0351).
  const packed = new Set(packs.length ? urlOf.values() : []);
  const wanted = packs.filter((p) => missingRuns(p, (sha) => verified.get(urlOf.get(sha)!)?.sha256 === sha).length);
  const keepGoing = () => run === bulkRun && bulkMayRun();
  const complete =
    (await transfer(
      missing.filter((a) => !packed.has(a.url)),
      async (file) => keepGoing() && request(file, 4)
    )) && (await transfer(wanted, async (pack) => keepGoing() && startPack(pack, urlOf), PACKS_AT_ONCE));
  if (run === bulkRun && bulk === 'running')
    setBulkState(complete ? 'complete' : navigator.onLine ? 'paused' : 'offline');
}

async function status(): Promise<SwStatus> {
  await loadVerified();
  const ctl = await control();
  const active = await getRelease(ctl.active);
  const inv = await inventory(active);
  const cand = await getRelease(ctl.candidate);
  let verifiedBytes = 0;
  let totalBytes = 0;
  // Without its page the release cannot open offline, whatever else is on the phone (R508)
  let requiredOk = !!inv && !!active && (await hasPage(active.snapshotId));
  if (inv) {
    for (const a of [...inv.required, ...inv.optional]) {
      totalBytes += a.bytes;
      if (verified.get(a.url)?.sha256 === a.sha256) verifiedBytes += a.bytes;
      else if (inv.required.includes(a as AssetEntry)) requiredOk = false;
    }
  }
  return {
    protocol: SW_PROTOCOL,
    activeGeneration: active?.generation ?? 0,
    updateReady: cand?.state === 'ready',
    updateWaitsFor: updateStopped ?? (cand?.state === 'staging' ? 'download' : null),
    offlineReady: requiredOk,
    verifiedBytes,
    totalBytes,
    bulk,
    ...(bulkRetryAt ? { bulkRetryAt } : {})
  };
}

let lastBroadcast = 0;
let broadcastTimer: ReturnType<typeof setTimeout> | null = null;
async function broadcast(): Promise<void> {
  const s = await status();
  for (const c of await self.clients.matchAll()) c.postMessage({ type: 'status', status: s } satisfies WorkerMessage);
  lastBroadcast = Date.now();
}

function onProgress(): void {
  if (broadcastTimer) return;
  const wait = Math.max(0, 700 - (Date.now() - lastBroadcast));
  broadcastTimer = setTimeout(() => {
    broadcastTimer = null;
    void broadcast();
  }, wait);
}

// ---------------------------------------------------------------------------------------------
// Messages from pages
// ---------------------------------------------------------------------------------------------

self.addEventListener('message', (event) => {
  const msg = event.data as PageMessage & { protocol?: number };
  if (!msg || msg.protocol !== SW_PROTOCOL || typeof msg.type !== 'string') return;
  const port = event.ports[0];
  const source = event.source as Client | null;
  const reply = async () => port?.postMessage({ type: 'status', status: await status() } satisfies WorkerMessage);

  const work = (async () => {
    switch (msg.type) {
      case 'status':
      case 'setup':
        await restoredBulk;
        if (msg.type === 'setup') await discover(true, true);
        if (
          navigator.onLine &&
          ((interrupted && msg.type === 'setup') ||
            bulk === 'offline' ||
            (bulk === 'waiting-wifi' && !onCellular()) ||
            (bulkRetryAt && bulkRetryAt <= Date.now()))
        ) {
          const download = startBulk();
          await reply();
          return download;
        }
        return reply();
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
          const exp = known.get(it.url);
          if (exp && exp.sha256 === it.sha256)
            void request({ url: it.url, sha256: exp.sha256, bytes: exp.bytes }, msg.priority);
        }
        return;
      }
      case 'smart':
        if (source && Array.isArray(msg.ids)) await startSmart(msg.ids, msg.allowCellular === true, source.id);
        return;
      case 'bulk':
        await restoredBulk;
        allowCellular = !!msg.allowCellular;
        if (msg.action === 'start') {
          const download = startBulk();
          await reply();
          return download;
        } else {
          bulkRetryAt = 0;
          scheduleBulk();
          setBulkState('paused');
          interrupted = false;
          bulkRun++;
        }
        return reply();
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

// Restore bulk state after the worker restarts.
const restoredBulk = kvGet<{ state: BulkState; allowCellular: boolean; bulkRetryAt?: number }>('bulk').then((s) => {
  if (!s) return;
  allowCellular = s.allowCellular;
  interrupted = s.state === 'running';
  bulk = interrupted ? 'paused' : s.state;
  bulkRetryAt = s.bulkRetryAt ?? 0;
  if (bulkRetryAt > Date.now()) scheduleBulk();
});

// ---------------------------------------------------------------------------------------------
// Usage statistics upload after the app closed (docs/decisions/0011). Chrome on Android only;
// elsewhere the page uploads at the next launch. The page registers both tags.
// ---------------------------------------------------------------------------------------------

// ---------------------------------------------------------------------------------------------
// Faults (decision 0116): kept in the usage store for the app to count at its next start, as the worker knows no
// account. Each is kept once per kind, name and place in this worker's life, and never awaited where a page waits.
// ---------------------------------------------------------------------------------------------

const noted = new Set<string>();

/** Keeps a fault with the release it concerns: the one running, the one being downloaded, or a given generation */
function noteFault(
  kind: FaultKind,
  err: unknown,
  where: string,
  release: 'active' | 'candidate' | number = 'active'
): void {
  try {
    const name = faultName(err);
    const key = `${kind}|${name}|${where}`;
    if (noted.has(key) || noted.size >= 50) return;
    noted.add(key);
    void (async () => {
      let generation = typeof release === 'number' ? release : 0;
      if (typeof release !== 'number') {
        const ctl = await control();
        generation =
          (await getRelease(release === 'candidate' ? (ctl.candidate ?? ctl.active) : ctl.active))?.generation ?? 0;
      }
      await addUnclaimed({ kind, name, where, generation });
    })().catch(() => undefined);
  } catch {
    /* keeping a fault must never become one */
  }
}

self.addEventListener('error', (e) => noteFault('worker', e.error, eventPlace(e, self.location.origin)));
self.addEventListener('unhandledrejection', (e) =>
  noteFault('worker', e.reason, codePlace((e.reason as { stack?: unknown } | null)?.stack, self.location.origin))
);

interface SyncEventLike extends ExtendableEvent {
  readonly tag: string;
}

self.addEventListener(
  'sync' as keyof ServiceWorkerGlobalScopeEventMap,
  ((event: SyncEventLike) => {
    if (event.tag !== USAGE_SYNC_TAG) return;
    // A rejected promise asks the browser to retry the sync later with its own backoff.
    event.waitUntil(
      uploadIfDue().then((outcome) => {
        if (outcome === 'offline' || outcome === 'failed') throw new Error(`usage upload ${outcome}`);
      })
    );
  }) as EventListener
);

self.addEventListener(
  'periodicsync' as keyof ServiceWorkerGlobalScopeEventMap,
  ((event: SyncEventLike) => {
    if (event.tag === USAGE_SYNC_TAG) event.waitUntil(uploadIfDue().then(() => undefined));
  }) as EventListener
);

// ---------------------------------------------------------------------------------------------
// Study reminders by Web Push (docs/decisions/0024). The push carries no text; the words are the ones the
// page last gave in the learner's interface language. Every push must show a notification.
// ---------------------------------------------------------------------------------------------

self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      const copy = await kvGet<{ title: string; body: string }>('reminderCopy').catch(() => undefined);
      await self.registration.showNotification(copy?.title ?? 'Fluent', {
        body: copy?.body ?? '',
        tag: 'fluent-reminder',
        data: { url: '/' }
      });
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows.find((c) => new URL(c.url).origin === self.location.origin);
      if (open) await open.focus();
      else await self.clients.openWindow('/');
    })()
  );
});
