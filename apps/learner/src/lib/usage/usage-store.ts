/**
 * Local store and uploader for usage statistics (docs/decisions/0011-usage-statistics.md).
 *
 * Shared by the page and the service worker, so it uses only IndexedDB and fetch. One record per
 * account and UTC day (decision 0015) holds the merged summary and two revisions: `revision` grows with every
 * local write, `sentRevision` is the last one the server confirmed. A day is pending until they match.
 * Without a connection nothing is lost: records wait here (up to 30 days) until an upload succeeds.
 * Collection never stops: while the learner has Share usage statistics off, days are still recorded but
 * marked `localOnly`, and a local-only day is never uploaded, even after sharing is switched back on.
 * Every day stays on the phone for 90 days so the learner profile (profile.ts) can read it.
 */
import {
  USAGE_FAULT_UPLOAD_INTERVAL_MS,
  USAGE_KEEP_LOCAL_DAYS,
  USAGE_KEEP_UNSENT_DAYS,
  USAGE_MAX_BODY_BYTES,
  USAGE_MAX_DAYS_PER_UPLOAD,
  USAGE_UPLOAD_INTERVAL_MS,
  USAGE_UPLOAD_SPREAD_MS,
  addCount,
  addFault,
  emptyDay,
  mergeDay,
  type UsageDay,
  type UsageFault,
  type UsageUpload,
  type UsageUploadResult
} from '@fluent/shared/usage';
import { DAY_MS, HOUR_MS, MINUTE_MS, utcDay } from '@fluent/shared/time';
import { openOnce, requestResult, transactionDone } from '../storage/idb.ts';

export interface DayRecord {
  /** `${accountId}|${day}` */
  key: string;
  accountId: string;
  day: string;
  /** Grows with every local write */
  revision: number;
  /** Last revision the server confirmed; the day is pending while revision > sentRevision */
  sentRevision: number;
  /** Recorded at least partly while sharing was off, or too old to send: never uploaded */
  localOnly?: boolean;
  data: UsageDay;
}

interface UploadState {
  lastUploadAt: number;
  nextAttemptAt: number;
  attempts: number;
  /** When a returning phone's due upload goes, a moment drawn in the session it became due in (decision 0480) */
  spreadUntil?: number;
}

/** 'spread': due, and waiting for the moment drawn in this session (decision 0480) */
export type UploadOutcome =
  'sent' | 'nothing' | 'not-due' | 'spread' | 'disabled' | 'offline' | 'signed-out' | 'mismatch' | 'failed';

const DB_NAME = 'fluent-usage';
const DAYS = 'days';
const KV = 'kv';
const ENDPOINT = '/api/v1/usage';

const openDb = openOnce(DB_NAME, 1, (db) => {
  if (!db.objectStoreNames.contains(DAYS))
    db.createObjectStore(DAYS, { keyPath: 'key' }).createIndex('accountId', 'accountId');
  if (!db.objectStoreNames.contains(KV)) db.createObjectStore(KV);
});

export async function getKv<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  return (await requestResult(db.transaction(KV).objectStore(KV).get(key))) as T | undefined;
}

export async function setKv(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(KV, 'readwrite');
  if (value === undefined || value === null) tx.objectStore(KV).delete(key);
  else tx.objectStore(KV).put(value, key);
  await transactionDone(tx);
}

/** Random id for this install, created on first use */
async function installId(): Promise<string> {
  const existing = await getKv<string>('installId');
  if (existing) return existing;
  const id = crypto.randomUUID();
  await setKv('installId', id);
  return id;
}

/** Days of faults kept for the next account to start, at most (decision 0116) */
const UNCLAIMED_DAYS = 7;

/**
 * Keeps a fault the service worker met for the app to count at its next start (decision 0116): the worker knows no
 * account. One readwrite transaction, so the page taking them at the same moment never loses one.
 */
export async function addUnclaimed(fault: Omit<UsageFault, 'count'>, now = Date.now()): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(KV, 'readwrite');
  const store = tx.objectStore(KV);
  const get = store.get('unclaimed');
  get.onsuccess = () => {
    const days = Array.isArray(get.result) ? (get.result as UsageDay[]) : [];
    const day = utcDay(now);
    const same = days.find((d) => d.day === day) ?? days[days.push(emptyDay(day)) - 1]!;
    addFault(same, fault);
    store.put(days.slice(-UNCLAIMED_DAYS), 'unclaimed');
  };
  await transactionDone(tx);
}

/** Takes the faults the service worker kept, emptying the list in the same transaction */
export async function takeUnclaimed(): Promise<UsageDay[]> {
  const db = await openDb();
  const tx = db.transaction(KV, 'readwrite');
  const store = tx.objectStore(KV);
  let days: UsageDay[] = [];
  const get = store.get('unclaimed');
  get.onsuccess = () => {
    if (Array.isArray(get.result)) days = get.result as UsageDay[];
    if (get.result !== undefined) store.delete('unclaimed');
  };
  await transactionDone(tx);
  return days;
}

