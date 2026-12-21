import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addCount,
  addFault,
  emptyDay,
  sanitizeDay,
  USAGE_FAULT_UPLOAD_INTERVAL_MS,
  USAGE_UPLOAD_INTERVAL_MS,
  USAGE_UPLOAD_SPREAD_MS
} from '@fluent/shared/usage';
import { utcDay } from '@fluent/shared/time';
import {
  addDelta,
  addUnclaimed,
  backoff,
  clearAccount,
  getKv,
  keepLocal,
  prune,
  records,
  holdUpload,
  setKv,
  spreadDelay,
  takeUnclaimed,
  uploadIfDue
} from './usage-store.ts';

const DAY = 86_400_000;
const ACCOUNT = 'acct-1';

function delta(day: string, name = 'rate.recalled', n = 1) {
  const d = emptyDay(day);
  addCount(d, name, n);
  return d;
}

/** A day with one fault on it (decision 0116) */
function withFault(day: string) {
  const d = delta(day);
  addFault(d, { kind: 'save', name: 'QuotaExceededError', where: 'rate', generation: 9 });
  return d;
}

function server(status = 200, headers: Record<string, string> = {}) {
  const bodies: { days: { day: string; revision: number }[] }[] = [];
  const fetchFn = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    bodies.push(body);
    return new Response(
      JSON.stringify({
        accepted: body.days.map((d: { day: string; revision: number }) => ({ day: d.day, revision: d.revision }))
      }),
      { status, headers }
    );
  });
  return { fetchFn: fetchFn as unknown as typeof fetch, bodies, calls: fetchFn };
}

beforeEach(async () => {
  await clearAccount(ACCOUNT);
  await clearAccount('acct-2');
  for (const key of [`upload:${ACCOUNT}`, 'active']) {
    const { setKv } = await import('./usage-store.ts');
    await setKv(key, null);
  }
});

