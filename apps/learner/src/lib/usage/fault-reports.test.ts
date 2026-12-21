import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FAULT_REPORTS_KEY } from '@fluent/shared/usage';
import { DAY_MS } from '@fluent/shared/time';
import { dropReports, keepReport, markReported, sendReports } from './fault-reports.ts';

// Decision 0481: the first of each fault of a day, cleaned on the phone, waits in localStorage until it is sent.
const ORIGIN = 'https://fluent.example';
const NOW = Date.parse('2026-12-21T12:00:00Z');
const fault = { kind: 'script', name: 'TypeError', where: 'index-a1.js:1:2', generation: 12 } as const;
const error = Object.assign(new TypeError('Cannot read "my note"'), {
  stack: `TypeError: x\n    at f (${ORIGIN}/assets/index-a1.js:1:2)\n    at g (https://other.example/a.js:3:4)`
});
const context = { platform: 'ios', interfaceLanguage: 'pt-BR' } as const;
let store: Record<string, string>;
const kept = () => JSON.parse(store[FAULT_REPORTS_KEY] ?? 'null');
const ok = (_url: string, _init: RequestInit) => Promise.resolve(new Response('{}', { status: 200 }));

beforeEach(() => {
  store = {};
  vi.stubGlobal('localStorage', {
    setItem: (key: string, value: string) => void (store[key] = value),
    getItem: (key: string) => store[key] ?? null,
    removeItem: (key: string) => void delete store[key]
  });
  vi.stubGlobal('navigator', { onLine: true });
});
afterEach(() => vi.unstubAllGlobals());

it('keeps the first of each fault of a day, cleaned, with own-script places and the last actions', () => {
  keepReport('ana', fault, error, [[3, 'rating.knew']], NOW, ORIGIN);
  keepReport('ana', fault, error, [], NOW + 1000, ORIGIN);
  expect(kept().reports).toEqual([
    { ...fault, at: NOW, message: 'Cannot read <text>', frames: ['index-a1.js:1:2'], trail: [[3, 'rating.knew']] }
  ]);
  expect(JSON.stringify(store)).not.toContain('my note');
  // The next UTC day it is a new fault; another account starts its own list
  keepReport('ana', fault, error, [], NOW + DAY_MS, ORIGIN);
  expect(kept().reports).toHaveLength(2);
  keepReport('ben', fault, 'not an error', [], NOW + DAY_MS, ORIGIN);
  expect(kept()).toMatchObject({ accountId: 'ben', reports: [{ message: '', frames: [] }] });
});

it('sends five a request, keeps a sent one a day for Report an issue, and waits after a failure', async () => {
  for (let i = 0; i < 7; i++) keepReport('ana', { ...fault, generation: i }, error, [], NOW, ORIGIN);
  const send = vi.fn(ok);
  expect(await sendReports('ana', context, send as typeof fetch, NOW)).toBe('sent');
  expect(send).toHaveBeenCalledTimes(2);
  const first = JSON.parse(send.mock.calls[0]![1]!.body as string);
  expect(first).toMatchObject({ accountId: 'ana', context });
  expect(first.reports).toHaveLength(5);
  expect(first.reports[0]).not.toHaveProperty('sent');
  expect(await sendReports('ana', context, send as typeof fetch, NOW)).toBe('nothing');

  // Report an issue sends the day's reports again, marked, so the server keeps them
  markReported('ana', NOW + 1000);
  const busy = vi.fn(() => Promise.resolve(new Response('', { status: 503 })));
  expect(await sendReports('ana', context, busy as typeof fetch, NOW + 1000)).toBe('failed');
  expect(busy).toHaveBeenCalledOnce();
  expect(await sendReports('ana', context, send as typeof fetch, NOW + 1000)).toBe('sent');
  expect(JSON.parse(send.mock.calls.at(-1)![1]!.body as string).reports[0].reported).toBe(true);

  // A day later the sent ones are gone; switching sharing off drops the rest
  keepReport('ana', { ...fault, name: 'RangeError' }, error, [], NOW + DAY_MS + 2000, ORIGIN);
  markReported('ana', NOW + DAY_MS + 2000);
  expect(kept().reports).toHaveLength(1);
  dropReports();
  expect(kept()).toBeNull();
});

it('sends nothing offline and drops a report the server refuses as invalid', async () => {
  keepReport('ana', fault, error, [], NOW, ORIGIN);
  vi.stubGlobal('navigator', { onLine: false });
  const refuse = vi.fn(() => Promise.resolve(new Response('', { status: 400 })));
  expect(await sendReports('ana', context, refuse as typeof fetch, NOW)).toBe('nothing');
  vi.stubGlobal('navigator', { onLine: true });
  expect(await sendReports('ana', context, refuse as typeof fetch, NOW)).toBe('sent');
  expect(await sendReports('ana', context, refuse as typeof fetch, NOW)).toBe('nothing');
  expect(refuse).toHaveBeenCalledOnce();
});
