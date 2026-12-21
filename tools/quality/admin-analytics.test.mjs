import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { connectAnalytics } from './support/analytics.mjs';
import { d1, migratedDatabase } from './support/d1-sqlite.mjs';
import { learnerStores } from './support/learner-store.mjs';
import { DAY_MS, utcDay } from '../../packages/shared/src/time.ts';
import { addTiming, emptyDay } from '../../packages/shared/src/usage.ts';
import { handleAdmin } from '../../worker/src/admin/admin.ts';
import { openSession } from '../../worker/src/sign-in/auth.ts';
import { adminCounts, prepareAnalytics } from '../../worker/src/usage/admin-analytics.ts';
import { originalReport } from './support/usage-reference.ts';
import { closeDay } from '../../worker/src/usage/usage-totals.ts';

const NOW = Date.parse('2026-12-18T23:59:55Z');
const ago = (n) => utcDay(NOW - DAY_MS * n);
let db, env, analytics, cookie, queries;
const MIGRATIONS = new URL('../../worker/migrations/', import.meta.url);
/** 0014 over existing data, and every migration after it */
const migrate = () => {
  for (const name of readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql') && Number(f.slice(0, 4)) >= 14)
    .sort())
    db.exec(readFileSync(new URL(name, MIGRATIONS), 'utf8'));
};
const exec = (sql, ...params) => db.prepare(sql).run(...params);
beforeEach(async () => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  db = migratedDatabase(['ana', 'ben', 'owner', 'new', 'paused', 'waiting', 'quiet'], 13);
  db.exec(`UPDATE users SET role='admin' WHERE id='owner';
    UPDATE users SET status='blocked' WHERE id='paused';
    UPDATE users SET status='invited' WHERE id='waiting';`);
  exec('UPDATE users SET created_at=?', NOW - 95 * DAY_MS);
  exec("UPDATE users SET created_at=? WHERE id='new'", NOW - 6 * DAY_MS);
  env = { DB: d1(db), SESSION_PEPPER: 'test'.repeat(10), OTP_DELIVERY: 'dev-log' };
  env.LEARNERS = learnerStores(env);
  cookie = (await openSession(env, 'owner', NOW, 'google')).split(';')[0];
  analytics = connectAnalytics(env);
  queries = [];
  const prepare = env.DB.prepare;
  env.DB.prepare = (sql) => {
    queries.push(sql);
    return prepare(sql);
  };
});
afterEach(() => {
  analytics.close();
  env.LEARNERS.close();
  db.close();
  vi.restoreAllMocks();
});
function put(user, install, n, sessions, revision = 1) {
  const day = ago(n);
  const data = emptyDay(day);
  data.counters = {
    'session.count': sessions,
    'rate.recalled': 2,
    'rate.knew': n + revision,
    'session.activeMs': sessions * 1300
  };
  data.context = {
    platform: install === 'second' ? 'android' : 'ios',
    release: '3·abcdef01',
    gestures: 'missed,knew',
    explanations: 'fr',
    standalone: n % 2 === 0,
    planTotal: 8,
    planDone: n % 10
  };
  data.faults = [{ where: 'private.js:2:3', kind: 'script', name: 'Error', generation: 3, count: 1 }];
  addTiming(data, 'launchMs', 100 * n);
  addTiming(data, 'tapMs', 130);
  exec(
    `INSERT INTO usage_days VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,install_id,day) DO UPDATE
    SET data=excluded.data,revision=excluded.revision,received_at=excluded.received_at
    WHERE excluded.revision>revision`,
    user,
    install,
    day,
    revision,
    NOW - n * DAY_MS,
    JSON.stringify(data)
  );
}
async function admin(section, source) {
  const url = new URL('https://fixture.invalid/api/v1/admin/' + section);
  const res = await handleAdmin(new Request(url, { headers: { cookie } }), env, url.pathname);
  expect(res.status).toBe(200);
  if (source) expect(res.headers.get('X-Fluent-Analytics')).toBe(source);
  return res.json();
}
async function compare(hot = true) {
  const old = db.prepare('SELECT status,COUNT(*) AS n FROM users GROUP BY status').all();
  const pending = db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE status='with_editor'").get().n;
  const source = hot ? 'analytics-engine' : 'd1';
  const overview = await admin('overview', source);
  expect(overview.users).toEqual(Object.fromEntries(old.map((r) => [r.status, r.n])));
  expect(overview.submissionsWithEditor).toBe(pending);
  for (const period of [7, 30, 90]) {
    const section = 'usage?days=' + period;
    const before = await (await originalReport(env, new URL('https://fixture.invalid/' + section))).json();
    queries.length = 0;
    const after = await admin(section, source);
    // Tied bars have no rank. Compare every value and its count.
    for (const key of ['gestures', 'standalone', 'releases', 'explanations']) {
      for (const report of [before, after]) report[key].sort((a, b) => a.value.localeCompare(b.value));
    }
    // The same learners; the list now comes by most recent report, not busiest first (0401)
    for (const report of [before, after]) report.learners.sort((a, b) => a.email.localeCompare(b.email));
    expect(after).toEqual({ ...before, invitationDays: [] });
    if (hot)
      expect(queries.filter((q) => q.includes('FROM admin_counts'))).toEqual([expect.stringContaining('dirty=1')]);
  }
}
it('matches the old Overview, Usage and Coming back for every window, revision, role, closed day and UTC rollover', async () => {
  // Upgrade over an existing archive, including a day with only part of its raw data left.
  put('ana', 'first', 89, 3);
  put('ana', 'retired', 89, 1);
  await env.DB.batch(closeDay(env.DB, ago(89)));
  exec("DELETE FROM usage_days WHERE install_id='retired'");
  for (const n of [63, 32, 30, 29, 7, 6, 4, 3, 0]) put('ana', 'first', n, 3);
  migrate();
  put('ana', 'second', 0, 2);
  put('new', 'third', 0, 1);
  put('paused', 'fourth', 32, 1);
  put('ben', 'fifth', 12, 0);
  put('owner', 'sixth', 10, 2);
  exec(
    "INSERT INTO submissions(id,user_id,client_id,term,meaning,explanation_language,status,created_at) VALUES('a','ana','s','private','hidden','en','with_editor',0)"
  );
  await prepareAnalytics(env, NOW);
  await compare();
  expect(analytics.requests).toHaveLength(4);
  for (const { url, init } of analytics.requests) {
    expect(url).toBe(
      'https://api.cloudflare.com/client/v4/accounts/' + env.ANALYTICS_ACCOUNT_ID + '/analytics_engine/sql'
    );
    expect(init).toMatchObject({ method: 'POST', redirect: 'manual', headers: { Authorization: 'Bearer fixture' } });
    expect(init.body).toContain('FROM fluent_staging_admin');
  }
  for (const { blob1 } of analytics.db.prepare('SELECT blob1 FROM fluent_staging_admin').all()) {
    expect(gunzipSync(Buffer.from(blob1, 'base64')).toString()).not.toMatch(
      /@|first|second|private|hidden|faults|user_id|install_id/
    );
  }
  vi.mocked(Date.now).mockReturnValue(NOW + 10000);
  await compare();
  vi.mocked(Date.now).mockReturnValue(NOW);
  put('ana', 'first', 0, 0, 4);
  put('ana', 'first', 0, 99, 4);
  put('ana', 'first', 0, 99, 2);
  put('ben', 'fifth', 12, 2, 2);
  db.exec(
    "UPDATE users SET status='active' WHERE id='waiting'; UPDATE users SET role='admin' WHERE id='new'; UPDATE submissions SET status='accepted'"
  );
  for (const n of [89, 63, 32]) await env.DB.batch(closeDay(env.DB, ago(n)));
  await compare();
  db.exec("DELETE FROM usage_days WHERE day IN(SELECT day FROM usage_totals); DELETE FROM users WHERE id='ana'");
  await compare();
  vi.mocked(Date.now).mockReturnValue(NOW + 10000);
  await compare();
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
});

