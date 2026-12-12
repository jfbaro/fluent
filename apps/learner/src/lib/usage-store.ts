/**
 * Local store and uploader for usage statistics (docs/decisions/0011-usage-statistics.md).
 *
 * Shared by the page and the service worker, so it uses only IndexedDB and fetch. One record per
 * account and local day holds the merged summary and two revisions: `revision` grows with every
 * local write, `sentRevision` is the last one the server confirmed. A day is pending until they match.
 * Without a connection nothing is lost: records wait here (up to 45 days) until an upload succeeds.
 */
import {
  USAGE_KEEP_SENT_DAYS,
  USAGE_KEEP_UNSENT_DAYS,
  USAGE_MAX_BODY_BYTES,
  USAGE_MAX_DAYS_PER_UPLOAD,
  USAGE_UPLOAD_INTERVAL_MS,
  addCount,
  emptyDay,
  mergeDay,
  type UsageDay,
  type UsageUpload,
  type UsageUploadResult
} from '@fluent/shared/usage';

export interface DayRecord {
  /** `${accountId}|${day}` */
  key: string;
  accountId: string;
  day: string;
  /** Grows with every local write */
  revision: number;
  /** Last revision the server confirmed; the day is pending while revision > sentRevision */
  sentRevision: number;
  data: UsageDay;
}

interface UploadState {
  lastUploadAt: number;
  nextAttemptAt: number;
  attempts: number;
}

export type UploadOutcome = 'sent' | 'nothing' | 'not-due' | 'disabled' | 'offline' | 'signed-out' | 'mismatch' | 'failed';

const DB_NAME = 'fluent-usage';
const DAYS = 'days';
const KV = 'kv';
const ENDPOINT = '/api/v1/usage';
const DAY_MS = 86_400_000;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains(DAYS)) db.createObjectStore(DAYS, { keyPath: 'key' }).createIndex('accountId', 'accountId');
      if (!db.objectStoreNames.contains(KV)) db.createObjectStore(KV);
    };
    r.onsuccess = () => {
      const db = r.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    r.onerror = () => {
      dbPromise = null;
      reject(r.error);
    };
  });
  return dbPromise;
}

function wrap<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function finished(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('usage transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('usage transaction aborted'));
  });
}

export async function getKv<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  return (await wrap(db.transaction(KV).objectStore(KV).get(key))) as T | undefined;
}

export async function setKv(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(KV, 'readwrite');
  if (value === undefined || value === null) tx.objectStore(KV).delete(key);
  else tx.objectStore(KV).put(value, key);
  await finished(tx);
}

/** Local calendar day, YYYY-MM-DD */
export function localDay(ms = Date.now()): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Random id for this install, created on first use */
async function installId(): Promise<string> {
  const existing = await getKv<string>('installId');
  if (existing) return existing;
  const id = crypto.randomUUID();
  await setKv('installId', id);
  return id;
}

/** The account whose statistics may be uploaded in the background; null when signed out or switched off */
export async function setActiveAccount(accountId: string | null): Promise<void> {
  await setKv('active', accountId);
}

/**
 * Adds a delta to the stored summary of its day in one transaction, so tabs and the worker never lose
 * counts. Reads and writes happen in request callbacks so the transaction can never commit in between.
 */
export async function addDelta(accountId: string, delta: UsageDay): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(DAYS, 'readwrite');
  const store = tx.objectStore(DAYS);
  const key = `${accountId}|${delta.day}`;
  const get = store.get(key);
  get.onsuccess = () => {
    const existing = get.result as DayRecord | undefined;
    const record: DayRecord = existing
      ? { ...existing, revision: existing.revision + 1, data: mergeDay(existing.data, delta) }
      : { key, accountId, day: delta.day, revision: 1, sentRevision: 0, data: mergeDay(emptyDay(delta.day), delta) };
    store.put(record);
  };
  await finished(tx);
}

export async function records(accountId: string): Promise<DayRecord[]> {
  const db = await openDb();
  const all = (await wrap(db.transaction(DAYS).objectStore(DAYS).index('accountId').getAll(accountId))) as DayRecord[];
  return all.sort((a, b) => a.day.localeCompare(b.day));
}

/** Deletes every stored summary of an account (the learner switched statistics off). */
export async function clearAccount(accountId: string): Promise<void> {
  await eachRecord(accountId, (r, store) => store.delete(r.key));
}

/** Visits every record of an account inside one readwrite transaction. */
async function eachRecord(accountId: string, visit: (r: DayRecord, store: IDBObjectStore) => void): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(DAYS, 'readwrite');
  const store = tx.objectStore(DAYS);
  const all = store.index('accountId').getAll(accountId);
  all.onsuccess = () => {
    for (const r of all.result as DayRecord[]) visit(r, store);
  };
  await finished(tx);
}

