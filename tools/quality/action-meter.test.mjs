import { it, expect } from 'vitest';
import { meter, metrics, excesses, installUploads } from './support/action-meter.mjs';

it('counts a late first progress sync in installation alongside usage (R258)', async () => {
  const response = (path, method) => ({
    url: () => 'http://localhost/api/v1/' + path,
    request: () => ({ method: () => method })
  });
  const usage = response('usage', 'POST');
  const sync = response('progress/sync', 'POST');
  const late = Promise.withResolvers();
  const uploads = installUploads({
    waitForResponse(match) {
      return [response('progress/sync', 'GET'), usage].find(match) ?? late.promise.then((res) => match(res) && res);
    }
  });
  late.resolve(sync);
  expect(await uploads).toEqual([usage, sync]);
});

it('uses rows scanned for first and batched statements, and counts object calls', async () => {
  const answer = { results: [{ n: 42 }], meta: { rows_read: 1000, rows_written: 1 } };
  const bindings = meter({
    DB: { prepare: () => ({ all: () => answer }), batch: () => [answer, answer] },
    OBJECTS: { head() {}, get() {}, put() {} }
  });
  const query = bindings.DB.prepare('SELECT count(*) AS n FROM examples');
  expect(await query.first('n')).toBe(42);
  await bindings.DB.batch([query, query]);
  bindings.OBJECTS.head();
  bindings.OBJECTS.get();
  bindings.OBJECTS.put();
  expect(bindings.counters).toMatchObject({ rowsRead: 3000, rowsWritten: 3, r2Reads: 2, r2Writes: 1 });
});
const single = Object.fromEntries(metrics.map((k) => [k, 1]));
const budgets = { action: { observed: single, limit: single } };
it.each(metrics)('stops a jump from one to a thousand in %s', (key) => {
  expect(excesses(budgets, { action: { ...single } })).toEqual([]);
  expect(excesses(budgets, { action: { ...single, [key]: 1000 } })).toHaveLength(1);
  expect(excesses(budgets, { action: { ...single, [key]: undefined } })).toHaveLength(1);
});
it('fails if a journey, baseline or D1 counter disappears', async () => {
  expect(excesses(budgets, {})).toHaveLength(1);
  expect(excesses({}, { action: single })).toHaveLength(1);
  const { DB } = meter({ DB: { prepare: () => ({ all: () => ({ results: [], meta: {} }) }) } });
  await expect(DB.prepare('SELECT 1').all()).rejects.toThrow('Missing D1');
});
