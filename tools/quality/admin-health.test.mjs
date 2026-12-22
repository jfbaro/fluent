// Admin › Health and the usage export at any size (decision 0400): Health reads the day groups of migration 0016 and
// gives the figures the old page built from every phone report, with each phone counted once; the export comes in
// pages that join into the old file.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { d1, migratedDatabase } from './support/d1-sqlite.mjs';
import { originalHealth } from './support/health-reference.ts';
import { DAY_MS, utcDay } from '../../packages/shared/src/time.ts';
import { FRAME_KINDS, addCount, addFault, addTiming, emptyDay } from '../../packages/shared/src/usage.ts';
import { healthReport } from '../../worker/src/usage/health.ts';
import { EXPORT_PAGE, usageExport } from '../../worker/src/usage/usage.ts';
import { parse, rowsSince } from './support/usage-rows.ts';
import { closeDay } from '../../worker/src/usage/usage-totals.ts';

const NOW = Date.parse('2026-12-20T12:00:00Z');
const ago = (n) => utcDay(NOW - DAY_MS * n);
const SAFARI = { browser: 'safari 26', os: 'ios 26', platform: 'ios' };
const CHROME = { browser: 'chrome 143', os: 'android', platform: 'android' };
let db, env, queries;

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  db = migratedDatabase(['ana', 'ben', 'cy', 'dee']);
  env = { DB: d1(db) };
  queries = [];
  const prepare = env.DB.prepare;
  env.DB.prepare = (sql) => {
    queries.push(sql);
    return prepare(sql);
  };
});
afterEach(() => {
  db.close();
  vi.restoreAllMocks();
});

/** A stored report, as receiveUsage keeps it: a higher revision replaces the day, a lower one is ignored */
function put(user, install, n, context, build = () => {}, revision = 1) {
  const data = emptyDay(ago(n));
  data.context = { ...context };
  build(data);
  db.prepare(
    `INSERT INTO usage_days(user_id,install_id,day,revision,received_at,data) VALUES(?,?,?,?,?,?)
      ON CONFLICT(user_id,install_id,day) DO UPDATE SET data=excluded.data,revision=excluded.revision
      WHERE excluded.revision>revision`
  ).run(user, install, ago(n), revision, NOW - n * DAY_MS, JSON.stringify(data));
}
const health = async (days = 30) => (await healthReport(env, new URL('https://fixture.invalid/?days=' + days))).json();

/** Everything but how phones are counted, in an order that does not depend on it */
function shape(report) {
  const rows = (list) => list.map(({ phones: _, ...r }) => r).sort((a, b) => a.key.localeCompare(b.key));
  return {
    releases: rows(report.releases),
    platforms: rows(report.platforms),
    faults: report.faults
      .map(({ phones: _, platforms, ...f }) => ({ ...f, platforms: [...platforms].sort() }))
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
    storage: report.storage
  };
}

const FAULTS = [
  { kind: 'script', name: 'TypeError', where: 'index-B1c2D3e4.js:1:2345' },
  { kind: 'save', name: 'QuotaExceededError', where: 'rate' },
  { kind: 'crash', name: '', where: 'listen' },
  { kind: 'audio', name: 'NotAllowedError', where: 'listen' },
  { kind: 'launch', name: '', where: '' }
];
const CONTEXTS = [
  { ...SAFARI, release: '12·aaaaaaaa', quotaMb: 1000, storageMb: 950, persisted: false, standalone: false },
  { ...SAFARI, release: '13·bbbbbbbb', quotaMb: 1000, storageMb: 10, persisted: true, standalone: true },
  { ...CHROME, release: '13·bbbbbbbb', updateWaits: 'space' },
  { platform: 'android', release: '11·cccccccc' },
  {}
];

