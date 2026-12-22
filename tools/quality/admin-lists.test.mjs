// People, Submissions, the audit log and the Usage learners list in pages (decision 0401), on the real schema:
// every page walks an index in the list's own order, the pages join into the whole list, and a search is literal.
import { beforeEach, expect, it } from 'vitest';
import { d1, migratedDatabase } from './support/d1-sqlite.mjs';
import { DAY_MS, utcDay } from '../../packages/shared/src/time.ts';
import { listAudit, listPeople, listSubmissions } from '../../worker/src/admin/admin-lists.ts';
import { learnerPage } from '../../worker/src/usage/usage-counts.ts';
import { healthReport } from '../../worker/src/usage/health.ts';
import { reportsPage } from '../../worker/src/usage/issue-reports.ts';
import { monthsBefore } from '../../packages/shared/src/time.ts';

const NOW = Date.parse('2026-12-20T12:00:00Z');
let db, env, plans;

beforeEach(() => {
  db = migratedDatabase();
  env = { DB: d1(db) };
  plans = [];
  const prepare = env.DB.prepare;
  // Keep each query's plan, with the values it was asked with
  env.DB.prepare = (sql) => {
    const statement = prepare(sql);
    return {
      ...statement,
      bind: (...values) => {
        const plan = db.prepare('EXPLAIN QUERY PLAN ' + sql).all(...values);
        plans.push({ sql, plan: plan.map((row) => row.detail).join('\n') });
        return statement.bind(...values);
      }
    };
  };
});

const user = (id, email, createdAt, status = 'active') =>
  db
    .prepare(`INSERT INTO users(id,email,role,status,created_at,updated_at) VALUES(?,?,'learner',?,?,0)`)
    .run(id, email, status, createdAt);

/** Every page of a list, following `next` */
async function all(list, key, params = {}) {
  const rows = [];
  let before = null;
  const totals = new Set();
  for (let pages = 0; pages < 100; pages++) {
    const query = new URLSearchParams(params);
    if (before) query.set('before', before);
    const page = await list(env, query, NOW);
    rows.push(...page[key]);
    totals.add(page.total);
    if (!page.next) return { rows, totals: [...totals] };
    before = page.next;
  }
  throw Error('the list never ended');
}

/** Each list query reads one index in order: no temporary sort, no full table scan */
function expectIndexedPlans(index) {
  expect(plans.length).toBeGreaterThan(0);
  for (const { sql, plan } of plans.filter((p) => !p.sql.includes('admin_counts'))) {
    expect(plan, sql).not.toContain('TEMP B-TREE');
    expect(plan, sql).toContain(index);
  }
}

it('People pages join into every account, newest first, with ties broken by id and the total from the kept counts', async () => {
  for (let i = 0; i < 130; i++)
    user('u' + String(i).padStart(3, '0'), `p${i}@example.com`, NOW - Math.floor(i / 3) * 60_000);
  const { rows, totals } = await all(listPeople, 'users');
  const expected = db.prepare('SELECT id FROM users ORDER BY created_at DESC,id DESC').all();
  expect(rows.map((u) => u.id)).toEqual(expected.map((u) => u.id));
  expect(totals).toEqual([130]);
  expectIndexedPlans('users_by_created_at_id');
});

it('People finds part of an address in any case, reads % and _ as themselves, and filters this week and blocked', async () => {
  user('a', 'Ana_Silva@example.com', NOW - 1000);
  user('b', 'anaxsilva@example.com', NOW - 2000);
  user('c', 'bruno%@example.com', NOW - 9 * DAY_MS, 'blocked');
  user('d', 'carla@example.com', NOW - 10 * DAY_MS);
  const find = async (params) => (await all(listPeople, 'users', params)).rows.map((u) => u.id);
  expect(await find({ q: 'ANA_' })).toEqual(['a']);
  expect(await find({ q: 'o%@' })).toEqual(['c']);
  expect(await find({ q: '  silva ' })).toEqual(['a', 'b']);
  expect(await find({ filter: 'new' })).toEqual(['a', 'b']);
  expect(await find({ filter: 'blocked' })).toEqual(['c']);
  expect(await find({ filter: 'blocked', q: 'ana' })).toEqual([]);
  // A search or This week has no kept total; Everyone and Blocked do
  expect((await listPeople(env, new URLSearchParams('q=ana'), NOW)).total).toBeNull();
  expect((await listPeople(env, new URLSearchParams('filter=new'), NOW)).total).toBeNull();
  expect((await listPeople(env, new URLSearchParams('filter=blocked'), NOW)).total).toBe(1);
  // An unknown filter is Everyone
  expect((await listPeople(env, new URLSearchParams('filter=admins'), NOW)).users).toHaveLength(4);
});

