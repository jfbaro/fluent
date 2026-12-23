/// <reference lib="webworker" />
/**
 * What the service worker keeps in IndexedDB: the releases on this phone and which one is running, a receipt for every
 * verified file, and the release each open page runs. The bytes themselves live in Cache Storage and are written first.
 */
import { openOnce, requestResult, transactionDone } from '../lib/storage/idb.ts';
import { DAY_MS } from '@fluent/shared/time';

declare const self: ServiceWorkerGlobalScope;

type ReleaseState = 'staging' | 'ready' | 'active-unconfirmed' | 'healthy' | 'quarantined';

export interface ReleaseRecord {
  snapshotId: string;
  generation: number;
  manifestUrl: string;
  manifestSha: string;
  state: ReleaseState;
  bootAttempts: number;
}

export interface Control {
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

/** Release records: a refused open is tried again at the next call, never kept as the answer (openOnce) */
const db = openOnce('fluent-release', 1, (d) => {
  d.createObjectStore('kv');
  d.createObjectStore('releases', { keyPath: 'snapshotId' });
  d.createObjectStore('verified', { keyPath: 'url' });
  d.createObjectStore('pins');
});

type Table = 'kv' | 'releases' | 'verified' | 'pins';

/** The answer to one question about a table */
async function read<T>(table: Table, ask: (rows: IDBObjectStore) => IDBRequest): Promise<T> {
  return requestResult(ask((await db()).transaction(table).objectStore(table))) as Promise<T>;
}

/** Changes tables in one transaction, and resolves once it is on disk */
export async function write(tables: Table[], change: (...rows: IDBObjectStore[]) => void): Promise<void> {
  const tx = (await db()).transaction(tables, 'readwrite');
  change(...tables.map((table) => tx.objectStore(table)));
  await transactionDone(tx);
}

export const kvGet = <T>(key: string) => read<T | undefined>('kv', (kv) => kv.get(key));
export const kvSet = (key: string, value: unknown) => write(['kv'], (kv) => kv.put(value, key));

export async function getRelease(id: string | null): Promise<ReleaseRecord | undefined> {
  return id ? read('releases', (releases) => releases.get(id)) : undefined;
}

export const putRelease = (rec: ReleaseRecord) => write(['releases'], (releases) => releases.put(rec));

const EMPTY_CONTROL: Control = { active: null, previous: null, candidate: null, highestGeneration: 0 };
export async function control(): Promise<Control> {
  return { ...EMPTY_CONTROL, ...(await kvGet<Control>('control')) };
}

export const verified = new Map<string, Verified>();
let verifiedLoaded: Promise<void> | null = null;
export function loadVerified(): Promise<void> {
  verifiedLoaded ??= read<Verified[]>('verified', (receipts) => receipts.getAll()).then((all) => {
    for (const v of all) verified.set(v.url, v);
  });
  return verifiedLoaded;
}

/** Whether these very bytes are on the phone; loadVerified() comes first */
export const onPhone = (url: string, sha256: string) => verified.get(url)?.sha256 === sha256;

export async function markVerified(v: Verified): Promise<void> {
  verified.set(v.url, v);
  await write(['verified'], (receipts) => receipts.put(v));
}

export async function forgetVerified(urls: string[]): Promise<void> {
  if (!urls.length) return;
  await write(['verified'], (receipts) => {
    for (const u of urls) {
      verified.delete(u);
      receipts.delete(u);
    }
  });
}

export const pin = (clientId: string, snapshotId: string) =>
  write(['pins'], (pins) => pins.put({ snapshotId, at: Date.now() }, clientId));

export async function pinOf(clientId: string): Promise<string | null> {
  return (await read<{ snapshotId: string } | undefined>('pins', (pins) => pins.get(clientId)))?.snapshotId ?? null;
}

/** The releases that open pages run. Every launch leaves a pin, so the cleanup (`readwrite`) deletes the ones of closed pages. */
export async function pinned(mode: IDBTransactionMode = 'readonly'): Promise<Set<string>> {
  const open = new Set((await self.clients.matchAll({ includeUncontrolled: true })).map((c) => c.id));
  const pins = (await db()).transaction('pins', mode).objectStore('pins');
  const [ids, rows] = await Promise.all([requestResult(pins.getAllKeys()), requestResult(pins.getAll())]);
  const held = new Set<string>();
  (rows as { snapshotId: string; at: number }[]).forEach(({ snapshotId, at }, i) => {
    const id = ids[i] as string;
    // Unknown liveness is treated conservatively for a day.
    if (open.has(id) || Date.now() - at < DAY_MS) held.add(snapshotId);
    else if (mode === 'readwrite') pins.delete(id);
  });
  return held;
}
