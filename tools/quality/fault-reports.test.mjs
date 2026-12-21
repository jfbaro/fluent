import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { migratedDatabase, d1 } from './support/d1-sqlite.mjs';
import { learnerStores } from './support/learner-store.mjs';
import { DAY_MS as DAY } from '../../packages/shared/src/time.ts';
import { faultExamples, receiveFaultReports, sourceMap } from '../../worker/src/usage/fault-reports.ts';
import { isObjectPath } from '../../worker/src/release/objects.ts';
import { OBJECT_KEY } from '../../worker/src/release/publication.ts';
import { openSession } from '../../worker/src/sign-in/sessions.ts';
import { personActivity } from '../../worker/src/usage/person-activity.ts';

// Decision 0481: what one fault looked like, kept seven days, at most 20 of one fault a day.
const NOW = Date.parse('2026-12-21T12:00:00Z');
const PEOPLE = Array.from({ length: 22 }, (_, i) => `p${i}`);
const AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const fault = (more = {}) => ({
  kind: 'script',
  name: 'TypeError',
  where: 'index-a1.js:1:200',
  generation: 12,
  at: NOW - 60_000,
  message: 'Cannot read "ana@example.com" at https://fluent.example/x 12345',
  frames: ['index-a1.js:1:200', 'vendor-b2.js:3:4', 'https://evil.example/x.js:1:1'],
  trail: [
    [40, 'screen.study'],
    [3, 'rating.knew'],
    [1, 'Not a counter']
  ],
  ...more
});

beforeEach(() => vi.spyOn(Date, 'now').mockReturnValue(NOW));
afterEach(() => vi.restoreAllMocks());

function fixture() {
  const db = migratedDatabase(PEOPLE);
  const env = { DB: d1(db), SESSION_PEPPER: 'test'.repeat(10) };
  env.LEARNERS = learnerStores(env);
  const cookies = new Map();
  async function send(person, reports, account = person) {
    if (!cookies.has(person)) cookies.set(person, (await openSession(env, person, NOW, 'code')).split(';')[0]);
    const request = new Request('https://fixture.invalid/api/v1/fault-reports', {
      method: 'POST',
      headers: { cookie: cookies.get(person), 'User-Agent': AGENT, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountId: account,
        context: { release: '12·a1b2c3d4', platform: 'ios', standalone: true, interfaceLanguage: 'pt-BR', note: 'x' },
        reports
      })
    });
    return receiveFaultReports(request, env).then((r) => r.json());
  }
  const examples = async (query = 'kind=script&name=TypeError&where=index-a1.js:1:200') =>
    (await (await faultExamples(env, new URL(`https://fixture.invalid/?${query}`))).json()).examples;
  const close = () => {
    env.LEARNERS.close();
    db.close();
  };
  return { db, env, send, examples, close };
}

it('keeps a cleaned report with own-script places, counter names and the phone’s context, and shows it with who met it', async () => {
  const f = fixture();
  expect(await f.send('p0', [fault(), fault({ kind: 'nonsense' }), fault({ at: NOW - 8 * DAY })])).toEqual({
    accepted: 1
  });
  const [example] = await f.examples();
  expect(example).toEqual({
    at: NOW - 60_000,
    email: 'p0@example.com',
    generation: 12,
    reported: false,
    message: 'Cannot read <text> at <link> #',
    frames: ['index-a1.js:1:200', 'vendor-b2.js:3:4'],
    trail: [
      [40, 'screen.study'],
      [3, 'rating.knew']
    ],
    context: {
      release: '12·a1b2c3d4',
      platform: 'ios',
      standalone: true,
      interfaceLanguage: 'pt-BR',
      browser: 'safari 18',
      os: 'ios 18'
    }
  });
  // The same fault again the same day is the same report
  await f.send('p0', [fault({ at: NOW - 30_000 })]);
  expect(await f.examples()).toHaveLength(1);
  f.close();
});