/** A month of varied reports: revisions, older releases' faults, counters beyond faults, frames and launch times */
function month(seed = 7) {
  let s = seed;
  const random = (n) => (s = (s * 1103515245 + 12345) % 2147483648) % n;
  for (let n = 0; n < 34; n++)
    for (const [user, install] of [
      ['ana', 'a1'],
      ['ana', 'a2'],
      ['ben', 'b1'],
      ['cy', 'c1'],
      ['dee', 'shared']
    ]) {
      if (random(4) === 0) continue;
      for (let revision = 1; revision <= 1 + random(2); revision++)
        put(
          user,
          install,
          n,
          CONTEXTS[random(CONTEXTS.length)],
          (d) => {
            addCount(d, 'launch.count', random(4));
            addCount(d, 'frames.swipe.total', random(90));
            addCount(d, 'frames.swipe.slow', random(5));
            addCount(d, 'frames.nav.total', random(30));
            addCount(d, 'error.js', random(4));
            addCount(d, 'error.save', random(2));
            addCount(d, 'audio.failed', random(2));
            for (let i = random(3); i > 0; i--) addTiming(d, 'launchMs', 200 * random(30));
            for (let i = random(3); i > 0; i--)
              addFault(d, { ...FAULTS[random(FAULTS.length)], generation: [0, 12, 13][random(3)] }, 1 + random(3));
          },
          revision
        );
    }
}