it('Blocked reads only the index of blocked accounts', async () => {
  for (let i = 0; i < 60; i++) user('u' + i, `b${i}@example.com`, NOW - i, i % 2 ? 'blocked' : 'active');
  const { rows } = await all(listPeople, 'users', { filter: 'blocked' });
  expect(rows).toHaveLength(30);
  expectIndexedPlans('users_blocked_by_created_at_id');
});

it('a cursor that is not one starts the list again', async () => {
  user('a', 'a@example.com', NOW);
  for (const before of ['', 'x', '1.', '.a', '1.a b', '99999999999999999999.a', "1.a'--"]) {
    const page = await listPeople(env, new URLSearchParams({ before }), NOW);
    expect(
      page.users.map((u) => u.id),
      before
    ).toEqual(['a']);
  }
});

it('Health keeps the latest messages and taps without sorting the whole period (R466)', async () => {
  const now = Date.now();
  user('a', 'a@example.com', now);
  const day = Date.parse(utcDay(now));
  const add = db.prepare('INSERT INTO issue_attempts(id, attempted_at, user_id, details) VALUES(?,?,?,?)');
  const report = db.prepare('INSERT INTO issue_reports(id, user_id, received_at, message) VALUES(?,?,?,?)');
  for (let i = 0; i < 140; i++) {
    report.run('report-' + i, 'a', day - 500 + i, 'Message ' + i);
    add.run('tap' + i, day - 150 + i, 'a', '{}');
  }
  for (let i = 0; i < 7; i++) add.run('anon' + i, day, null, null);
  const response = await healthReport(env, new URL('https://fixture.invalid/api/v1/admin/health'));
  const { attempts, reports } = await response.json();
  expect(reports.reports).toHaveLength(50);
  expect(reports.reports[0].message).toBe('Message 139');
  expect(reports.reports.at(-1).message).toBe('Message 90');
  expect(reports.next).toBeTruthy();
  expect(attempts).toHaveLength(100);
  expect(attempts[0]).toEqual({ at: day, email: null, details: null, total: 7 });
  expect(attempts[1].at).toBe(day - 11);
  expect(attempts.at(-1).at).toBe(day - 109);
  for (const [table, index] of [
    ['issue_attempts', 'issue_attempts_by_attempted_at'],
    ['issue_reports', 'issue_reports_by_received_at']
  ]) {
    const lookups = plans.filter(({ sql }) => sql.includes(table));
    expect(lookups.length, table).toBeGreaterThan(0);
    for (const { sql, plan } of lookups) {
      expect(plan, sql).not.toContain('TEMP B-TREE');
      expect(plan, sql).toContain(index);
    }
  }
});

const submission = (id, status, createdAt) =>
  db
    .prepare(
      `INSERT INTO submissions(id,user_id,client_id,term,meaning,explanation_language,status,created_at)
       VALUES(?,'u',?,?,'m','en',?,?)`
    )
    .run(id, 'c' + id, 'term ' + id, status, createdAt);

it('Waiting submissions come oldest first, decided ones newest first, and the pages join into each list', async () => {
  user('u', 'u@example.com', 0);
  for (let i = 0; i < 120; i++)
    submission('s' + String(i).padStart(3, '0'), ['with_editor', 'accepted', 'rejected'][i % 3], Math.floor(i / 4));
  const order = (status, direction) =>
    db
      .prepare(
        `SELECT id FROM submissions WHERE ${status ? 'status=?' : '1'} ORDER BY created_at ${direction},id ${direction}`
      )
      .all(...(status ? [status] : []))
      .map((s) => s.id);
  const waiting = await all(listSubmissions, 'submissions', { status: 'with_editor' });
  expect(waiting.rows.map((s) => s.id)).toEqual(order('with_editor', 'ASC'));
  expect(waiting.totals).toEqual([40]);
  for (const status of ['accepted', 'rejected']) {
    const decided = await all(listSubmissions, 'submissions', { status });
    expect(decided.rows.map((s) => s.id)).toEqual(order(status, 'DESC'));
    expect(decided.totals).toEqual([null]);
  }
  expectIndexedPlans('submissions_by_status_created_at_id');
  plans.length = 0;
  const every = await all(listSubmissions, 'submissions', { status: 'all' });
  expect(every.rows.map((s) => s.id)).toEqual(order(null, 'DESC'));
  expectIndexedPlans('submissions_by_created_at_id');
  // Never who sent it (decision 0184)
  expect(JSON.stringify(every.rows)).not.toMatch(/user_id|userId|u@example/);
});

it('the audit log comes 100 events at a time, newest first', async () => {
  for (let i = 0; i < 250; i++)
    db.prepare(`INSERT INTO audit_events(at,actor,action,detail) VALUES(?,?,?,?)`).run(i, 'a@example.com', 'x', '{}');
  const pages = [];
  let before = null;
  do {
    const page = await listAudit(env, new URLSearchParams(before ? { before } : {}));
    pages.push(page.events.map((e) => e.at));
    before = page.next;
  } while (before);
  expect(pages.map((p) => p.length)).toEqual([100, 100, 50]);
  expect(pages.flat()).toEqual([...Array(250).keys()].reverse());
});