it('keeps at most 20 of one fault a day, and every one sent with Report an issue', async () => {
  const f = fixture();
  for (const person of PEOPLE.slice(0, 21)) await f.send(person, [fault()]);
  expect(f.db.prepare('SELECT count(*) AS n FROM fault_reports').get().n).toBe(20);
  await f.send('p21', [fault({ reported: true })]);
  await f.send('p0', [fault({ reported: true })]);
  const rows = f.db.prepare('SELECT user_id,reported FROM fault_reports WHERE reported=1 ORDER BY user_id').all();
  expect(rows.map((r) => r.user_id)).toEqual(['p0', 'p21']);
  expect(await f.examples()).toHaveLength(20);
  f.close();
});

it('refuses another account’s reports and keeps nothing while fault details are off', async () => {
  const f = fixture();
  await expect(f.send('p0', [fault()], 'p1')).rejects.toMatchObject({ status: 409 });
  await expect(f.send('p0', [])).rejects.toMatchObject({ status: 400 });
  f.db.exec("INSERT INTO app_settings(key,value,updated_at) VALUES ('diagnostics','off',0)");
  expect(await f.send('p0', [fault()])).toEqual({ accepted: 0 });
  expect(f.db.prepare('SELECT count(*) AS n FROM fault_reports').get().n).toBe(0);
  await expect(f.examples('kind=nonsense&name=&where=')).rejects.toMatchObject({ status: 400 });
  f.close();
});

it('shows one person’s last 7 days as counts and their reports, and nobody else’s (0482)', async () => {
  const f = fixture();
  await f.send('p0', [fault()]);
  await f.send('p1', [fault()]);
  const day = (n, counters, more = {}) =>
    JSON.stringify({
      schema: 1,
      day: n,
      counters,
      timings: {},
      context: { release: '12·a1b2c3d4', browser: 'safari 18', os: 'ios 18' },
      errors: [],
      ...more
    });
  const insert = f.db.prepare('INSERT INTO usage_days VALUES (?,?,?,1,0,?)');
  const today = '2026-12-21';
  insert.run(
    'p0',
    'install-a',
    today,
    day(
      today,
      { 'session.count': 2, 'session.activeMs': 600_000, 'screen.study': 9, 'screen.library': 3 },
      {
        faults: [{ kind: 'script', name: 'TypeError', where: 'a.js:1:2', generation: 12, count: 4 }]
      }
    )
  );
  insert.run('p0', 'install-a', '2026-12-10', day('2026-12-10', { 'session.count': 1 }));
  insert.run('p1', 'install-b', today, day(today, { 'session.count': 7 }));
  const activity = await (await personActivity(f.env, 'p0')).json();
  expect(activity.days).toEqual([
    {
      day: today,
      sessions: 2,
      activeMinutes: 10,
      screens: [
        ['study', 9],
        ['library', 3]
      ],
      faults: 4,
      release: '12·a1b2c3d4',
      device: 'ios 18 · safari 18'
    }
  ]);
  expect(activity.reports).toHaveLength(1);
  expect(activity.reports[0]).toMatchObject({
    email: 'p0@example.com',
    kind: 'script',
    name: 'TypeError',
    where: 'index-a1.js:1:200',
    message: 'Cannot read <text> at <link> #'
  });
  await expect(personActivity(f.env, 'nobody')).rejects.toMatchObject({ status: 404 });
  f.close();
});

it('hands Admin a script’s private source map, which no learner route serves (decision 0484)', async () => {
  const stored = new Map([['maps/index-a1.js.map', '{"version":3,"sources":[],"names":[],"mappings":""}']]);
  const env = { OBJECTS: { get: async (key) => (stored.has(key) ? { body: stored.get(key) } : null) } };
  const found = await sourceMap(env, 'index-a1.js');
  expect(found.status).toBe(200);
  expect(found.headers.get('Cache-Control')).toMatch(/^private/);
  expect(await found.json()).toMatchObject({ version: 3 });
  expect((await sourceMap(env, 'other-b2.js')).status).toBe(404);
  await expect(sourceMap(env, '../index-a1.js')).rejects.toMatchObject({ status: 400 });
  expect(OBJECT_KEY.test('maps/index-a1.js.map')).toBe(true);
  expect(isObjectPath('/maps/index-a1.js.map')).toBe(false);
});