describe('Admin › Health from day groups (decision 0400)', () => {
  it('gives the old figures for 7 and 30 days, through revisions, deletions and closed days', async () => {
    month();
    // A phone's late correction, an older revision that must not win, a deleted account and two closed days
    put('ben', 'b1', 2, CONTEXTS[2], (d) => addFault(d, { ...FAULTS[0], generation: 13 }, 9), 5);
    put('ben', 'b1', 2, CONTEXTS[0], () => {}, 4);
    db.exec("DELETE FROM usage_days WHERE user_id='cy' AND day>='" + ago(5) + "'");
    for (const n of [33, 32]) await env.DB.batch(closeDay(env.DB, ago(n)));
    db.exec(`DELETE FROM usage_days WHERE day IN (SELECT day FROM usage_totals)`);
    for (const days of [7, 30]) {
      const url = new URL('https://fixture.invalid/?days=' + days);
      const after = await health(days);
      expect(shape(after), days + ' days').toEqual(shape(await originalHealth(env, url)));
      expect(after.faults.length).toBeGreaterThan(0);
    }
  });

  it('counts each phone once, by the release and browser of its latest day; a fault’s phones are phone-days', async () => {
    const fault = { kind: 'save', name: 'QuotaExceededError', where: 'rate', generation: 12 };
    put('ana', 'a', 3, { ...SAFARI, release: '12·aaaaaaaa' }, (d) => addFault(d, fault, 3));
    put('ana', 'a', 2, { ...SAFARI, release: '13·bbbbbbbb' }, (d) => addFault(d, { ...fault, generation: 13 }));
    put('ben', 'b', 2, { ...CHROME, release: '13·bbbbbbbb' }, (d) => addFault(d, { ...fault, generation: 13 }));
    put('ben', 'b', 2, { ...CHROME, release: '13·bbbbbbbb' }, (d) => addFault(d, { ...fault, generation: 13 }, 2), 2);
    const report = await health(7);
    expect(report.releases.map((r) => [r.key, r.phones])).toEqual([
      ['13', 2],
      ['12', 0]
    ]);
    expect(report.platforms.map((r) => [r.key, r.phones]).sort()).toEqual([
      ['chrome 143 · android', 1],
      ['safari 26 · ios 26', 1]
    ]);
    expect(report.faults).toEqual([
      {
        kind: 'save',
        name: 'QuotaExceededError',
        where: 'rate',
        count: 6,
        phones: 3,
        generations: [13, 12],
        platforms: ['safari 26 · ios 26', 'chrome 143 · android']
      }
    ]);
  });

  it('counts a crash or a launch that never finished for the release it happened on', async () => {
    put('ana', 'phone-1', 0, { ...SAFARI, release: '12·aaaaaaaa' }, (d) => {
      addCount(d, 'launch.count', 3);
      addFault(d, { kind: 'launch', name: '', where: '', generation: 13 }, 2);
      addFault(d, { kind: 'rollback', name: '', where: '', generation: 13 });
      addFault(d, { kind: 'crash', name: '', where: 'study', generation: 12 });
    });
    const { releases } = await health(7);
    expect(
      releases.map((r) => [r.key, r.launches, r.problems.launches, r.problems.offline, r.problems.crashes])
    ).toEqual([
      ['13', 0, 2, 1, 0],
      ['12', 3, 0, 0, 1]
    ]);
  });

  it('takes the larger of a counter and its faults, so phones from before faults still count', async () => {
    put('ana', 'old', 1, { platform: 'android', release: '11·bbbbbbbb' }, (d) => {
      addCount(d, 'error.js', 4);
      addCount(d, 'error.save', 1);
    });
    put('ben', 'new', 0, { ...CHROME, release: '12·cccccccc' }, (d) => {
      addCount(d, 'error.js', 3);
      addFault(d, { kind: 'script', name: 'TypeError', where: 'index-a.js:1:2', generation: 12 }, 2);
      addFault(d, { kind: 'audio', name: 'MediaDecode', where: 'listen', generation: 12 });
      addFault(d, { kind: 'worker', name: 'TypeError', where: 'sw.js:1:9', generation: 12 });
    });
    const report = await health(7);
    const byKey = Object.fromEntries(report.releases.map((r) => [r.key, r.problems]));
    expect(byKey['11']).toMatchObject({ errors: 4, saves: 1 });
    expect(byKey['12']).toMatchObject({ errors: 4, audio: 1, saves: 0 });
    expect(report.platforms.map((p) => p.key).sort()).toEqual(['android', 'chrome 143 · android']);
  });

  it('sums launch times and late frames, and reads storage from each phone’s latest day', async () => {
    put('ana', 'a', 1, { ...CONTEXTS[0], release: '12·aaaaaaaa' }, (d) => {
      addCount(d, 'launch.count');
      addTiming(d, 'launchMs', 300);
      addCount(d, 'frames.swipe.total', 100);
      addCount(d, 'frames.swipe.slow', 3);
    });
    put(
      'ana',
      'a',
      0,
      {
        ...SAFARI,
        release: '12·aaaaaaaa',
        quotaMb: 1000,
        storageMb: 500,
        persisted: true,
        standalone: true,
        updateWaits: 'space'
      },
      (d) => {
        addCount(d, 'launch.count');
        addTiming(d, 'launchMs', 2000);
        addTiming(d, 'launchMs', 2000);
        addCount(d, 'frames.nav.total', 50);
        addCount(d, 'frames.nav.slow', 1);
      }
    );
    put('ben', 'b', 0, {
      ...SAFARI,
      release: '12·aaaaaaaa',
      quotaMb: 100,
      storageMb: 95,
      persisted: false,
      standalone: false
    });
    const report = await health(7);
    const [release] = report.releases;
    expect(release.launches).toBe(2);
    expect(release.phones).toBe(2);
    expect(release.frames).toEqual({ total: 150, slow: 4 });
    expect(release.launchMs.p50).not.toBeNull();
    expect(report.storage).toEqual({
      phones: 2,
      nearlyFull: 1,
      notPersisted: 1,
      iphoneTab: 1,
      waiting: { download: 0, 'sign-in': 0, space: 1 }
    });
  });

  it('has nothing to say without reports', async () => {
    expect(await health(30)).toMatchObject({
      releases: [],
      platforms: [],
      faults: [],
      storage: {
        phones: 0,
        nearlyFull: 0,
        notPersisted: 0,
        iphoneTab: 0,
        waiting: { download: 0, 'sign-in': 0, space: 0 }
      }
    });
  });

  it('opens without reading a phone report, and keeps a closed day’s totals for 90 days', async () => {
    month();
    queries.length = 0;
    await health(90);
    expect(queries.some((q) => /usage_days/.test(q))).toBe(false);
    // One group a day for 90 days at most, plus each phone's latest labels for the last 30
    const groups = db.prepare("SELECT count(*) AS n FROM admin_counts WHERE kind IN ('health','phone')").get().n;
    expect(groups).toBeLessThanOrEqual(90 + 30 + 4);
    const before = await health(90);
    for (const n of [33, 32]) await env.DB.batch(closeDay(env.DB, ago(n)));
    db.exec(`DELETE FROM usage_days WHERE day IN (SELECT day FROM usage_totals)`);
    const after = await health(90);
    const launches = (r) => r.releases.reduce((sum, x) => sum + x.launches, 0);
    expect(launches(after)).toBe(launches(before));
    expect(after.faults.map((f) => f.count)).toEqual(before.faults.map((f) => f.count));
  });

  it('starts from the reports already kept when the migration runs, and keeps days closed before it', async () => {
    // The same month in both databases; the old one closes a day and gets 0016 afterwards
    const old = migratedDatabase(['ana', 'ben', 'cy', 'dee'], 15);
    month();
    const fresh = db;
    db = old;
    month();
    db = fresh;
    const oldEnv = { DB: d1(old) };
    await oldEnv.DB.batch(closeDay(oldEnv.DB, ago(33)));
    await env.DB.batch(closeDay(env.DB, ago(33)));
    old.exec(readFileSync(new URL('../../worker/migrations/0016_health_counts.sql', import.meta.url), 'utf8'));
    // The migrations after it, which Health reads too (issue reports, 0491), change no count
    for (const later of ['0017_admin_list_pages', '0018_fault_reports', '0019_issue_reports', '0020_report_pictures'])
      old.exec(readFileSync(new URL(`../../worker/migrations/${later}.sql`, import.meta.url), 'utf8'));
    const report = async (e) => (await healthReport(e, new URL('https://fixture.invalid/?days=90'))).json();
    expect(await report(oldEnv)).toEqual(await report(env));
    old.close();
  });
});