it('the Usage learners list reads one page of learners through its index and sums only their reports', async () => {
  for (let i = 0; i < 130; i++) {
    user('u' + String(i).padStart(3, '0'), `l${i}@example.com`, 0);
    const day = utcDay(NOW - (i % 5) * DAY_MS);
    db.prepare(`INSERT INTO usage_days VALUES(?,?,?,1,?,?)`).run(
      'u' + String(i).padStart(3, '0'),
      'phone',
      day,
      NOW,
      JSON.stringify({ day, counters: { 'session.count': 1, 'rate.knew': i } })
    );
  }
  const from = utcDay(NOW - 6 * DAY_MS);
  const first = await learnerPage(env.DB, from, null);
  const second = await learnerPage(env.DB, from, first.next);
  expect(first.learners).toHaveLength(100);
  expect(second.learners).toHaveLength(30);
  expect(second.next).toBeNull();
  const emails = [...first.learners, ...second.learners].map((l) => l.email);
  expect(new Set(emails).size).toBe(130);
  // The most recent report first: everyone who reported today leads
  expect(first.learners[0].lastUploadAt).toBe(NOW);
  expect(first.learners.slice(0, 26).every((l) => l.email.match(/^l(\d+)@/)[1] % 5 === 0)).toBe(true);
  expect(first.learners.find((l) => l.email === 'l7@example.com')?.reviews).toBe(7);
  // 26 learners a day: the hundredth reported three days ago
  expect(first.next?.startsWith(utcDay(NOW - 3 * DAY_MS) + '.')).toBe(true);
  for (const { plan } of plans) {
    expect(plan).toContain('usage_members_by_upload');
    expect(plan).toContain('usage_days_by_user_day');
    expect(plan).not.toMatch(/SCAN d\b|SCAN usage_days\b/);
  }
});

it('issue reports come 50 at a time along the time index, all of them, for 100 reports or 50,000 (0491)', async () => {
  user('a', 'a@example.com', NOW);
  const add = db.prepare('INSERT INTO issue_reports(id, user_id, received_at, message) VALUES(?,?,?,?)');
  // Three on the same millisecond, so the row decides between them, and one too old to keep
  for (let i = 0; i < 123; i++) add.run('r' + i, 'a', NOW - 1000 * Math.floor(i / 3), 'Message ' + i);
  add.run('old', 'a', monthsBefore(NOW, 13) - 1, 'Too old');
  const seen = [];
  let before = null;
  for (let pages = 0; pages < 10; pages++) {
    const page = await reportsPage(env, before, NOW);
    expect(page.reports.length).toBeLessThanOrEqual(50);
    seen.push(...page.reports.map((r) => r.message));
    before = page.next;
    if (!before) break;
  }
  expect(seen).toHaveLength(123);
  expect(new Set(seen).size).toBe(123);
  expect(seen).not.toContain('Too old');
  expect(seen.slice(0, 3)).toEqual(['Message 2', 'Message 1', 'Message 0']);
  expectIndexedPlans('issue_reports_by_received_at');
  // A cursor that is not one starts the list again
  expect((await reportsPage(env, 'x', NOW)).reports[0].message).toBe('Message 2');
  // The same few rows per page with 50,000 reports
  db.exec('BEGIN');
  for (let i = 0; i < 50_000; i++) add.run('bulk' + i, 'a', NOW - 1000 - i, 'Bulk ' + i);
  db.exec('COMMIT');
  plans = [];
  const page = await reportsPage(env, (await reportsPage(env, null, NOW)).next, NOW);
  expect(page.reports).toHaveLength(50);
  expectIndexedPlans('issue_reports_by_received_at');
});

it('migration 0019 moves the messages already sent and leaves the taps (0491)', async () => {
  const old = migratedDatabase(['ana'], 18);
  old.exec(`INSERT INTO issue_attempts VALUES ('report:k1', 5, 'ana', '{"message":"Nothing plays"}')`);
  old.exec(`INSERT INTO issue_attempts VALUES ('tap-1', 6, 'ana', '{}')`);
  old.exec(`INSERT INTO issue_attempts VALUES ('tap-2', 7, NULL, NULL)`);
  const { readFileSync } = await import('node:fs');
  old.exec(readFileSync(new URL('../../worker/migrations/0019_issue_reports.sql', import.meta.url), 'utf8'));
  expect(old.prepare('SELECT * FROM issue_reports').all()).toEqual([
    { id: 'k1', user_id: 'ana', received_at: 5, message: 'Nothing plays' }
  ]);
  expect(
    old
      .prepare('SELECT id FROM issue_attempts ORDER BY id')
      .all()
      .map((r) => r.id)
  ).toEqual(['tap-1', 'tap-2']);
  old.close();
});