it('uses exact replacements for late, sampled, incomplete, damaged or unavailable snapshots', async () => {
  migrate();
  put('ana', 'first', 2, 3);
  await compare(false);
  await prepareAnalytics(env, NOW);
  await compare();
  analytics.db.exec('UPDATE fluent_staging_admin SET _sample_interval=100');
  await compare(false);
  analytics.db.exec("UPDATE fluent_staging_admin SET _sample_interval=1,blob1='wrong'");
  await compare(false);
  analytics.db.exec('DELETE FROM fluent_staging_admin');
  await compare(false);
  const read = vi.spyOn(globalThis, 'fetch').mockRejectedValue(Error('offline'));
  await compare(false);
  read.mockRestore();
  const write = env.ADMIN_ANALYTICS.writeDataPoint;
  env.ADMIN_ANALYTICS.writeDataPoint = () => {
    throw Error('unavailable');
  };
  await expect(prepareAnalytics(env, NOW)).rejects.toThrow('unavailable');
  env.ADMIN_ANALYTICS.writeDataPoint = write;
  await compare(false);
  delete env.ANALYTICS_TOKEN;
  const calls = analytics.requests.length;
  await prepareAnalytics(env, NOW);
  await compare(false);
  expect(analytics.requests).toHaveLength(calls);
});