describe('usage store', () => {
  it('merges deltas into one record per day and bumps the revision', async () => {
    const today = utcDay();
    await addDelta(ACCOUNT, delta(today));
    await addDelta(ACCOUNT, delta(today, 'rate.recalled', 2));
    const [r] = await records(ACCOUNT);
    expect(r?.revision).toBe(2);
    expect(r?.sentRevision).toBe(0);
    expect(r?.data.counters['rate.recalled']).toBe(3);
  });

  it('keeps collecting offline and uploads everything once a connection returns', async () => {
    const now = Date.now();
    await addDelta(ACCOUNT, delta(utcDay(now - DAY)));
    await addDelta(ACCOUNT, delta(utcDay(now)));
    const api = server();
    expect(await uploadIfDue({ accountId: ACCOUNT, now, fetchFn: api.fetchFn, online: false })).toBe('offline');
    expect(api.calls).not.toHaveBeenCalled();
    expect(await uploadIfDue({ accountId: ACCOUNT, now, fetchFn: api.fetchFn, online: true })).toBe('sent');
    expect(api.bodies[0]?.days.map((d) => d.day)).toEqual([utcDay(now - DAY), utcDay(now)]);
    const all = await records(ACCOUNT);
    expect(all.every((r) => r.sentRevision === r.revision)).toBe(true);
  });

  it('waits 24 hours between uploads, then sends only what changed', async () => {
    const now = Date.now();
    const api = server();
    await addDelta(ACCOUNT, delta(utcDay(now)));
    expect(await uploadIfDue({ accountId: ACCOUNT, now, fetchFn: api.fetchFn, online: true })).toBe('sent');
    await addDelta(ACCOUNT, delta(utcDay(now)));
    expect(await uploadIfDue({ accountId: ACCOUNT, now: now + 3_600_000, fetchFn: api.fetchFn, online: true })).toBe(
      'not-due'
    );
    expect(
      await uploadIfDue({ accountId: ACCOUNT, now: now + USAGE_UPLOAD_INTERVAL_MS, fetchFn: api.fetchFn, online: true })
    ).toBe('sent');
    expect(api.bodies).toHaveLength(2);
    expect(api.bodies[1]?.days).toHaveLength(1);
    expect(api.bodies[1]?.days[0]?.revision).toBe(2);
  });

  it('waits for a moment drawn in the session before a returning phone sends its day (0480)', async () => {
    const now = Date.now();
    const api = server();
    await addDelta(ACCOUNT, delta(utcDay(now)));
    // A first upload goes at once: new phones are spread already
    expect(await holdUpload(ACCOUNT, now)).toBe(0);
    await uploadIfDue({ accountId: ACCOUNT, now, fetchFn: api.fetchFn, online: true });
    await addDelta(ACCOUNT, delta(utcDay(now)));
    // Not due yet: nothing to hold
    expect(await holdUpload(ACCOUNT, now + 1000)).toBe(0);
    const later = now + USAGE_UPLOAD_INTERVAL_MS;
    const wait = await holdUpload(ACCOUNT, later);
    expect(wait).toBeGreaterThanOrEqual(USAGE_UPLOAD_SPREAD_MS[0]);
    expect(wait).toBeLessThanOrEqual(USAGE_UPLOAD_SPREAD_MS[1]);
    // The same moment holds through the session, and then the day goes
    expect(await holdUpload(ACCOUNT, later + 1000)).toBe(wait - 1000);
    expect(await holdUpload(ACCOUNT, later + wait)).toBe(0);
    expect(await uploadIfDue({ accountId: ACCOUNT, now: later + wait, fetchFn: api.fetchFn, online: true })).toBe(
      'sent'
    );
    expect(api.bodies).toHaveLength(2);
  });

  it('draws a new moment in a later session rather than send as the app opens (0480)', async () => {
    const now = Date.now();
    const api = server();
    await addDelta(ACCOUNT, delta(utcDay(now)));
    await uploadIfDue({ accountId: ACCOUNT, now, fetchFn: api.fetchFn, online: true });
    await addDelta(ACCOUNT, delta(utcDay(now)));
    const later = now + USAGE_UPLOAD_INTERVAL_MS;
    expect(await holdUpload(ACCOUNT, later)).toBeGreaterThan(0);
    // That session ended before its moment; the next one, hours later, waits again
    const next = later + 3 * 3_600_000;
    expect(await holdUpload(ACCOUNT, next)).toBeGreaterThanOrEqual(USAGE_UPLOAD_SPREAD_MS[0]);
    // Put away (or the service worker): the upload itself never waits
    expect(await uploadIfDue({ accountId: ACCOUNT, now: next, fetchFn: api.fetchFn, online: true })).toBe('sent');
  });

  it('draws the waits so phones that failed together come back apart (0480)', () => {
    expect(backoff(1, 0)).toBe(60_000);
    expect(backoff(1, 1)).toBe(120_000);
    expect(backoff(20, 0)).toBe(3 * 3_600_000);
    expect(backoff(20, 1)).toBe(6 * 3_600_000);
    expect(spreadDelay(0)).toBe(USAGE_UPLOAD_SPREAD_MS[0]);
    expect(spreadDelay(1)).toBe(USAGE_UPLOAD_SPREAD_MS[1]);
  });

  it('comes back when a busy Worker asks, never sooner than its own drawn wait (0480)', async () => {
    const now = Date.now();
    await addDelta(ACCOUNT, delta(utcDay(now)));
    const busy = server(503, { 'Retry-After': '3600' });
    expect(await uploadIfDue({ accountId: ACCOUNT, now, fetchFn: busy.fetchFn, online: true })).toBe('failed');
    const state = await getKv<{ nextAttemptAt: number }>(`upload:${ACCOUNT}`);
    expect(state!.nextAttemptAt).toBe(now + 3_600_000);
    expect(await uploadIfDue({ accountId: ACCOUNT, now: now + 3_599_000, fetchFn: busy.fetchFn, online: true })).toBe(
      'not-due'
    );
  });

  it('backs off after a failure and keeps the data', async () => {
    const now = Date.now();
    await addDelta(ACCOUNT, delta(utcDay(now)));
    const failing = server(503);
    expect(await uploadIfDue({ accountId: ACCOUNT, now, fetchFn: failing.fetchFn, online: true })).toBe('failed');
    const state = await getKv<{ nextAttemptAt: number; attempts: number }>(`upload:${ACCOUNT}`);
    expect(state?.attempts).toBe(1);
    expect(state!.nextAttemptAt).toBeGreaterThan(now);
    expect(await uploadIfDue({ accountId: ACCOUNT, now: now + 1000, fetchFn: failing.fetchFn, online: true })).toBe(
      'not-due'
    );
    const [r] = await records(ACCOUNT);
    expect(r!.revision).toBeGreaterThan(r!.sentRevision);
  });

  it('treats a network error like a failure and a signed-out session as a pause', async () => {
    const now = Date.now();
    await addDelta(ACCOUNT, delta(utcDay(now)));
    const throwing = vi.fn(async () => {
      throw new TypeError('offline');
    }) as unknown as typeof fetch;
    expect(await uploadIfDue({ accountId: ACCOUNT, now, fetchFn: throwing, online: true })).toBe('failed');
    expect(
      await uploadIfDue({ accountId: ACCOUNT, now: now + 7 * DAY, fetchFn: server(401).fetchFn, online: true })
    ).toBe('signed-out');
  });

  it('stops sending days unsent after 30 days, keeps them on the phone, and deletes them after 90', async () => {
    const now = Date.now();
    await addDelta(ACCOUNT, delta(utcDay(now - 95 * DAY)));
    await addDelta(ACCOUNT, delta(utcDay(now - 31 * DAY)));
    await addDelta(ACCOUNT, delta(utcDay(now - 30 * DAY)));
    expect(await prune(ACCOUNT, now)).toBe(1);
    const all = await records(ACCOUNT);
    expect(all.map((r) => r.day)).toEqual([utcDay(now - 31 * DAY), utcDay(now - 30 * DAY), utcDay(now)]);
    expect(all[0]?.localOnly).toBe(true);
    expect(all.find((r) => r.day === utcDay(now))?.data.counters['usage.droppedDays']).toBe(1);
    expect(await prune(ACCOUNT, now)).toBe(0);
    const api = server();
    await uploadIfDue({ accountId: ACCOUNT, now, fetchFn: api.fetchFn, online: true });
    expect(api.bodies[0]?.days.map((d) => d.day)).toEqual([utcDay(now - 30 * DAY), utcDay(now)]);
  });

  it('keeps collecting while sharing is off but never uploads what was recorded then', async () => {
    const now = Date.now();
    await addDelta(ACCOUNT, delta(utcDay(now - DAY)));
    await keepLocal(ACCOUNT);
    await addDelta(ACCOUNT, delta(utcDay(now)), true);
    await addDelta(ACCOUNT, delta(utcDay(now)));
    const all = await records(ACCOUNT);
    expect(all).toHaveLength(2);
    expect(all.every((r) => r.localOnly)).toBe(true);
    expect(all.find((r) => r.day === utcDay(now))?.data.counters['rate.recalled']).toBe(2);
    const api = server();
    expect(await uploadIfDue({ accountId: ACCOUNT, now, fetchFn: api.fetchFn, online: true })).toBe('nothing');
    expect(api.calls).not.toHaveBeenCalled();
    await addDelta(ACCOUNT, delta(utcDay(now + DAY)));
    expect(await uploadIfDue({ accountId: ACCOUNT, now: now + DAY, fetchFn: api.fetchFn, online: true })).toBe('sent');
    expect(api.bodies[0]?.days.map((d) => d.day)).toEqual([utcDay(now + DAY)]);
  });

  it('keeps accounts apart and clears one on request', async () => {
    await addDelta(ACCOUNT, delta(utcDay()));
    await addDelta('acct-2', delta(utcDay()));
    await clearAccount(ACCOUNT);
    expect(await records(ACCOUNT)).toEqual([]);
    expect(await records('acct-2')).toHaveLength(1);
  });

  it('does nothing without an active account', async () => {
    expect(await uploadIfDue({ fetchFn: server().fetchFn })).toBe('disabled');
  });
});