/**
 * Drops confirmed days older than a week and any day older than 45 days. Unsent days dropped that way
 * are counted in today's summary, so the console can show that data was lost to a long offline spell.
 */
export async function prune(accountId: string, now = Date.now()): Promise<number> {
  const sentCutoff = localDay(now - USAGE_KEEP_SENT_DAYS * DAY_MS);
  const hardCutoff = localDay(now - USAGE_KEEP_UNSENT_DAYS * DAY_MS);
  let dropped = 0;
  await eachRecord(accountId, (r, store) => {
    const sent = r.sentRevision >= r.revision;
    if (r.day < hardCutoff) {
      store.delete(r.key);
      if (!sent) dropped++;
    } else if (sent && r.day < sentCutoff) store.delete(r.key);
  });
  if (dropped) {
    const marker = emptyDay(localDay(now));
    addCount(marker, 'usage.droppedDays', dropped);
    await addDelta(accountId, marker);
  }
  return dropped;
}

function backoff(attempts: number): number {
  return Math.min(6 * 60 * 60 * 1000, 2 ** Math.min(attempts, 12) * 60_000);
}

async function markSent(accountId: string, accepted: UsageUploadResult['accepted']): Promise<void> {
  const confirmed = new Map(accepted.map((a) => [a.day, a.revision]));
  await eachRecord(accountId, (r, store) => {
    const revision = confirmed.get(r.day);
    if (revision !== undefined && revision > r.sentRevision) store.put({ ...r, sentRevision: Math.min(revision, r.revision) });
  });
}

export interface UploadOptions {
  /** Defaults to the active account written by the page */
  accountId?: string;
  /** Ignore the 24-hour cadence (used by tests and after a manual retry) */
  force?: boolean;
  now?: number;
  fetchFn?: typeof fetch;
  online?: boolean;
}

/**
 * Uploads pending days when the 24-hour cadence says so. Safe to call often: it returns 'not-due'
 * without touching the network until the next upload time. Days are sent oldest first, at most 14 per
 * request; the server keeps the highest revision of each day, so a retried or repeated upload is harmless.
 */
export async function uploadIfDue(options: UploadOptions = {}): Promise<UploadOutcome> {
  const now = options.now ?? Date.now();
  const accountId = options.accountId ?? (await getKv<string>('active'));
  if (!accountId) return 'disabled';
  const stateKey = `upload:${accountId}`;
  const state: UploadState = (await getKv<UploadState>(stateKey)) ?? { lastUploadAt: 0, nextAttemptAt: 0, attempts: 0 };
  if (!options.force && now < state.nextAttemptAt) return 'not-due';
  await prune(accountId, now);
  let pending = (await records(accountId)).filter((r) => r.revision > r.sentRevision);
  if (!pending.length) return 'nothing';
  if ((options.online ?? navigator.onLine) === false) return 'offline';

  const fetchFn = options.fetchFn ?? fetch;
  const install = await installId();
  let sentAny = false;
  for (let round = 0; round < 4 && pending.length; round++) {
    let batch = pending.slice(0, USAGE_MAX_DAYS_PER_UPLOAD);
    let body = '';
    for (;;) {
      const upload: UsageUpload = { accountId, installId: install, days: batch.map((r) => ({ day: r.day, revision: r.revision, data: r.data })) };
      body = JSON.stringify(upload);
      if (body.length <= USAGE_MAX_BODY_BYTES || batch.length === 1) break;
      batch = batch.slice(0, Math.ceil(batch.length / 2));
    }
    let res: Response;
    try {
      res = await fetchFn(ENDPOINT, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: body.length < 60_000
      });
    } catch {
      await setKv(stateKey, { ...state, attempts: state.attempts + 1, nextAttemptAt: now + backoff(state.attempts + 1) });
      return sentAny ? 'sent' : 'failed';
    }
    if (res.status === 401) {
      await setKv(stateKey, { ...state, nextAttemptAt: now + 60 * 60 * 1000 });
      return 'signed-out';
    }
    if (res.status === 409) {
      await setKv(stateKey, { ...state, nextAttemptAt: now + USAGE_UPLOAD_INTERVAL_MS });
      return 'mismatch';
    }
    if (!res.ok) {
      await setKv(stateKey, { ...state, attempts: state.attempts + 1, nextAttemptAt: now + backoff(state.attempts + 1) });
      return sentAny ? 'sent' : 'failed';
    }
    const result = (await res.json().catch(() => ({ accepted: [] }))) as UsageUploadResult;
    await markSent(accountId, result.accepted ?? []);
    sentAny = true;
    const sentDays = new Set(batch.map((r) => r.day));
    pending = pending.filter((r) => !sentDays.has(r.day));
  }
  await setKv(stateKey, { lastUploadAt: now, nextAttemptAt: now + USAGE_UPLOAD_INTERVAL_MS, attempts: 0 } satisfies UploadState);
  return 'sent';
}
