/**
 * Summarises a local load test (decision 0244): requests, reads, writes and CPU per learner, and the monthly cost they
 * imply on Cloudflare's prices (docs/operations/load-test.md).
 */
import { HOUR_INTERVAL, profile } from './profile.mjs';

// USD for 30 repeats of the same population. Sources, rounding and omissions
// are in docs/operations/load-test.md. Keep the two SQLite allowances separate.
export function monthlyUsd(day) {
  const over = (value, included) => Math.max(0, (value * 30) / 1e6 - included);
  const rows = (read, written) => over(read, 25000) * 0.001 + over(written, 50);
  return (
    5 +
    over(day.requests, 10) * 0.3 +
    over(day.cpuMs, 30) * 0.02 +
    rows(day.rowsRead, day.rowsWritten) +
    Math.ceil(over(day.r2Reads, 10)) * 0.36 +
    Math.ceil(over(day.r2Writes, 1)) * 4.5 +
    Math.ceil(over(day.storeRequests, 1)) * 0.15 +
    Math.ceil(over(day.storeMs / 8000, 0.4)) * 12.5 +
    Math.ceil(over(day.storeReads, 25000)) * 0.001 +
    Math.ceil(over(day.storeWrites, 50))
  );
}

const oldHour = {
  requests: 50,
  rowsRead: 160,
  rowsWritten: 64,
  r2Reads: 31,
  r2Writes: 0,
  cpuMs: 50,
  storeRequests: 0,
  storeMs: 0,
  storeReads: 0,
  storeWrites: 0
};
const keys = Object.keys(oldHour);
const transform = (fn) => Object.fromEntries(keys.map((key) => [key, fn(key)]));
const round = (n) => Number(n.toFixed(9));

export function summarize({ metrics, counts, cpu, uploads }, learners, sample) {
  const total = transform((key) => (key === 'cpuMs' ? cpu : counts.sample[key] + counts.hour[key]));
  const values = (name) => metrics[name]?.values ?? {};
  const errors = values('errors').count;
  const http = values('http_reqs');
  const expected = { update: 0, script: 0, account: learners, sign_in: 0, sync: 0, clip: 0, usage: learners };
  for (let n = 1; n <= learners; n++) {
    const p = profile(n, sample);
    expected.update += p.launches;
    expected.script += 2 * p.launches;
    expected.sign_in += p.signIn ? 2 : 0;
    expected.sync += p.pushes + 1;
    expected.clip += p.clips;
  }
  const latency = {};
  for (const name of ['all', ...Object.keys(expected)]) {
    const v = values(name === 'all' ? 'http_req_duration' : name + '_ms');
    latency[name] = { count: v.count, p50: v['p(50)'], p95: v['p(95)'], p99: v['p(99)'], max: v.max };
  }
  const complete =
    errors === 0 &&
    values('server_errors').count === 0 &&
    uploads === learners &&
    values('iterations').count === learners &&
    http.count === total.requests &&
    latency.all.count === http.count &&
    Object.entries(expected).every(([key, n]) => latency[key].count === n) &&
    Object.values(latency).every((row) => Object.values(row).every(Number.isFinite)) &&
    keys.every((key) => key === 'cpuMs' || [counts.hour[key], counts.sample[key]].every(Number.isSafeInteger)) &&
    keys.every((key) => Number.isSafeInteger(total[key]) && (key === 'r2Writes' ? total[key] === 0 : total[key] > 0));
  const result = {
    ...(sample && { source: 'Admin usage export' }),
    learners,
    complete,
    uploads,
    errors,
    errorPercent: (100 * errors) / http.count,
    serverErrors: values('server_errors').count,
    requestsPerSecond: http.rate,
    latency,
    total
  };
  if (!complete) return result;
  // The process reports one CPU time for both cohorts. Allocate it by request.
  const hour = transform((key) => (key === 'cpuMs' ? (cpu * counts.hour.requests) / total.requests : counts.hour[key]));
  const costs = {};
  for (const [name, day] of Object.entries({
    mix: total,
    hour: transform((k) => HOUR_INTERVAL * hour[k]),
    pr140: transform((k) => learners * oldHour[k])
  })) {
    const monthly = monthlyUsd(day);
    costs[name] = {
      perDay: transform((k) => round(day[k] / learners)),
      monthlyUsd: round(monthly),
      perLearnerUsd: round(monthly / learners)
    };
  }
  return { ...result, costs };
}