/** Exception text, the way versions before decision 0069 recorded it */
const PRIVATE = {
  message: 'person@example.com code=123456 note-private card-123',
  source: 'personal/secret?token=private',
  count: 2
};
const PRIVATE_TEXT = /person@|123456|note-private|card-123|personal|secret|token=private/;

/** Stores a day the way an older version did, error text and all, without going through addDelta */
async function storeAsOlderVersion(day: ReturnType<typeof emptyDay>): Promise<void> {
  await addDelta(ACCOUNT, emptyDay(day.day)); // opens the database with its stores
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('fluent-usage');
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('days', 'readwrite');
    const key = `${ACCOUNT}|${day.day}`;
    tx.objectStore('days').put({ key, accountId: ACCOUNT, day: day.day, revision: 1, sentRevision: 0, data: day });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

it('shares only error counts, even for a day already queued offline (R67)', async () => {
  const day = delta(utcDay(), 'error.promise', 2);
  day.errors.push({ ...PRIVATE });
  await storeAsOlderVersion(day);
  const api = server();
  expect(await uploadIfDue({ accountId: ACCOUNT, online: false, fetchFn: api.fetchFn })).toBe('offline');
  expect(await uploadIfDue({ accountId: ACCOUNT, online: true, fetchFn: api.fetchFn })).toBe('sent');
  expect(sanitizeDay(day)?.errors).toEqual([
    { message: 'Unhandled promise rejection', source: 'error.promise', count: 2 }
  ]);
  for (const result of [api.bodies, sanitizeDay(day)]) {
    const text = JSON.stringify(result);
    expect(text).toContain('"error.promise":2');
    expect(text).not.toMatch(PRIVATE_TEXT);
  }
});

it('keeps no exception text on the phone either: storing a day again drops what an older version saved', async () => {
  const old = delta(utcDay(), 'error.js');
  old.errors.push({ ...PRIVATE });
  await storeAsOlderVersion(old);
  // A delta an older version left in localStorage when the app closed carries its text too
  const leftover = delta(utcDay(), 'error.js');
  leftover.errors.push({ ...PRIVATE, message: 'Cannot read note-private' });
  await addDelta(ACCOUNT, leftover);
  const [stored] = await records(ACCOUNT);
  expect(stored!.data.counters['error.js']).toBe(2);
  expect(stored!.data.errors).toEqual([]);
  expect(JSON.stringify(stored)).not.toMatch(PRIVATE_TEXT);
});

it('uploads again after the phone’s clock was set back from a date far ahead (R123)', async () => {
  const now = Date.now();
  const ahead = now + 300 * DAY; // the clock was wrong by months when the last upload happened
  await addDelta(ACCOUNT, delta(utcDay(ahead)));
  const api = server();
  expect(await uploadIfDue({ accountId: ACCOUNT, now: ahead, fetchFn: api.fetchFn, online: true })).toBe('sent');
  await addDelta(ACCOUNT, delta(utcDay(now)));
  // Back on the right date, the next upload is not 300 days away: no wait is ever longer than a day.
  expect(await uploadIfDue({ accountId: ACCOUNT, now: now + 60_000, fetchFn: api.fetchFn, online: true })).toBe('sent');
  expect(api.calls).toHaveBeenCalledTimes(2);
});

describe('faults (decision 0116)', () => {
  it('sends a fault an hour after the last upload instead of a day, unless the last attempt failed', async () => {
    await setKv('diagnostics', null);
    const now = Date.now();
    await addDelta(ACCOUNT, delta(utcDay(now)));
    const api = server();
    expect(await uploadIfDue({ accountId: ACCOUNT, now, fetchFn: api.fetchFn, online: true })).toBe('sent');
    // A count alone waits for the day's upload
    await addDelta(ACCOUNT, delta(utcDay(now)));
    const later = now + USAGE_FAULT_UPLOAD_INTERVAL_MS;
    expect(await uploadIfDue({ accountId: ACCOUNT, now: later, fetchFn: api.fetchFn, online: true })).toBe('not-due');
    // A stored fault goes an hour after the last upload, not sooner, even from a new launch: the days say so
    await addDelta(ACCOUNT, withFault(utcDay(now)));
    const soon = later - 1000;
    expect(await uploadIfDue({ accountId: ACCOUNT, now: soon, fetchFn: api.fetchFn, online: true })).toBe('not-due');
    const failing = server(500);
    expect(await uploadIfDue({ accountId: ACCOUNT, now: later, fetchFn: failing.fetchFn, online: true })).toBe(
      'failed'
    );
    // After a failure the back-off holds, fault or not
    expect(await uploadIfDue({ accountId: ACCOUNT, now: later + 1000, fetchFn: api.fetchFn, online: true })).toBe(
      'not-due'
    );
    expect(api.calls).toHaveBeenCalledTimes(1);
  });

  it('sends a stored fault within the hour, and waits for the day when fault details are off', async () => {
    const now = Date.now();
    await addDelta(ACCOUNT, delta(utcDay(now)));
    const api = server();
    expect(await uploadIfDue({ accountId: ACCOUNT, now, fetchFn: api.fetchFn, online: true })).toBe('sent');
    await addDelta(ACCOUNT, withFault(utcDay(now)));
    const later = now + USAGE_FAULT_UPLOAD_INTERVAL_MS;
    await setKv('diagnostics', false);
    expect(await uploadIfDue({ accountId: ACCOUNT, now: later, fetchFn: api.fetchFn, online: true })).toBe('not-due');
    await setKv('diagnostics', null);
    expect(await uploadIfDue({ accountId: ACCOUNT, now: later, fetchFn: api.fetchFn, online: true })).toBe('sent');
    // Sent: the next fault waits another hour
    await addDelta(ACCOUNT, withFault(utcDay(now)));
    expect(await uploadIfDue({ accountId: ACCOUNT, now: later + 1000, fetchFn: api.fetchFn, online: true })).toBe(
      'not-due'
    );
  });

  it('keeps the owner’s switch from the Worker’s answer', async () => {
    await setKv('diagnostics', null);
    await addDelta(ACCOUNT, delta(utcDay()));
    const fetchFn = (async () =>
      new Response(JSON.stringify({ accepted: [], diagnostics: false }), { status: 200 })) as unknown as typeof fetch;
    await uploadIfDue({ accountId: ACCOUNT, fetchFn, online: true });
    expect(await getKv('diagnostics')).toBe(false);
  });

  it('keeps the service worker’s faults, one record per kind, until the app takes them', async () => {
    const now = Date.now();
    const fault = { kind: 'offline', name: 'TypeError', where: 'assets', generation: 9 } as const;
    await addUnclaimed(fault, now);
    await addUnclaimed(fault, now);
    await addUnclaimed({ ...fault, kind: 'rollback', name: '', where: '' }, now - DAY);
    const days = await takeUnclaimed();
    expect(days.map((d) => [d.day, d.faults])).toEqual([
      [utcDay(now), [{ ...fault, count: 2 }]],
      [utcDay(now - DAY), [{ ...fault, kind: 'rollback', name: '', where: '', count: 1 }]]
    ]);
    expect(await takeUnclaimed()).toEqual([]);
  });

  it('keeps a week of the service worker’s faults at most', async () => {
    const now = Date.now();
    for (let i = 10; i >= 0; i--)
      await addUnclaimed({ kind: 'worker', name: 'TypeError', where: 'sw.js:1:2', generation: 1 }, now - i * DAY);
    const days = await takeUnclaimed();
    expect(days).toHaveLength(7);
    expect(days.at(-1)?.day).toBe(utcDay(now));
  });
});
