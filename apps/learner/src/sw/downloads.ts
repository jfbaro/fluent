/// <reference lib="webworker" />
/**
 * Every download of the service worker (spec 9): one queue, deduplicated by URL, prioritized (9.4), the full library
 * and Smart download on top of it, and the status that pages show.
 * P0 current card / user request, P1 next card, P2 second card, P3 update staging, P4 bulk, P5 Smart download
 */
import type { AssetEntry } from '@fluent/shared/release';
import { libraryPacks, missingRuns, type LibraryPack } from '@fluent/shared/library-packs';
import { sha256Hex } from '@fluent/shared/digest';
import { whileHeard } from '@fluent/shared/silence';
import { HOUR_MS, pause } from '@fluent/shared/time';
import {
  SW_PROTOCOL,
  type BulkState,
  type SwStatus,
  type WantItem,
  type WorkerMessage
} from '../lib/release/sw-protocol.ts';
import { fileKind } from '../lib/usage/faults.ts';
import { noteFault } from './faults.ts';
import { libraryFits, PACKS_AT_ONCE, transfer } from './library-transfer.ts';
import { control, getRelease, kvGet, kvSet, loadVerified, onPhone, pinOf, verified } from './records.ts';
import {
  AuthRequired,
  cachedResponse,
  fetchAndStore,
  IntegrityError,
  inventory,
  isStorageFull,
  keepVerified,
  LibraryPause,
  pageOf,
  usableResponse
} from './release-files.ts';
import { smartBatches, smartRoom } from './smart-download.ts';

declare const self: ServiceWorkerGlobalScope;

/**
 * Downloads in flight at once. HTTP/2 and HTTP/3 carry them all on one connection, so several in flight hide each
 * other's round trip instead of waiting for it; two stay free for the card on screen (decision 0073).
 */
const MAX_CONCURRENT = 6;
const BULK_SLOTS = 4;

interface Job extends WantItem {
  priority: number;
  promise: Promise<boolean>;
  resolve: (ok: boolean) => void;
}

const queue: Job[] = [];
export const inflight = new Map<string, Job>();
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

/** An update begins to download: the session may be back, and there may be room again */
export function updateBegins(): void {
  authBlocked = storageFull = false;
}

/** Keeps why the update stopped, by default what the last downloads ran into; null when nothing stopped it */
export function updateStops(why = authBlocked ? ('sign-in' as const) : storageFull ? ('space' as const) : null): void {
  updateStopped = why;
}

