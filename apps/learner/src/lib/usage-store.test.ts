import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addCount, emptyDay, sanitizeDay, USAGE_UPLOAD_INTERVAL_MS } from '@fluent/shared/usage';
import { utcDay } from '@fluent/shared/time';
import { addDelta, clearAccount, getKv, keepLocal, prune, records, uploadIfDue } from './usage-store.ts';

const DAY = 86_400_000;
const ACCOUNT = 'acct-1';

function delta(day: string, name = 'rate.recalled', n = 1) {
  const d = emptyDay(day);
  addCount(d, name, n);
  return d;
}

function server(status = 200) {
  const bodies: { days: { day: string; revision: number }[] }[] = [];
  const fetchFn = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    bodies.push(body);
    return new Response(
      JSON.stringify({
        accepted: body.days.map((d: { day: string; revision: number }) => ({ day: d.day, revision: d.revision }))
      }),
      { status }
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

  it('stops sending days unsent after 45 days, keeps them on the phone, and deletes them after 90', async () => {
    const now = Date.now();
    await addDelta(ACCOUNT, delta(utcDay(now - 95 * DAY)));
    await addDelta(ACCOUNT, delta(utcDay(now - 50 * DAY)));
    await addDelta(ACCOUNT, delta(utcDay(now - 2 * DAY)));
    expect(await prune(ACCOUNT, now)).toBe(1);
    const all = await records(ACCOUNT);
    expect(all.map((r) => r.day)).toEqual([utcDay(now - 50 * DAY), utcDay(now - 2 * DAY), utcDay(now)]);
    expect(all[0]?.localOnly).toBe(true);
    expect(all.find((r) => r.day === utcDay(now))?.data.counters['usage.droppedDays']).toBe(1);
    expect(await prune(ACCOUNT, now)).toBe(0);
    const api = server();
    await uploadIfDue({ accountId: ACCOUNT, now, fetchFn: api.fetchFn, online: true });
    expect(api.bodies[0]?.days.map((d) => d.day)).toEqual([utcDay(now - 2 * DAY), utcDay(now)]);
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
