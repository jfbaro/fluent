/** Count local Cloudflare calls, including scanned rows even when SQL returns one value. */
export const metrics = ['rowsRead', 'rowsWritten', 'r2Reads', 'r2Writes', 'requests', 'cpuMs'];

function postResponse(page, path) {
  return page.waitForResponse((res) => new URL(res.url()).pathname === path && res.request().method() === 'POST');
}

export function progressResponse(page) {
  return postResponse(page, '/api/v1/progress/sync');
}

/** Observe both background requests before sign-in. Either can finish first (0249). */
export function installUploads(page) {
  return Promise.all([postResponse(page, '/api/v1/usage'), progressResponse(page)]);
}

export function meter({ DB, OBJECTS = {} }) {
  const counters = Object.fromEntries(metrics.map((k) => [k, 0]));
  const record = ({ meta }) => {
    if (![meta?.rows_read, meta?.rows_written].every(Number.isSafeInteger)) throw Error('Missing D1 counters');
    counters.rowsRead += meta.rows_read;
    counters.rowsWritten += meta.rows_written;
  };
  const one = async (promise) => {
    const result = await promise;
    record(result);
    return result;
  };
  function statement(raw) {
    return {
      raw,
      bind: (...args) => statement(raw.bind(...args)),
      run: () => one(raw.run()),
      all: () => one(raw.all()),
      async first(column) {
        const row = (await one(raw.all())).results[0];
        if (!row) return null;
        return column === undefined ? row : row[column];
      }
    };
  }
  const call =
    (method, counter) =>
    (...args) => {
      counters[counter]++;
      return method.call(OBJECTS, ...args);
    };
  return {
    counters,
    DB: {
      prepare: (sql) => statement(DB.prepare(sql)),
      async batch(statements) {
        const results = await DB.batch(statements.map((s) => s.raw));
        results.forEach(record);
        return results;
      }
    },
    OBJECTS: {
      get: call(OBJECTS.get, 'r2Reads'),
      head: call(OBJECTS.head, 'r2Reads'),
      list: call(OBJECTS.list, 'r2Reads'),
      put: call(OBJECTS.put, 'r2Writes'),
      delete: call(OBJECTS.delete, 'r2Writes')
    }
  };
}

export function excesses(baselines, measurements) {
  const problems = [];
  const names = new Set([...Object.keys(baselines), ...Object.keys(measurements)]);
  if (!names.size) return ['No actions measured'];
  for (const name of names) {
    const row = measurements[name],
      base = baselines[name];
    if (!base || !row) {
      problems.push(name + ' needs a baseline and measurement');
      continue;
    }
    for (const field of metrics) {
      const value = row[field],
        observed = base.observed?.[field],
        limit = base.limit?.[field];
      if (![value, observed, limit].every((n) => Number.isFinite(n) && n >= 0) || limit < observed || value > limit)
        problems.push(`${name} ${field}: ${value}, baseline ${observed}, limit ${limit}`);
    }
  }
  return problems;
}