export function request(item: WantItem, priority: number): Promise<boolean> {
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
    const idx = queue.findIndex((j) => j.priority < 3 || runningBulk < BULK_SLOTS);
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
  if (onPhone(job.url, job.sha256) && (await cachedResponse(job.url))) {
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
        job.priority === 4 && job.url.startsWith('/audio/'),
        () => !job.priority
      );
      job.resolve(true);
      onProgress();
      return;
    } catch (err) {
      if (stopsDownload(err, job.priority === 4, job.url)) break;
      if (job.priority === 5) break; // The next study window can retry a speculative download.
      // Someone is waiting for this file: they hear after one silence, not after four (0592).
      if (!job.priority && (err as Error).name === 'AbortError') break;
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

/**
 * Fetches the recordings this phone lacks from one library pack, one byte range per run of missing neighbours, and
 * stores each recording on its own, verified, exactly as if it had come alone (decision 0351). Answers false when
 * the pack cannot help, for example a release published before packs or a pack the site lacks: its recordings then
 * come one by one.
 */
async function fetchPack(pack: LibraryPack, urlOf: Map<string, string>): Promise<boolean> {
  const runs = missingRuns(pack, (sha) => onPhone(urlOf.get(sha)!, sha));
  for (const run of runs) {
    const first = run[0]!;
    const end = run.at(-1)!.offset + run.at(-1)!.bytes;
    const whole = run.length === pack.clips.length;
    const { signal, read } = whileHeard(() => false);
    const res = await fetch(pack.url, {
      credentials: 'same-origin',
      cache: 'no-store',
      priority: 'low',
      signal,
      headers: { 'X-Fluent-Download': 'library', ...(whole ? {} : { Range: `bytes=${first.offset}-${end - 1}` }) }
    });
    if (!usableResponse(res, true, whole ? 200 : 206)) return false;
    const bytes = await read(res).arrayBuffer();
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
    .filter((c) => !onPhone(c.url, c.sha256));
  return (await Promise.all(left.map((c) => request(c, 4)))).every(Boolean);
}

/** These downloads go on behind the screens, so a slow answer gets the longer wait (0592) */
const nobody = () => false;

// The full library (spec 9.1, 9.2)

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
export let bulk: BulkState = 'idle';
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
export async function startSmart(ids: string[], mobile: boolean, clientId: string): Promise<void> {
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
  const inv = await inventory(await getRelease(release), nobody);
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

/** `asked` when the learner tapped it: then the server is asked even if the phone says offline (0594) */
export async function startBulk(asked = false): Promise<void> {
  if (bulkRetryAt > Date.now()) return;
  bulkRetryAt = 0;
  interrupted = false;
  const run = ++bulkRun;
  const ctl = await control();
  const inv = await inventory(await getRelease(ctl.active), nobody);
  await loadVerified();
  if (run !== bulkRun) return;
  if (onCellular() && !allowCellular) return setBulkState('waiting-wifi');
  // During first setup stage() starts the download as soon as the release is ready (R48).
  if (!inv) return setBulkState('running');
  const missing = [...inv.required, ...inv.optional].filter((a) => !onPhone(a.url, a.sha256));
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
  if (!asked && !navigator.onLine) return setBulkState('offline');
  setBulkState('running');
  // Study's recordings come in packs when the release has them (0351); the rest, and any pack that fails, one by one
  const urlOf = new Map(inv.optional.map((a) => [a.sha256, a.url]));
  const packs = inv.packs ? await libraryPacks(inv.optional) : [];
  // libraryPacks groups every distinct digest in the optional index (0351).
  const packed = new Set(packs.length ? urlOf.values() : []);
  const wanted = packs.filter((p) => missingRuns(p, (sha) => onPhone(urlOf.get(sha)!, sha)).length);
  const keepGoing = () => run === bulkRun && bulkMayRun();
  const complete =
    (await transfer(
      missing.filter((a) => !packed.has(a.url)),
      async (file) => keepGoing() && request(file, 4)
    )) && (await transfer(wanted, async (pack) => keepGoing() && startPack(pack, urlOf), PACKS_AT_ONCE));
  if (run === bulkRun && bulk === 'running')
    setBulkState(complete ? 'complete' : navigator.onLine ? 'paused' : 'offline');
}

export async function status(): Promise<SwStatus> {
  await loadVerified();
  const ctl = await control();
  const active = await getRelease(ctl.active);
  const inv = await inventory(active, nobody);
  const cand = await getRelease(ctl.candidate);
  let verifiedBytes = 0;
  let totalBytes = 0;
  // Without its page the release cannot open offline, whatever else is on the phone (R508). An inventory means an
  // active release.
  let requiredOk = !!inv && !!(await pageOf(ctl.active!));
  if (inv) {
    for (const a of [...inv.required, ...inv.optional]) {
      totalBytes += a.bytes;
      if (onPhone(a.url, a.sha256)) verifiedBytes += a.bytes;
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
export async function broadcast(): Promise<void> {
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

/** Whether the app coming back is a reason to go on with a library download that stopped */
export const libraryGoesOn = (setup: boolean) =>
  navigator.onLine &&
  ((interrupted && setup) ||
    bulk === 'offline' ||
    (bulk === 'waiting-wifi' && !onCellular()) ||
    (bulkRetryAt && bulkRetryAt <= Date.now()));

/** What the learner chose in Settings: download the full library, over mobile data or not, or pause it */
export function chooseBulk(start: boolean, cellular: boolean): Promise<void> | undefined {
  allowCellular = cellular;
  if (start) return startBulk(true);
  bulkRetryAt = 0;
  scheduleBulk();
  setBulkState('paused');
  interrupted = false;
  bulkRun++;
}

/** The state of the library download, back after the worker restarts */
export const restoredBulk = kvGet<{ state: BulkState; allowCellular: boolean; bulkRetryAt?: number }>('bulk').then(
  (s) => {
    if (!s) return;
    allowCellular = s.allowCellular;
    interrupted = s.state === 'running';
    bulk = interrupted ? 'paused' : s.state;
    bulkRetryAt = s.bulkRetryAt ?? 0;
    if (bulkRetryAt > Date.now()) scheduleBulk();
  }
);