/** The account whose statistics may be uploaded in the background; null when signed out or switched off */
export async function setActiveAccount(accountId: string | null): Promise<void> {
  await setKv('active', accountId);
}

/**
 * Adds a delta to the stored summary of its day in one transaction, so tabs and the worker never lose
 * counts. Reads and writes happen in request callbacks so the transaction can never commit in between.
 */
export async function addDelta(accountId: string, delta: UsageDay, localOnly = false): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(DAYS, 'readwrite');
  const store = tx.objectStore(DAYS);
  const key = `${accountId}|${delta.day}`;
  const get = store.get(key);
  get.onsuccess = () => {
    const existing = get.result as DayRecord | undefined;
    // Only the error counters are kept (decision 0069). An older version may have stored exception text in this
    // day, or in the delta it left in localStorage: storing the day again drops it from the phone too.
    const data = { ...mergeDay(existing?.data ?? emptyDay(delta.day), delta), errors: [] };
    const record: DayRecord = existing
      ? { ...existing, revision: existing.revision + 1, data }
      : { key, accountId, day: delta.day, revision: 1, sentRevision: 0, data };
    if (localOnly) record.localOnly = true;
    store.put(record);
  };
  await transactionDone(tx);
}

export async function records(accountId: string): Promise<DayRecord[]> {
  const db = await openDb();
  const all = (await requestResult(
    db.transaction(DAYS).objectStore(DAYS).index('accountId').getAll(accountId)
  )) as DayRecord[];
  return all.sort((a, b) => a.day.localeCompare(b.day));
}

/** True while a day still has changes the server has not confirmed and may receive */
export const isPending = (r: DayRecord): boolean => !r.localOnly && r.revision > r.sentRevision;

/** Sharing was switched off: nothing recorded so far and not yet confirmed will ever be uploaded. */
export async function keepLocal(accountId: string): Promise<void> {
  await eachRecord(accountId, (r, store) => {
    if (isPending(r)) store.put({ ...r, localOnly: true });
  });
}

/** Deletes every stored summary of an account. */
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
  await transactionDone(tx);
}

/**
 * Deletes days older than 90 days. A day still unsent after 30 days is no longer uploaded (it stays on
 * the phone as local-only); those are counted in today's summary, so the console can show that data was
 * lost to a long offline spell.
 */
export async function prune(accountId: string, now = Date.now()): Promise<number> {
  const localCutoff = utcDay(now - USAGE_KEEP_LOCAL_DAYS * DAY_MS);
  const sendCutoff = utcDay(now - USAGE_KEEP_UNSENT_DAYS * DAY_MS);
  let dropped = 0;
  await eachRecord(accountId, (r, store) => {
    if (r.day < localCutoff) store.delete(r.key);
    else if (r.day < sendCutoff && isPending(r)) {
      store.put({ ...r, localOnly: true });
      dropped++;
    }
  });
  if (dropped) {
    const marker = emptyDay(utcDay(now));
    addCount(marker, 'usage.droppedDays', dropped);
    await addDelta(accountId, marker);
  }
  return dropped;
}

/**
 * How long to wait after a failed attempt: doubling up to six hours, drawn between half and all of it, so phones that
 * failed together (an outage) come back apart (decision 0480)
 */
export function backoff(attempts: number, random = Math.random()): number {
  return Math.round((Math.min(6 * HOUR_MS, 2 ** Math.min(attempts, 12) * MINUTE_MS) * (1 + random)) / 2);
}

/** A moment drawn in USAGE_UPLOAD_SPREAD_MS (decision 0480) */
export function spreadDelay(random = Math.random()): number {
  const [least, most] = USAGE_UPLOAD_SPREAD_MS;
  return Math.round(least + (most - least) * random);
}

/**
 * When a due daily upload of a phone that uploaded before may go (decision 0480): the moment drawn in this session.
 * A moment drawn in an earlier session, long past, is drawn again, so a phone opened at the evening's peak still waits.
 */
function spreadMoment(state: UploadState, now: number): number {
  const kept = state.spreadUntil;
  return kept !== undefined && kept > now - USAGE_UPLOAD_SPREAD_MS[1] ? kept : now + spreadDelay();
}

/**
 * How long a returning phone's due daily upload waits for the moment drawn in this session; 0 when it may go now
 * (decision 0480). A first upload and a fault that may go early do not wait. Only the page asks: the service worker's
 * background sync and a page being put away send at once.
 */