it('opens large totals without scanning phone reports or sending names to Analytics Engine', async () => {
  migrate();
  for (let i = 0; i < 111; i++) {
    exec(
      "INSERT INTO users(id,email,role,status,created_at,updated_at) VALUES(?,?,'learner','active',?,0)",
      'u' + i,
      i + '@example.com',
      NOW
    );
    put('u' + i, 'phone' + i, 0, 1, i + 1);
  }
  await prepareAnalytics(env, NOW);
  queries.length = 0;
  const report = await admin('usage');
  expect(report).toMatchObject({ activeLearners: 111, sharing: 111, learners: [], installs: 111 });
  expect(queries.some((q) => q.includes('usage_days') || q.includes('usage_returns'))).toBe(false);
  queries.length = 0;
  const first = await admin('usage/learners');
  // One page reads only its own learners' reports, through the indexes of 0017
  expect(queries.join('\n')).toContain('usage_members_by_upload');
  const last = await admin('usage/learners?before=' + first.next);
  expect(first.learners.length).toBe(100);
  expect(last.learners.length).toBe(11);
  expect(last.next).toBeNull();
  // Everyone reported today, so the order falls back to the account id, from the highest ('u99')
  expect(first.learners[0].email).toBe('99@example.com');
  const byEmail = (a, b) => a.email.localeCompare(b.email);
  expect(first.learners.concat(last.learners).sort(byEmail)).toEqual(
    (await (await originalReport(env, new URL('https://fixture.invalid/'))).json()).learners.sort(byEmail)
  );
});

it('checks all parts, ignores old trailing parts and retains changes made during publication', async () => {
  migrate();
  // Vary the daily counters enough for the gzip stream to span several writes.
  for (let day = 0; day < 60; day++) {
    const counters = Object.fromEntries(
      Array.from({ length: 120 }, (_, i) => ['ios:screen.' + i, ((day * 120 + i + 1) * 2654435761) >>> 0])
    );
    exec("INSERT INTO admin_counts(kind,day,counts) VALUES('day',?,?)", ago(day), JSON.stringify(counters));
  }
  const write = env.ADMIN_ANALYTICS.writeDataPoint;
  env.ADMIN_ANALYTICS.writeDataPoint = (point) => {
    if (point.indexes[0] === 'usage' && point.doubles[1] === 0)
      exec("UPDATE admin_counts SET counts='{}',dirty=1 WHERE kind='day' AND day=?", ago(1));
    write(point);
  };
  await prepareAnalytics(env, NOW);
  const read = () => adminCounts(env, 'usage', ago(89));
  const report = await read();
  expect(report.source).toBe('analytics-engine');
  expect(report.rows.find((r) => r.day === ago(1)).counts).toBe('{}');
  expect(
    analytics.db.prepare("DELETE FROM fluent_staging_admin WHERE index1='usage' AND double2=1").run().changes
  ).toBe(1);
  expect((await read()).source).toBe('d1');
  exec("UPDATE admin_counts SET counts='{}',dirty=1 WHERE kind='day'");
  env.ADMIN_ANALYTICS.writeDataPoint = write;
  await prepareAnalytics(env, NOW + 1);
  expect((await read()).source).toBe('analytics-engine');
});

it('counts the phone once and removes the last study day after a correction to zero sessions', async () => {
  migrate();
  put('ana', 'phone', 3, 1);
  await prepareAnalytics(env, NOW);
  put('ana', 'phone', 3, 0, 2);
  await compare();
});
