import { it, expect } from 'vitest';
import { parseBatch } from '@fluent/shared/progress-sync';
import { population, profile, batch } from './profile.mjs';
import { markdown, summarize, monthlyUsd } from './report.mjs';

it('accepts only the three populations, never a destination or extra argument', () => {
  expect(['10k', '100k', '1m'].map((size) => population([size]))).toEqual([10000, 100000, 1000000]);
  for (const args of [[], ['0'], ['1K'], ['10k', 'https://example.com'], ['constructor']])
    expect(() => population(args)).toThrow();
});

it('replays the browser sample without offline launches and keeps the hour separate', () => {
  const sample = Array.from({ length: 258 }, (_, i) => profile(i + 1)).filter((day) => !day.hour);
  expect(sample).toHaveLength(233);
  expect(sample.reduce((n, p) => n + p.launches, 0)).toBe(508 - 72);
  expect(sample.reduce((n, p) => n + p.ratings, 0)).toBe(378);
  const plan = profile(10);
  const sent = Array.from({ length: plan.pushes }, (_, i) =>
    batch(10, i + 1, plan, '2026-12-18', Date.UTC(2026, 11, 18, 12))
  );
  expect(sent.map(parseBatch)).toEqual(sent);
  expect(new Set(sent.flatMap((b) => b.changes.map((c) => c.card))).size).toBe(100);
  expect(new Set(sent.map((b) => b.id)).size).toBe(14);
  expect(plan.clips).toBe(30);
});

it('charges the base once, applies the two SQL allowances separately and rounds R2 and object units', () => {
  const day = {
    requests: 500000,
    cpuMs: 500000,
    rowsRead: 1600000,
    rowsWritten: 640000,
    r2Reads: 310000,
    r2Writes: 0,
    storeRequests: 0,
    storeReads: 0,
    storeWrites: 0,
    storeMs: 0
  };
  expect(monthlyUsd(day)).toBeCloseTo(6.5);
  expect(monthlyUsd({ ...day, storeRequests: 170000, storeWrites: 1500000 })).toBeCloseTo(7.25);
  expect(monthlyUsd({ ...day, r2Reads: 333334, storeMs: 110000000 })).toBeCloseTo(6.5 + 0.36 + 12.5);
});

function observation() {
  const metrics = {};
  for (const [name, count] of Object.entries({
    update_ms: 34,
    script_ms: 68,
    sign_in_ms: 2,
    account_ms: 20,
    sync_ms: 66,
    clip_ms: 114,
    usage_ms: 20,
    http_req_duration: 324,
    http_reqs: 324,
    errors: 0,
    server_errors: 0,
    iterations: 20
  }))
    metrics[name] = { values: { count, rate: 100, 'p(50)': 2, 'p(95)': 8, 'p(99)': 11, max: 16 } };
  const counts = {
    rowsRead: 100,
    rowsWritten: 20,
    r2Reads: 8,
    r2Writes: 0,
    storeReads: 50,
    storeWrites: 20,
    storeRequests: 34,
    storeMs: 150
  };
  return {
    metrics,
    cpu: 300,
    uploads: 20,
    counts: { sample: { ...counts, requests: 224 }, hour: { ...counts, requests: 100 } }
  };
}

it('reports the first baseline, then signed differences including storage, latency and monthly cost', () => {
  const data = observation();
  const first = summarize(data, 20);
  expect(first.complete).toBe(true);
  expect(markdown(first, null, 'a.json')).toContain('First run');
  data.metrics.http_req_duration.values['p(95)'] = 4;
  data.counts.sample.storeReads += 2;
  const report = markdown(summarize(data, 20), first, 'b.json');
  expect(report).toContain('All requests, p95 ms | 4 | 8 | -4');
  expect(report).toContain('Durable Object rows read | 102 | 100 | 2');
  expect(report).toContain('USD per learner per month | 0.25 | 0.25 | 0');
});

it('keeps failures visible and withholds cost estimates on missing work', () => {
  for (const breakRun of [
    (d) => d.metrics.errors.values.count++,
    (d) => d.metrics.iterations.values.count--,
    (d) => d.uploads--,
    (d) => delete d.metrics.clip_ms,
    (d) => delete d.counts.hour.storeReads,
    (d) => d.counts.sample.requests--,
    (d) => d.counts.sample.r2Writes++
  ]) {
    const data = observation();
    breakRun(data);
    const result = summarize(data, 20);
    expect(result.complete).toBe(false);
    expect(result.costs).toBeUndefined();
  }
});