export async function holdUpload(accountId: string, now = Date.now()): Promise<number> {
  const stateKey = `upload:${accountId}`;
  const state = await getKv<UploadState>(stateKey);
  if (!state?.lastUploadAt || !due(state, now) || !(await records(accountId)).some(isPending)) return 0;
  const moment = spreadMoment(state, now);
  if (now >= moment) return 0;
  if (moment !== state.spreadUntil) await setKv(stateKey, { ...state, spreadUntil: moment });
  return moment - now;
}

async function markSent(accountId: string, accepted: UsageUploadResult['accepted']): Promise<void> {
  const confirmed = new Map(accepted.map((a) => [a.day, a.revision]));
  await eachRecord(accountId, (r, store) => {
    const revision = confirmed.get(r.day);
    if (revision !== undefined && revision > r.sentRevision)
      store.put({ ...r, sentRevision: Math.min(revision, r.revision) });
  });
}

/**
 * Whether an upload may go now. No wait is ever longer than a day, so a next time further ahead than that comes from
 * a clock that was set back: the upload goes rather than wait for the clock to catch up (R123).
 */
function due(state: UploadState, now: number): boolean {
  return now >= state.nextAttemptAt || state.nextAttemptAt - now > USAGE_UPLOAD_INTERVAL_MS;
}

/** A fault may go before the day's upload: an hour after the last upload, unless the last attempt failed (0116) */
const soonAllowed = (state: UploadState, now: number): boolean =>
  state.attempts === 0 && now - state.lastUploadAt >= USAGE_FAULT_UPLOAD_INTERVAL_MS;

/**
 * A stored day holds a fault the server has not had, and the owner has fault details on. Read from the days
 * themselves, so a fault kept before the app closed still goes soon after it opens again.
 */
async function faultWaits(accountId: string): Promise<boolean> {
  if ((await getKv<boolean>('diagnostics')) === false) return false;
  return (await records(accountId)).some((r) => isPending(r) && !!r.data.faults?.length);
}

export interface UploadOptions {
  /** Defaults to the active account written by the page */
  accountId?: string;
  /** Ignore the 24-hour cadence (used by tests and after a manual retry) */
  force?: boolean;

  now?: number;
  fetchFn?: typeof fetch;
  /** Whether there is a connection. The page passes what it knows (0594); the service worker has only the browser's word */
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
  if (!options.force && !due(state, now) && !(soonAllowed(state, now) && (await faultWaits(accountId))))
    return 'not-due';
  await prune(accountId, now);
  let pending = (await records(accountId)).filter(isPending);
  if (!pending.length) return 'nothing';
  if ((options.online ?? navigator.onLine) === false) return 'offline';

  const fetchFn = options.fetchFn ?? fetch;
  const install = await installId();
  let sentAny = false;
  for (let round = 0; round < 4 && pending.length; round++) {
    let batch = pending.slice(0, USAGE_MAX_DAYS_PER_UPLOAD);
    let body = '';
    for (;;) {
      const upload: UsageUpload = {
        accountId,
        installId: install,
        // An older install may have queued raw exception text. Send only the counters.
        days: batch.map((r) => ({ day: r.day, revision: r.revision, data: { ...r.data, errors: [] } }))
      };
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
      await setKv(stateKey, {
        ...state,
        attempts: state.attempts + 1,
        nextAttemptAt: now + backoff(state.attempts + 1)
      });
      return sentAny ? 'sent' : 'failed';
    }
    if (res.status === 401) {
      await setKv(stateKey, { ...state, nextAttemptAt: now + HOUR_MS });
      return 'signed-out';
    }
    if (res.status === 409) {
      await setKv(stateKey, { ...state, nextAttemptAt: now + USAGE_UPLOAD_INTERVAL_MS });
      return 'mismatch';
    }
    if (!res.ok) {
      // A busy Worker says when to come back in seconds (Retry-After, decision 0480), at most six hours; the drawn
      // wait is a floor
      const asked = Math.min(6 * HOUR_MS, 1000 * Number(res.headers?.get('Retry-After')) || 0);
      await setKv(stateKey, {
        ...state,
        attempts: state.attempts + 1,
        nextAttemptAt: now + Math.max(backoff(state.attempts + 1), asked)
      });
      return sentAny ? 'sent' : 'failed';
    }
    const result = (await res.json().catch(() => ({ accepted: [] }))) as UsageUploadResult;
    await markSent(accountId, result.accepted ?? []);
    // The owner's switch for fault details (decision 0116); a Worker from before it says nothing, which means on
    if (typeof result.diagnostics === 'boolean') await setKv('diagnostics', result.diagnostics).catch(() => undefined);
    sentAny = true;
    const sentDays = new Set(batch.map((r) => r.day));
    pending = pending.filter((r) => !sentDays.has(r.day));
  }
  await setKv(stateKey, {
    lastUploadAt: now,
    nextAttemptAt: now + USAGE_UPLOAD_INTERVAL_MS,
    attempts: 0
  } satisfies UploadState);
  return 'sent';
}
