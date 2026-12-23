/**
 * Usage statistics on their way to Admin as a property (decision 0570): phones report through the real endpoint, their
 * accounts' stores work out what changed, and the tally adds it to D1. A second database, still with the triggers of
 * migrations 0014 and 0016 that counted every report as it arrived, is the model. fast-check writes the story: which
 * phones report which days, corrected and repeated, before and after the move, with answers lost, D1 or the tally away,
 * and objects restarted. However the story goes, both databases end with the same totals and the same people.
 */
import * as fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { DAY_MS, HOUR_MS, utcDay } from '../../packages/shared/src/time.ts';
import { HISTOGRAMS, type UsageDay } from '../../packages/shared/src/usage.ts';
import { d1, migratedDatabase } from '../../tools/quality/support/d1-sqlite.mjs';
import { learnerStores } from '../../tools/quality/support/learner-store.mjs';
import type { Env } from '../../worker/src/env.ts';
import { openSession } from '../../worker/src/sign-in/sessions.ts';
import { settleNow } from '../../worker/src/usage/usage-tally.ts';
import { receiveUsage, usageRequest } from '../../worker/src/usage/usage-upload.ts';
import { runs, timeLimit } from './property-runs.ts';

const START = Date.UTC(2026, 11, 1, 9);
const MOVE = readFileSync(new URL('../../worker/migrations/0022_usage_in_stores.sql', import.meta.url), 'utf8');
const ACCOUNTS = ['ana', 'ben', 'eva'];
const AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';

const count = fc.oneof(fc.constant(0), fc.integer({ min: 1, max: 40 }));
const counters = fc.dictionary(
  fc.constantFrom(
    'session.count',
    'session.count',
    'session.activeMs',
    'study.done',
    'rate.knew',
    'launch.count',
    'frames.swipe.total',
    'frames.swipe.slow',
    'frames.nav.total',
    'error.js',
    'error.save',
    'audio.failed',
    'path.study.listen'
  ),
  count
);
const bins = (name: keyof typeof HISTOGRAMS) =>
  fc.array(fc.nat(3), { minLength: HISTOGRAMS[name].length + 1, maxLength: HISTOGRAMS[name].length + 1 });
const report = fc.record({
  counters,
  timings: fc.record({ launchMs: bins('launchMs'), tapMs: bins('tapMs') }, { requiredKeys: [] }),
  context: fc.record(
    {
      release: fc.constantFrom('9·a1b2c3d4', '12·0f0f0f0f'),
      platform: fc.constantFrom('ios', 'android', 'other'),
      standalone: fc.boolean(),
      gestures: fc.constantFrom('missed,knew', 'knew,missed'),
      explanations: fc.constantFrom('en', 'pt-BR'),
      storageMb: fc.constantFrom(10, 95),
      quotaMb: fc.constantFrom(0, 100),
      persisted: fc.boolean(),
      updateWaits: fc.constantFrom('download', 'space'),
      planDone: fc.nat(12),
      planTotal: fc.nat(12)
    },
    { requiredKeys: [] }
  ),
  faults: fc.array(
    fc.record({
      kind: fc.constantFrom('script', 'save', 'audio', 'offline'),
      name: fc.constantFrom('', 'TypeError'),
      where: fc.constantFrom('', 'study', 'index-A1.js:1:2'),
      generation: fc.constantFrom(0, 9, 12),
      count: fc.integer({ min: 1, max: 5 })
    }),
    { maxLength: 4 }
  )
});
const upload = {
  account: fc.constantFrom(...ACCOUNTS),
  phone: fc.nat(1),
  days: fc.array(fc.record({ ago: fc.nat(31), revision: fc.integer({ min: 1, max: 4 }), report }), {
    minLength: 1,
    maxLength: 3
  })
};
const step = fc.oneof(
  {
    weight: 8,
    arbitrary: fc.record({
      do: fc.constant('upload' as const),
      ...upload,
      tally: fc.constantFrom('there', 'there', 'there', 'away', 'answer lost')
    })
  },
  // The Worker from before the move, which goes on for a moment after the migration
  { weight: 3, arbitrary: fc.record({ do: fc.constant('old upload' as const), ...upload }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('migrate' as const) }) },
  {
    weight: 3,
    arbitrary: fc.record({
      do: fc.constant('settle' as const),
      database: fc.constantFrom('there', 'there', 'away', 'answer lost')
    })
  },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('restart' as const) }) },
  {
    weight: 3,
    arbitrary: fc.record({ do: fc.constant('wait' as const), ms: fc.integer({ min: 1, max: 3 * DAY_MS }) })
  }
);
type Step = typeof step extends fc.Arbitrary<infer T> ? T : never;
type Upload = Extract<Step, { do: 'upload' | 'old upload' }>;
type Objects = ReturnType<typeof learnerStores>;

