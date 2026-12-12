import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addCount, emptyDay, USAGE_UPLOAD_INTERVAL_MS } from '@fluent/shared/usage';
import { utcDay } from '@fluent/shared/time';
import { addDelta, clearAccount, getKv, prune, records, uploadIfDue } from './usage-store.ts';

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

  it('drops days older than 45 days and records how many were unsent', async () => {
    const now = Date.now();
    await addDelta(ACCOUNT, delta(utcDay(now - 50 * DAY)));
    await addDelta(ACCOUNT, delta(utcDay(now - 2 * DAY)));
    expect(await prune(ACCOUNT, now)).toBe(1);
    const days = (await records(ACCOUNT)).map((r) => r.day);
    expect(days).toEqual([utcDay(now - 2 * DAY), utcDay(now)]);
    const today = (await records(ACCOUNT)).find((r) => r.day === utcDay(now));
    expect(today?.data.counters['usage.droppedDays']).toBe(1);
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
