/// <reference lib="webworker" />
/**
 * The files of the releases on this phone: which ones each release needs, and how a file is fetched, checked against
 * its SHA-256 and kept. Nothing that fails its digest is ever stored.
 */
import { validateManifest, type AssetEntry, type ListenLocale, type ReleaseManifest } from '@fluent/shared/release';
import { clipRefs, type AudioIndexShard, type ListenIndexShard } from '@fluent/shared/catalog';
import { ASSET_CACHE, type WantItem } from '../lib/release/sw-protocol.ts';
import { sha256Hex } from '@fluent/shared/digest';
import { contentTypeFor } from '@fluent/shared/served-files';
import { whileHeard } from '@fluent/shared/silence';
import { control, getRelease, markVerified, pinned, write, type Control, type ReleaseRecord } from './records.ts';

/** Listen's optional indexes (content/listen-<voice>-<locale>.<sha>.json), loaded only when Listen opens */
const LISTEN_SHARD_PREFIX = '/content/listen-';
export const HTML_CACHE = 'fluent-html-v1';
export const SNAPSHOT_PREFIX = '/__fluent/snapshot/';

/** The page of a release, as it was published */
export const pageOf = async (snapshotId: string) => (await caches.open(HTML_CACHE)).match(SNAPSHOT_PREFIX + snapshotId);

export class AuthRequired extends Error {}
export class IntegrityError extends Error {}
/** The site is short of room for library downloads and asks to come back in an hour */
export class LibraryPause extends Error {}

/** The phone has no room left for Fluent: Cache Storage or IndexedDB refused a write */
export const isStorageFull = (err: unknown) => err instanceof DOMException && err.name === 'QuotaExceededError';

/** A pause or an expired session stops the whole download, including individual clips. */
export function usableResponse(res: Response, library: boolean, status: number): boolean {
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
export async function fetchAndStore(
  url: string,
  expectedSha: string,
  priority: RequestPriority = 'auto',
  library = false,
  waited?: () => boolean,
  mode: RequestCache = url.startsWith('/audio/') ? 'no-store' : 'default'
): Promise<Response> {
  const { signal, read } = whileHeard(waited);
  const res = await fetch(url, {
    credentials: 'same-origin',
    cache: mode,
    priority,
    signal,
    ...(library ? { headers: { 'X-Fluent-Download': 'library' } } : {})
  });
  if (!usableResponse(res, library, 200)) throw new Error(`${url}: HTTP ${res.status}`);
  const bytes = await read(res).arrayBuffer();
  const actual = await sha256Hex(bytes);
  if (actual !== expectedSha) {
    if (mode === 'default') return fetchAndStore(url, expectedSha, priority, library, waited, 'reload');
    throw new IntegrityError(`${url}: digest mismatch`);
  }
  return keepVerified(url, bytes, actual);
}

/** Stores bytes whose digest was just checked, with their receipt. */
export async function keepVerified(url: string, bytes: ArrayBuffer, sha256: string): Promise<Response> {
  const stored = new Response(bytes, {
    headers: { 'Content-Type': contentTypeFor(url), 'Content-Length': String(bytes.byteLength), ETag: `"${sha256}"` }
  });
  const cache = await caches.open(ASSET_CACHE);
  await cache.put(url, stored.clone());
  await markVerified({ url, sha256, bytes: bytes.byteLength });
  // A Listen index now held locally makes its clips known: rebuild the inventories that list them.
  if (url.startsWith(LISTEN_SHARD_PREFIX)) {
    inventories.clear();
    forgetIndex();
  }
  return stored;
}

export async function cachedResponse(url: string): Promise<Response | undefined> {
  const cache = await caches.open(ASSET_CACHE);
  return cache.match(url);
}

interface ReleaseInventory {
  manifest: ReleaseManifest;
  required: AssetEntry[];
  clips: AudioIndexShard['clips'];
  /** Study's clips: what Full library downloads */
  optional: WantItem[];
  /** Whether the release also publishes Study's clips in library packs (decision 0351) */
  packs: boolean;
  /**
   * Listen's clips in the languages whose index this phone holds (it fetched them when Listen opened): verified on
   * download and kept by cleanup, never part of Full library (decision 0051).
   */
  listen: WantItem[];
}

/** Everything of a release that may be on the phone */
export const filesOf = (inv: ReleaseInventory) => [...inv.manifest.assets, ...inv.optional, ...inv.listen];

const inventories = new Map<string, Promise<ReleaseInventory | null>>();
let indexCache: Map<string, WantItem> | null = null;

/** Commits release control and release states in one transaction: the atomic pointer switch. */
export async function commitControl(next: Control, releases: ReleaseRecord[]): Promise<void> {
  await write(['kv', 'releases'], (kv, records) => {
    kv.put(next, 'control');
    for (const r of releases) records.put(r);
  });
  forgetIndex();
}

async function readJson<T>(url: string, sha: string, waited?: () => boolean): Promise<T> {
  let res = await cachedResponse(url);
  if (!res) res = await fetchAndStore(url, sha, 'auto', false, waited);
  return (await res.json()) as T;
}

/** What a release holds. `waited` says whether someone waits for it, if it has to be downloaded (0592). */
export async function inventory(
  rec: ReleaseRecord | undefined,
  waited?: () => boolean
): Promise<ReleaseInventory | null> {
  if (!rec) return null;
  let p = inventories.get(rec.snapshotId);
  if (!p) {
    p = (async () => {
      try {
        const manifest = validateManifest(await readJson<unknown>(rec.manifestUrl, rec.manifestSha, waited));
        const audioEntry = manifest.assets.find((a) => a.url === manifest.content.audioIndex)!;
        const audio = await readJson<AudioIndexShard>(audioEntry.url, audioEntry.sha256, waited);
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
export async function heldListenLocales(rec: ReleaseRecord | undefined): Promise<ListenLocale[]> {
  const locales = (await inventory(rec))?.manifest.content.listen?.locales ?? {};
  const held: ListenLocale[] = [];
  for (const [locale, url] of Object.entries(locales) as [ListenLocale, string][])
    if (await cachedResponse(url)) held.push(locale);
  return held;
}

/** The manifest itself, as one more file of the release */
export const manifestOf = (rec: ReleaseRecord): WantItem => ({
  url: rec.manifestUrl,
  sha256: rec.manifestSha,
  bytes: 0
});

/** The index of the files each release needs is built again at its next use */
export function forgetIndex(): void {
  indexCache = null;
}

/** Every file of a protected release, with its expected digest, by its URL. */
export async function expectedIndex(): Promise<Map<string, WantItem>> {
  if (indexCache) return indexCache;
  const ctl = await control();
  const map = new Map<string, WantItem>();
  for (const id of [ctl.active, ctl.candidate, ctl.previous, ...(await pinned())]) {
    const rec = await getRelease(id);
    if (!rec) continue;
    map.set(rec.manifestUrl, manifestOf(rec));
    const inv = await inventory(rec);
    if (!inv) continue;
    for (const file of filesOf(inv)) map.set(file.url, file);
  }
  indexCache = map;
  return map;
}