describe('usage export in pages (decision 0400)', () => {
  it('joins into the old file, a page of at most EXPORT_PAGE rows at a time', async () => {
    const insert = db.prepare(
      'INSERT INTO usage_days(user_id,install_id,day,revision,received_at,data) VALUES(?,?,?,1,?,?)'
    );
    db.exec('BEGIN');
    for (let i = 0; i < EXPORT_PAGE * 2 + 7; i++) {
      const day = ago(i % 7);
      const data = emptyDay(day);
      data.context = { ...SAFARI, release: '12·aaaaaaaa' };
      addCount(data, 'session.count', 1 + (i % 3));
      insert.run(['ana', 'ben', 'cy'][i % 3], 'phone-' + i, day, NOW, JSON.stringify(data));
    }
    db.exec('COMMIT');
    const pages = [];
    for (let after = ''; after !== null;) {
      const url = new URL('https://fixture.invalid/?days=7' + (after ? '&after=' + encodeURIComponent(after) : ''));
      queries.length = 0;
      const page = await (await usageExport(env, url)).json();
      expect(page.rows.length).toBeLessThanOrEqual(EXPORT_PAGE);
      pages.push(page);
      after = page.next;
    }
    expect(pages.map((p) => p.rows.length)).toEqual([EXPORT_PAGE, EXPORT_PAGE, 7]);
    const joined = pages.flatMap((p) => p.rows);
    const { rows } = await rowsSince(env, ago(6));
    const old = rows.map((r) => ({
      email: r.email,
      installId: r.install_id,
      day: r.day,
      receivedAt: r.received_at,
      data: parse(r)
    }));
    const key = (r) => r.installId + r.day;
    expect(joined.map(key).sort()).toEqual(old.map(key).sort());
    expect(new Set(joined.map(key)).size).toBe(joined.length);
    expect(joined.sort((a, b) => key(a).localeCompare(key(b)))).toEqual(
      old.sort((a, b) => key(a).localeCompare(key(b)))
    );
    expect(pages[0].from).toBe(ago(6));
  });

  it('ignores a cursor that is not its own', async () => {
    put('ana', 'a', 0, SAFARI);
    for (const after of ['2026-12-20.1) OR 1=1 --', 'x', '9999-99-99.99999999999999999'])
      expect(
        (
          await (
            await usageExport(env, new URL('https://fixture.invalid/?days=7&after=' + encodeURIComponent(after)))
          ).json()
        ).rows.length
      ).toBeLessThanOrEqual(1);
  });
});

it('reads the frame counters of every kind the app measures', () => {
  const sql = readFileSync(new URL('../../worker/migrations/0016_health_counts.sql', import.meta.url), 'utf8');
  const listed = /FROM \(VALUES(\('\w+'\)(?:,\('\w+'\))*)\) kind/.exec(sql)[1].match(/\w+/g);
  expect(listed).toEqual(FRAME_KINDS);
});