class World {
  now = START;
  private model = migratedDatabase([], 21);
  private db = migratedDatabase([], 21);
  private migrated = false;
  private env = { DB: d1(this.db), SESSION_PEPPER: 'test'.repeat(10), OTP_DELIVERY: 'dev-log' } as unknown as Env;
  private stores: Objects;
  private tallies: Objects;
  private cookies = new Map<string, string>();
  private tally: 'there' | 'away' | 'answer lost' = 'there';
  private database: 'there' | 'away' | 'answer lost' = 'there';

  constructor() {
    vi.spyOn(Date, 'now').mockImplementation(() => this.now);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const db of [this.model, this.db])
      ACCOUNTS.forEach((id, i) =>
        db
          .prepare("INSERT INTO users(id,email,role,status,created_at,updated_at) VALUES(?,?,'learner','active',?,0)")
          .run(id, `${id}@example.com`, START - i * 20 * DAY_MS)
      );
    this.stores = learnerStores(this.env);
    this.tallies = this.env.USAGE_TALLY as unknown as Objects;
    this.env.LEARNERS = this.stores as unknown as DurableObjectNamespace;
    this.env.USAGE_TALLY = {
      idFromName: (name: string) => name,
      get: (id: string) => ({
        fetch: async (url: string, init: RequestInit) => {
          if (this.tally === 'away') throw new Error('The tally is away');
          const answer = await this.tallies.get(id).fetch(url, init);
          if (this.tally === 'answer lost') throw new Error('Its answer never came');
          return answer;
        }
      })
    } as unknown as DurableObjectNamespace;
    const batch = this.env.DB.batch.bind(this.env.DB);
    this.env.DB.batch = async <T>(statements: D1PreparedStatement[]) => {
      if (this.database === 'away') throw new Error('D1_ERROR: away');
      const results = await batch<T>(statements);
      if (this.database === 'answer lost') throw new Error('D1_ERROR: its answer never came');
      return results;
    };
  }

  async run(s: Step) {
    if (s.do === 'wait') await this.wait(s.ms);
    else if (s.do === 'migrate') this.migrate();
    else if (s.do === 'old upload') await this.oldUpload(s);
    else if (s.do === 'upload') {
      this.migrate();
      this.tally = s.tally;
      await this.upload(s);
      this.tally = 'there';
    } else if (s.do === 'restart') this.objects().forEach((o) => o.restart());
    else {
      this.database = s.database;
      if (this.migrated) await settleNow(this.env);
      this.database = 'there';
    }
  }

  /** Every alarm rings when its time comes, also while the phones are quiet */
  async wait(ms: number) {
    const until = this.now + ms;
    for (;;) {
      const next = Math.min(...this.objects().map((o) => o.storage.alarm ?? Infinity));
      if (next > until) break;
      this.now = Math.max(this.now, next);
      for (const o of this.objects()) await o.ring(this.now);
    }
    this.now = until;
  }

  private migrate() {
    if (!this.migrated) this.db.exec(MOVE);
    this.migrated = true;
  }

  private objects() {
    return [...ACCOUNTS.map((id) => this.stores.get(id)), this.tallies.get('tally')];
  }

  private request(s: Upload, headers: Record<string, string>) {
    const days = s.days.map(({ ago, revision, report }) => {
      const day = utcDay(this.now - ago * DAY_MS);
      return { day, revision, data: { schema: 1, day, errors: [], ...report } as unknown as UsageDay };
    });
    const installId = `00000000-0000-4000-8000-0000000000${ACCOUNTS.indexOf(s.account)}${s.phone}`;
    return new Request('https://fluent.invalid/api/v1/usage', {
      method: 'POST',
      headers,
      body: JSON.stringify({ accountId: s.account, installId, days })
    });
  }

  /** One database counts each report by its own triggers, as the Worker before 0570 wrote it */
  private async count(db: typeof this.db, s: Upload) {
    const { installId, days } = await usageRequest(
      this.request(s, { agent: AGENT, diagnostics: '1' }),
      s.account,
      this.now
    );
    for (const { day, revision, data } of days)
      db.prepare(
        `INSERT INTO usage_days VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,install_id,day) DO UPDATE
         SET revision=excluded.revision,received_at=excluded.received_at,data=excluded.data
         WHERE excluded.revision>usage_days.revision`
      ).run(s.account, installId, day, revision, this.now, JSON.stringify(data));
  }

  private async oldUpload(s: Upload) {
    this.db.exec('SAVEPOINT old');
    try {
      await this.count(this.db, s);
      this.db.exec('RELEASE old');
    } catch (error) {
      this.db.exec('ROLLBACK TO old; RELEASE old');
      // Refused, as it must be, once the account's reports are in its store: the phone sends them again later
      expect(String(error)).toContain('These reports are in the learner store');
      return;
    }
    await this.count(this.model, s);
  }

  private async upload(s: Upload) {
    if (!this.cookies.has(s.account))
      this.cookies.set(s.account, (await openSession(this.env, s.account, this.now, 'code')).split(';')[0]!);
    const headers = { Cookie: this.cookies.get(s.account)!, 'User-Agent': AGENT };
    const answer = await receiveUsage(this.request(s, headers), this.env);
    // The day's limit of uploads is not part of this story
    expect(answer.status).toBe(200);
    await this.count(this.model, s);
  }

  /** What Admin reads, whatever the order of the keys. Phones are counted by their latest report of the last 30 days. */
  private totals(db: typeof this.db) {
    const recent = utcDay(this.now - 29 * DAY_MS);
    const groups = db
      .prepare(
        "SELECT kind,day,counts FROM admin_counts WHERE kind<>'overview' AND (kind<>'phone' OR day>=?) ORDER BY kind,day"
      )
      .all(recent) as { kind: string; day: string; counts: string }[];
    return {
      groups: Object.fromEntries(
        groups.filter((g) => g.counts !== '{}').map((g) => [`${g.kind} ${g.day}`, JSON.parse(g.counts) as unknown])
      ),
      people: db.prepare('SELECT user_id,studied,days,uploaded FROM usage_members ORDER BY user_id').all()
    };
  }

  async check() {
    this.migrate();
    // Whatever was left unsent goes with the stores' own alarms, within the hour
    await this.wait(HOUR_MS + 1);
    await settleNow(this.env);
    expect(this.totals(this.db)).toEqual(this.totals(this.model));
    expect(this.tallies.get('tally').db.prepare('SELECT count(*) AS n FROM waiting').get()).toEqual({ n: 0 });
  }

  close() {
    this.stores.close();
    this.tallies.close();
    this.model.close();
    this.db.close();
  }
}
afterEach(() => vi.restoreAllMocks());

it(
  'adds up every report once, however it arrives, as counting each of them in D1 did',
  async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(step, { minLength: 1, maxLength: 30 }), async (steps) => {
        const world = new World();
        try {
          for (const s of steps) await world.run(s);
          await world.check();
        } finally {
          world.close();
          vi.restoreAllMocks();
        }
      }),
      runs(60)
    );
  },
  timeLimit(30_000)
);
