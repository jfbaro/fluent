import { createHash } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { migratedDatabase, d1 } from './support/d1-sqlite.mjs';
import { learnerStores } from './support/learner-store.mjs';
import { DAY_MS as DAY, monthsBefore, utcDay } from '../../packages/shared/src/time.ts';
import { emptyDay, addTiming } from '../../packages/shared/src/usage.ts';
import { cleanup, cleanUpNow, cleanupStatus } from '../../worker/src/operations/cleanup.ts';
import { usageReport, receiveUsage, usageExport } from '../../worker/src/usage/usage.ts';
import { healthReport } from '../../worker/src/usage/health.ts';
import { openSession } from '../../worker/src/sign-in/sessions.ts';
import worker from '../../worker/src/index.ts';
import * as reminders from '../../worker/src/reminders/reminders.ts';

const NOW = Date.parse('2026-05-31T06:00:00Z');
const ago = (n) => utcDay(NOW - n * DAY);
const url = new URL('https://fixture.invalid/?days=90');
beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
});
afterEach(() => vi.restoreAllMocks());
function fixture() {
  const db = migratedDatabase(['ana', 'ben']);
  const env = { DB: d1(db), SESSION_PEPPER: 'test'.repeat(10), OTP_DELIVERY: 'dev-log' };
  const query = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  run('UPDATE users SET created_at=?', NOW - 99 * DAY);
  const sums = new Map();
  let seed = 95;
  for (let n = 0; n < 100; n++) {
    const at = NOW - n * DAY,
      day = ago(n),
      key = String(n);
    for (let p = 0; p < (n === 99 ? 503 : 2); p++) {
      const data = emptyDay(day);
      seed = (seed * 16807) % 2147483647;
      const count = (seed % 8) + 1;
      data.counters['session.count'] = count;
      data.context = { platform: p % 2 ? 'ios' : 'android', planTotal: 10, planDone: 8, release: '12·a1b2c3d4' };
      data.faults = [{ kind: 'save', generation: 11, count: 1, name: 'Error', where: 'rate' }];
      addTiming(data, 'launchMs', 120);
      run(
        'INSERT INTO usage_days VALUES (?,?,?,1,?,?)',
        p % 2 ? 'ana' : 'ben',
        'install-' + p,
        day,
        at,
        JSON.stringify(data)
      );
      sums.set(day, (sums.get(day) ?? 0) + count);
    }
    run("INSERT INTO issue_attempts VALUES (?,?,'ana','{}')", key, at);
    run("INSERT INTO issue_reports(id,user_id,received_at,message) VALUES (?,'ana',?,'Message')", key, at);
    run(
      `INSERT INTO fault_reports(user_id,day,received_at,happened_at,kind,name,place,generation,report)
       VALUES ('ana',?,?,?,'script','TypeError','index-a1.js:1:2',11,'{}')`,
      day,
      at,
      at
    );
    run("INSERT INTO sessions(token_mac,user_id,created_at,expires_at,last_seen_at) VALUES (?,'ana',0,?,0)", key, at);
    run('INSERT INTO rate_limits VALUES (?,?,1)', key, at);
    run("INSERT INTO security_days VALUES (?,'event',1)", day);
    run("INSERT INTO otp_challenges(id,email_mac,code_mac,created_at,expires_at) VALUES (?,'e','c',0,?)", key, at);
    run(
      "INSERT INTO google_sign_ins(id,handoff_mac,code_verifier,nonce,return_to,expires_at,created_at) VALUES (?,?,'c','n','learner',?,0)",
      key,
      key,
      at
    );
    run(
      "INSERT INTO invitations(id,code_mac,inviter_id,language,created_at,expires_at) VALUES (?,?,'ana','en',0,?)",
      key,
      key,
      at
    );
    run("INSERT INTO progress_batches VALUES ('ben',?,?,1,?,1,'[]')", n + 1, key, at);
  }
  // Issue reports are kept 13 months (0491): one from 380 days ago stays, one from 420 days ago goes
  const insert = "INSERT INTO issue_reports(id,user_id,received_at,message,has_picture) VALUES (?,'ana',?,'Message',?)";
  run(insert, 'kept', NOW - 380 * DAY, 1);
  run(insert, 'gone', NOW - 420 * DAY, 0);
  // A screenshot goes after 60 days (0523) while its message stays; a fresh one stays
  run(insert, 'fresh', NOW - 10 * DAY, 1);
  const picture = 'INSERT INTO issue_report_pictures(report_id,received_at,jpeg) VALUES (?,?,?)';
  run(picture, 'kept', NOW - 380 * DAY, '/9j/AAAA');
  run(picture, 'fresh', NOW - 10 * DAY, '/9j/AAAA');
  run("INSERT INTO usage_totals VALUES ('2024-01-01',0,'{}','{}','[]')");
  run("INSERT INTO cleanup_runs(day,started_at,lease_until) VALUES ('2024-01-01',0,0)");
  const state = () => query('SELECT * FROM cleanup_runs WHERE day=?', ago(0))[0];
  function hash() {
    const digest = createHash('sha256');
    for (const { name } of query("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name"))
      digest.update(JSON.stringify(query('SELECT * FROM "' + name + '" ORDER BY rowid')));
    return digest.digest('hex');
  }
  function check() {
    expect(query('PRAGMA foreign_key_check')).toEqual([]);
    const actual = query("SELECT day,platforms FROM usage_totals WHERE day>='2025-01-01'");
    const source = query('SELECT DISTINCT day FROM usage_days');
    expect(new Set([...actual, ...source].map((r) => r.day)).size).toBe(100);
    for (const row of actual) {
      const parts = Object.values(JSON.parse(row.platforms));
      if (parts.reduce((n, p) => n + p.counters['session.count'], 0) !== sums.get(row.day))
        throw Error('Partial total');
      if (row.platforms.includes('install-')) throw Error('Identifying total');
    }
    expect(query('SELECT count(*) AS n FROM progress_batches')[0].n).toBe(100);
  }
  return { db, env, query, run, hash, state, check };
}
async function finish(f, overlap = false) {
  for (let i = 0; i < 40 && !f.state()?.finished_at; i++) {
    const before = f.env.DB.counts.queries;
    if (overlap) await Promise.all([cleanup(f.env, NOW), cleanup(f.env, NOW)]);
    else await cleanup(f.env, NOW);
    expect(f.env.DB.counts.queries - before).toBeLessThanOrEqual(40);
    f.check();
  }
  expect(f.state()?.finished_at).toBe(NOW);
  return f.hash();
}
it('closes 100 days in small transactions, preserves 90-day reports and return dates, and expires only old rows', async () => {
  const f = fixture();
  const report = async () => (await usageReport(f.env, url)).json();
  const before = await report();
  expect(await cleanup(f.env, NOW - 1)).toBeUndefined();
  expect(f.state()).toBeUndefined();
  await cleanup(f.env, NOW);
  expect(f.state().last_error).toBeNull();
  expect(JSON.parse(f.state().deleted).usage_days).toBe(500);
  expect(f.query('SELECT count(*) AS n FROM usage_days WHERE day=?', ago(99))[0].n).toBe(3);
  const hash = await finish(f);
  const after = await report();
  for (const key of ['daily', 'totals', 'platforms', 'plans', 'cohorts', 'stopped'])
    expect(after[key], key).toEqual(before[key]);
  expect((await (await usageExport(f.env, url)).json()).rows.length).toBe(60);
  const health = await (await healthReport(f.env, url)).json();
  expect(health.releases.find((r) => r.key === '11').problems.saves).toBe(180);
  expect(health.cleanup.overdue).toBe(false);
  expect((await cleanupStatus(f.env, NOW + 2 * DAY + 1)).overdue).toBe(true);
  expect(monthsBefore(NOW, 3)).toBe(Date.parse('2026-02-28T06:00:00Z'));
  expect(f.query('SELECT day1,day7,day30,days FROM usage_returns')[0]).toEqual({
    day1: ago(98),
    day7: ago(92),
    day30: ago(69),
    days: 68
  });
  const tables = {
    usage_days: 64,
    usage_totals: 68,
    rate_limits: 4,
    sessions: 31,
    security_days: 91,
    invitations: 91,
    otp_challenges: 2,
    google_sign_ins: 2,
    issue_attempts: 93,
    issue_reports: 102,
    issue_report_pictures: 1,
    fault_reports: 8,
    cleanup_runs: 1
  };
  for (const [table, n] of Object.entries(tables))
    expect(f.query('SELECT count(*) AS n FROM ' + table)[0].n, table).toBe(n);
  expect(f.query('SELECT min(day) AS day FROM usage_days')[0].day).toBe(ago(31));
  await cleanup(f.env, NOW);
  expect(f.hash()).toBe(hash);
  f.run("DELETE FROM users WHERE id='ana'");
  expect(f.query("SELECT * FROM usage_returns WHERE user_id='ana'")).toEqual([]);
  expect(f.query('SELECT * FROM issue_attempts')).toEqual([]);
  expect(f.query('SELECT * FROM issue_reports')).toEqual([]);
  expect(f.query('SELECT * FROM issue_report_pictures')).toEqual([]);
  expect(f.query('SELECT * FROM fault_reports')).toEqual([]);
  expect(f.query('PRAGMA foreign_key_check')).toEqual([]);
  f.db.close();
});
it('Clean up now runs before 06:00 UTC, a few slices at a time, and again after the day’s run finished (0481)', async () => {
  const f = fixture();
  const early = NOW - 3 * 3_600_000;
  vi.spyOn(Date, 'now').mockReturnValue(early);
  expect(await cleanup(f.env, early)).toBeUndefined();
  expect(await cleanUpNow(f.env)).toEqual({ slices: 5, finished: false, busy: false });
  expect(f.state().slices).toBe(5);
  let run;
  for (let i = 0; i < 10 && !run?.finished; i++) run = await cleanUpNow(f.env);
  expect(run.finished).toBe(true);
  f.check();
  expect(f.query('SELECT count(*) AS n FROM fault_reports')[0].n).toBe(8);
  // A finished day opens again for the button, and finds nothing more to delete
  const rows = () => f.query('SELECT (SELECT count(*) FROM usage_days)+(SELECT count(*) FROM fault_reports) AS n')[0].n;
  const before = rows();
  expect(await cleanUpNow(f.env)).toEqual({ slices: 1, finished: true, busy: false });
  expect(rows()).toBe(before);
  // While the daily run holds the lease, the button waits for it
  f.run('UPDATE cleanup_runs SET lease_until=? WHERE day=?', early + 60_000, ago(0));
  expect(await cleanUpNow(f.env)).toEqual({ slices: 0, finished: false, busy: true });
  f.db.close();
});
it('a crash at each statement boundary, overlapping runs and a repeated run converge to the same database', async () => {
  const baseline = fixture();
  const hash = await finish(baseline);
  baseline.db.close();
  for (const overlap of [true, false]) {
    const f = fixture();
    if (!overlap) {
      const original = f.env.DB.batch;
      let at = 0;
      f.env.DB.batch = async (list) =>
        original(
          list.map((s, i) => ({
            now: () => {
              const out = s.now();
              if (i === at) throw Error('interrupted');
              return out;
            }
          }))
        );
      for (; at < 30; at++) {
        await cleanup(f.env, NOW);
        expect(f.state().last_error).toBe('Slice failed');
        expect(f.state().slices).toBe(0);
        f.check();
      }
      f.env.DB.batch = original;
    }
    expect(await finish(f, overlap)).toBe(hash);
    f.db.close();
  }
  // Thirty interrupted runs over a database whose every report also feeds Health's day groups (0400)
}, 20_000);
it('an expired lease can resume and a legacy upload cannot recreate a closed day', async () => {
  const f = fixture();
  f.run('INSERT INTO cleanup_runs(day,started_at,lease_until) VALUES (?,?,?)', ago(0), NOW - 100000, NOW + 1);
  await cleanup(f.env, NOW);
  expect(f.state().slices).toBe(0);
  await cleanup(f.env, NOW + 2);
  expect(f.state().slices).toBe(1);
  f.env.LEARNERS = learnerStores(f.env);
  const cookie = (await openSession(f.env, 'ana', NOW, 'code')).split(';')[0];
  const installId = crypto.randomUUID();
  const days = [99, 31, 30].map((n) => ({ day: ago(n), revision: 1, data: emptyDay(ago(n)) }));
  const req = new Request(url, {
    method: 'POST',
    headers: { cookie },
    body: JSON.stringify({ accountId: 'ana', installId, days })
  });
  expect((await (await receiveUsage(req, f.env)).json()).accepted).toHaveLength(3);
  expect(f.query('SELECT day FROM usage_days WHERE install_id=?', installId)).toEqual([{ day: ago(30) }]);
  f.env.LEARNERS.close();
  f.db.close();
});
it('the scheduled Worker sends reminders before attempting cleanup, even when cleanup fails', async () => {
  const db = migratedDatabase();
  const env = { DB: d1(db) };
  const sent = vi.spyOn(reminders, 'sendDueReminders').mockResolvedValue({});
  db.exec('DROP TABLE cleanup_runs');
  let work;
  await worker.scheduled({ scheduledTime: NOW }, env, {
    waitUntil: (p) => {
      work = p;
    }
  });
  await work;
  expect(sent).toHaveBeenCalledOnce();
  expect(console.error).toHaveBeenCalledWith('Cleanup unavailable');
  expect(sent.mock.invocationCallOrder[0]).toBeLessThan(console.error.mock.invocationCallOrder[0]);
  db.close();
});

it('a delayed slice that lost its lease cannot delete or miscount work', async () => {
  const f = fixture();
  const original = f.env.DB.batch;
  f.env.DB.batch = async (list) => {
    f.run('UPDATE cleanup_runs SET lease_until=? WHERE day=?', NOW + 120000, ago(0));
    return original(list);
  };
  await cleanup(f.env, NOW);
  expect(f.state().slices).toBe(0);
  expect(f.state().lease_until).toBe(NOW + 120000);
  expect(f.query('SELECT count(*) AS n FROM usage_days')[0].n).toBe(701);
  expect(f.query('SELECT count(*) AS n FROM issue_attempts')[0].n).toBe(100);
  f.db.close();
});
