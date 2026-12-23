import { createHash } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { migratedDatabase, d1 } from './support/d1-sqlite.mjs';
import { learnerStores } from './support/learner-store.mjs';
import { DAY_MS as DAY, monthsBefore, utcDay } from '../../packages/shared/src/time.ts';
import { emptyDay } from '../../packages/shared/src/usage.ts';
import { cleanup, cleanUpNow, cleanupStatus } from '../../worker/src/operations/cleanup.ts';
import { usageReport } from '../../worker/src/usage/usage.ts';
import { healthReport } from '../../worker/src/usage/health.ts';
import worker from '../../worker/src/index.ts';
import * as alertChecks from '../../worker/src/operations/alert-checks.ts';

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
  const env = { DB: d1(db) };
  env.LEARNERS = learnerStores(env);
  const query = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  run('UPDATE users SET created_at=?', NOW - 99 * DAY);
  for (let n = 0; n < 100; n++) {
    const at = NOW - n * DAY,
      day = ago(n),
      key = String(n);
    // Reports from before the stores had them (0570)
    for (let p = 0; p < (n === 99 ? 503 : 2); p++) {
      const data = emptyDay(day);
      data.counters['session.count'] = 1 + (n % 8);
      data.context = { platform: p % 2 ? 'ios' : 'android', planTotal: 10, planDone: 8, release: '12·a1b2c3d4' };
      data.faults = [{ kind: 'save', generation: 11, count: 1, name: 'Error', where: 'rate' }];
      run(
        'INSERT INTO usage_days VALUES (?,?,?,1,?,?)',
        p % 2 ? 'ana' : 'ben',
        'install-' + p,
        day,
        at,
        JSON.stringify(data)
      );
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
  // Totals of a day from 14 months ago go, except its sign-ups
  for (const kind of ['day', 'health', 'phone', 'active', 'sharing', 'signup'])
    run('INSERT INTO admin_counts(kind,day,counts) VALUES (?,?,?)', kind, '2025-04-01', '{"n":1}');
  run("INSERT INTO cleanup_runs(day,started_at,lease_until) VALUES ('2024-01-01',0,0)");
  const state = () => query('SELECT * FROM cleanup_runs WHERE day=?', ago(0))[0];
  function hash() {
    const digest = createHash('sha256');
    for (const { name } of query("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name"))
      digest.update(JSON.stringify(query('SELECT * FROM "' + name + '" ORDER BY rowid')));
    return digest.digest('hex');
  }
  const totals = query("SELECT kind,day,counts FROM admin_counts WHERE day>'2025-04-01' ORDER BY kind,day");
  function check() {
    expect(query('PRAGMA foreign_key_check')).toEqual([]);
    // The day's totals never change while its reports go
    expect(query("SELECT kind,day,counts FROM admin_counts WHERE day>'2025-04-01' ORDER BY kind,day")).toEqual(totals);
    expect(query('SELECT count(*) AS n FROM progress_batches')[0].n).toBe(100);
  }
  const close = () => {
    env.LEARNERS.close();
    db.close();
  };
  return { db, env, query, run, hash, state, check, close };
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
it('works in small transactions, keeps the 90-day reports and who came back, and removes only old rows', async () => {
  const f = fixture();
  const report = async () => (await usageReport(f.env, url)).json();
  const before = await report();
  const health = async () => (await healthReport(f.env, url)).json();
  const healthBefore = await health();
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
  const { cleanup: status, ...figures } = await health();
  expect(figures).toEqual({ ...healthBefore, cleanup: undefined });
  expect(status.overdue).toBe(false);
  expect(healthBefore.cleanup.overdue).toBe(true);
  expect((await cleanupStatus(f.env, NOW + 2 * DAY + 1)).overdue).toBe(true);
  expect(monthsBefore(NOW, 3)).toBe(Date.parse('2026-02-28T06:00:00Z'));
  const tables = {
    usage_days: 64,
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
  expect(f.query("SELECT kind FROM admin_counts WHERE day='2025-04-01'")).toEqual([{ kind: 'signup' }]);
  await cleanup(f.env, NOW);
  expect(f.hash()).toBe(hash);
  f.run("DELETE FROM users WHERE id='ana'");
  expect(f.query('SELECT * FROM issue_attempts')).toEqual([]);
  expect(f.query('SELECT * FROM issue_reports')).toEqual([]);
  expect(f.query('SELECT * FROM issue_report_pictures')).toEqual([]);
  expect(f.query('SELECT * FROM fault_reports')).toEqual([]);
  expect(f.query('PRAGMA foreign_key_check')).toEqual([]);
  f.close();
});
it('Clean up now runs before 06:00 UTC, a few slices at a time, and again after the day’s run finished (0481)', async () => {
  const f = fixture();
  f.db.exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<3000)
    INSERT INTO security_days SELECT '2025-05-01','event '||i,1 FROM n`);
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
  f.close();
});
it('a crash at each statement boundary, overlapping runs and a repeated run converge to the same database', async () => {
  const baseline = fixture();
  const hash = await finish(baseline);
  baseline.close();
  for (const overlap of [true, false]) {
    const f = fixture();
    if (!overlap) {
      const original = f.env.DB.batch;
      let at = 0;
      let statements = 1;
      f.env.DB.batch = async (list) => {
        statements = list.length;
        return original(
          list.map((s, i) => ({
            now: () => {
              const out = s.now();
              if (i === at) throw Error('interrupted');
              return out;
            }
          }))
        );
      };
      for (; at < statements; at++) {
        await cleanup(f.env, NOW);
        expect(f.state().last_error).toBe('Slice failed');
        expect(f.state().slices).toBe(0);
        f.check();
      }
      expect(statements).toBeGreaterThan(25);
      f.env.DB.batch = original;
    }
    expect(await finish(f, overlap)).toBe(hash);
    f.close();
  }
}, 20_000);
it('an expired lease can resume', async () => {
  const f = fixture();
  f.run('INSERT INTO cleanup_runs(day,started_at,lease_until) VALUES (?,?,?)', ago(0), NOW - 100000, NOW + 1);
  await cleanup(f.env, NOW);
  expect(f.state().slices).toBe(0);
  await cleanup(f.env, NOW + 2);
  expect(f.state().slices).toBe(1);
  f.close();
});
it('takes ten times as many of the small rows every sign-in leaves behind (0573)', async () => {
  const f = fixture();
  f.db.exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<5100)
    INSERT INTO rate_limits SELECT 'old:'||i,0,1 FROM n`);
  await cleanup(f.env, NOW);
  expect(JSON.parse(f.state().deleted).rate_limits).toBe(5000);
  expect(f.state().finished_at).toBeNull();
  await finish(f);
  expect(f.query('SELECT count(*) AS n FROM rate_limits')[0].n).toBe(4);
  f.close();
});
it('a cleanup that fails does not keep the ten-minute run from the alert checks after it', async () => {
  const db = migratedDatabase();
  const env = { DB: d1(db) };
  const checked = vi.spyOn(alertChecks, 'checkAlerts').mockResolvedValue();
  db.exec('DROP TABLE cleanup_runs');
  let work;
  await worker.scheduled({ cron: '*/10 * * * *', scheduledTime: NOW }, env, { waitUntil: (p) => (work = p) });
  await work;
  expect(console.error).toHaveBeenCalledWith('Cleanup unavailable');
  expect(checked).toHaveBeenCalledOnce();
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
  f.close();
});