function number(n) {
  return Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: 6 }) : 'unavailable';
}

export function markdown(result, previous, raw) {
  const { learners, complete, total, latency, costs } = result;
  const labels = {
    errors: 'Failed requests',
    errorPercent: 'Error rate (%)',
    serverErrors: 'HTTP 5xx',
    uploads: 'Accounts with saved usage',
    requestsPerSecond: 'Requests per second',
    requests: 'Worker requests',
    cpuMs: 'Local CPU (ms)',
    rowsRead: 'D1 rows read',
    rowsWritten: 'D1 rows written',
    r2Reads: 'R2 reads',
    r2Writes: 'R2 writes',
    storeRequests: 'Durable Object calls',
    storeMs: 'Durable Object round trips (ms)',
    storeReads: 'Durable Object rows read',
    storeWrites: 'Durable Object rows written'
  };
  const table = (label, n, old) =>
    '| ' + [labels[label] ?? label, number(n), ...(previous ? [number(old), number(n - old)] : [])].join(' | ') + ' |';
  const rows = [
    '# Local load test for ' + number(learners) + ' learner days',
    '',
    result.at +
      ' · ' +
      (complete ? 'Complete' : 'Incomplete') +
      ' · [Measurements](' +
      raw +
      ') · [Method and prices](../../operations/load-test.md)',
    '',
    previous
      ? 'Compared with ' + previous.at + '. Change is the latest value minus the previous value.'
      : 'First run at this size. This is the baseline.',
    '',
    'Nine in ten accounts follow counts from ' +
      (result.source ?? 'scripted browser tests') +
      '. The rest study for an hour. Sixteen clients replay the day without pauses.',
    ...(previous && previous.source !== result.source
      ? ['', 'The source of the traffic profile changed between runs.']
      : []),
    '',
    previous ? '| Measure | Latest | Previous | Change |' : '| Measure | Latest |',
    previous ? '| --- | ---: | ---: | ---: |' : '| --- | ---: |',
    ...['errors', 'errorPercent', 'serverErrors', 'uploads', 'requestsPerSecond'].map((k) =>
      table(k, result[k], previous?.[k])
    ),
    ...keys.map((k) => table(k, total[k], previous?.total[k])),
    ...['p50', 'p95', 'p99'].map((k) => table('All requests, ' + k + ' ms', latency.all[k], previous?.latency.all[k])),
    table('USD per learner per month', costs?.mix.perLearnerUsd, previous?.costs?.mix.perLearnerUsd),
    '',
    '## Request duration in milliseconds',
    '',
    '| Route | Requests | p50 | p95 | p99 | Worst |',
    '| --- | ---: | ---: | ---: | ---: | ---: |',
    ...Object.entries(latency).map(
      ([name, stats]) => '| ' + name + ' | ' + Object.values(stats).map(number).join(' | ') + ' |'
    )
  ];
  if (complete)
    rows.push(
      '',
      '## Cost estimate at this population',
      '',
      'The last two columns price the same hour at this population.',
      '',
      '| Per learner | Mix | Hour | PR #140 hour |',
      '| --- | ---: | ---: | ---: |',
      ...keys.map(
        (k) =>
          '| ' +
          labels[k] +
          ' per day | ' +
          Object.values(costs)
            .map((c) => number(c.perDay[k]))
            .join(' | ') +
          ' |'
      ),
      '| USD per month | ' +
        Object.values(costs)
          .map((c) => number(c.perLearnerUsd))
          .join(' | ') +
        ' |',
      '| USD per month for everyone | ' +
        Object.values(costs)
          .map((c) => number(c.monthlyUsd))
          .join(' | ') +
        ' |',
      '',
      'The change from [PR #140](https://github.com/jfbaro/fluent/pull/140) for an hour a day is US$' +
        number(costs.hour.perLearnerUsd - costs.pr140.perLearnerUsd) +
        ' per learner per month.'
    );
  rows.push(
    '',
    'Local workerd CPU includes storage operations and instrumentation. The estimate uses Workers Paid rates and excludes retained storage, mail and scheduled work. No live traffic or charges.',
    ''
  );
  return rows.join('\n');
}
