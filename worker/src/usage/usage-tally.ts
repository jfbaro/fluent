/**
 * The one object that brings every learner store's usage changes to D1 (decision 0570). A store sends each numbered
 * change until this object has it, so none is lost or counted twice; the object adds up hundreds of them and brings
 * the sum to Admin's groups in D1 in one transaction, instead of one D1 write for every phone.
 */
import type { Env } from '../env.ts';
import { signal } from '../operations/alerts.ts';
import { fail, json } from '../http.ts';
import { MINUTE_MS } from '@fluent/shared/time';
import { Changes, type GroupChange } from './report-counts.ts';
import type { NumberedChange, Offer, PersonDays } from './usage-store.ts';

/** The longest a change waits here before Admin's totals have it; Admin's own pages bring it at once */
const WAIT_MS = 10 * MINUTE_MS;
/** Changes that end the wait, and the most one transaction in D1 takes, in changes and in characters */
const FULL = 500;
const SLICE_CHARS = 1_000_000;

/** A change as it waits here: who, what it adds to each group, and the person's days as they are now */
type Waiting = [account: string, groups: GroupChange[], person: PersonDays];

const tally = (env: Env) => env.USAGE_TALLY.get(env.USAGE_TALLY.idFromName('tally'));

/** Hands over a store's unconfirmed changes. False means they stay in the store, to be offered again. */
export async function sendChanges(env: Env, { account, changes }: Offer): Promise<boolean> {
  return tally(env)
    .fetch('https://tally/add', { method: 'POST', headers: { account }, body: changes })
    .then((r) => r.ok)
    .catch(() => false);
}

/** Before Admin reads its totals: bring what waits here. When that fails, the totals are at most a while old. */
export async function settleNow(env: Env): Promise<void> {
  await tally(env)
    .fetch('https://tally/settle', { method: 'POST' })
    .catch(() => undefined);
}

/** A deleted account's number is not needed again: ids are random, so no store ever takes it up. */
export async function forgetAccount(env: Env, account: string): Promise<boolean> {
  return tally(env)
    .fetch('https://tally/forget', { method: 'POST', headers: { account } })
    .then((r) => r.ok)
    .catch(() => false);
}

export class UsageTally implements DurableObject {
  /** The transaction in progress: two never run at once, and a second caller waits for the first */
  private settling: Promise<void> | null = null;

  constructor(
    private ctx: DurableObjectState,
    private env: Env
  ) {
    const sql = ctx.storage.sql;
    // `through` is the last change D1 has, null until this object first asks it
    sql.exec('CREATE TABLE IF NOT EXISTS settled(singleton INTEGER PRIMARY KEY CHECK(singleton=1),through INTEGER)');
    sql.exec('CREATE TABLE IF NOT EXISTS seen(account TEXT PRIMARY KEY,seq INTEGER NOT NULL) WITHOUT ROWID');
    sql.exec('CREATE TABLE IF NOT EXISTS waiting(id INTEGER PRIMARY KEY,change TEXT NOT NULL)');
  }

  async fetch(request: Request): Promise<Response> {
    const account = request.headers.get('account')!;
    try {
      switch (new URL(request.url).pathname) {
        case '/add':
          await this.add(account, (await request.json()) as NumberedChange[]);
          return json({ added: true });
        case '/settle':
          await this.settle();
          return json({ settled: true });
        case '/forget':
          this.ctx.storage.sql.exec('DELETE FROM seen WHERE account=?', account);
          return json({ forgotten: true });
        default:
          return fail(404, 'NOT_FOUND');
      }
    } catch {
      // Do not send private SQLite errors to the Worker log.
      return fail(503, 'TALLY_UNAVAILABLE', 'Try again shortly.', 30);
    }
  }

  async alarm(): Promise<void> {
    try {
      await this.settle();
    } catch {
      // The changes stay here. The owner hears about it, and the next try is as far away as a normal wait.
      console.error('usage totals', 'slice failed');
      await signal(this.env, { database: 1 }, Date.now()).catch(() => undefined);
      await this.ctx.storage.setAlarm(Date.now() + WAIT_MS);
    }
  }

  private async add(account: string, changes: NumberedChange[]): Promise<void> {
    const { storage } = this.ctx;
    const { sql } = storage;
    if (!this.through()) await this.askDatabase();
    const { before, after } = storage.transactionSync(() => {
      const seen = sql.exec<{ seq: number }>('SELECT seq FROM seen WHERE account=?', account).toArray()[0]?.seq ?? 0;
      const fresh = changes.filter(([seq]) => seq > seen);
      const through = this.through()!.through;
      // Numbers only grow, also after everything here has gone to D1
      const last = Math.max(through, this.last());
      for (const [i, [, groups, person]] of fresh.entries())
        sql.exec(
          'INSERT INTO waiting VALUES(?,?)',
          last + 1 + i,
          JSON.stringify([account, groups, person] satisfies Waiting)
        );
      if (fresh.length) sql.exec('INSERT OR REPLACE INTO seen VALUES(?,?)', account, fresh.at(-1)![0]);
      return { before: last - through, after: last + fresh.length - through };
    });
    // Every FULL changes wake it at once. While D1 refuses them, that is still one try for that many phones.
    if (Math.floor(after / FULL) > Math.floor(before / FULL)) await storage.setAlarm(Date.now());
    else if (after && (await storage.getAlarm()) === null) await storage.setAlarm(Date.now() + WAIT_MS);
  }

  /** The number of the last change waiting here, 0 with none */
  private last(): number {
    return this.ctx.storage.sql.exec<{ id: number }>('SELECT coalesce(max(id),0) AS id FROM waiting').one().id;
  }

  /** The last change D1 is known to have, unless this object is new */
  private through() {
    return this.ctx.storage.sql.exec<{ through: number }>('SELECT through FROM settled').toArray()[0];
  }

  /** D1's own row is the truth: a transaction whose answer was lost may have been applied. */
  private async askDatabase(): Promise<number> {
    const row = await this.env.DB.prepare('SELECT through FROM usage_settled').first<{ through: number }>();
    this.settled(row!.through);
    return row!.through;
  }

  private settled(through: number): void {
    const { storage } = this.ctx;
    storage.transactionSync(() => {
      storage.sql.exec('INSERT OR REPLACE INTO settled VALUES(1,?)', through);
      storage.sql.exec('DELETE FROM waiting WHERE id<=?', through);
    });
  }

  private settle(): Promise<void> {
    this.settling ??= this.settleAll().finally(() => {
      this.settling = null;
    });
    return this.settling;
  }

  private async settleAll(): Promise<void> {
    // What arrives from now on has its own turn, so this ends however many phones are reporting
    const until = this.last();
    let from = this.through()?.through ?? 0;
    while (from < until) {
      const slice = this.slice(from);
      if (await applySlice(this.env.DB, from, slice)) {
        this.settled(slice.to);
        from = slice.to;
        continue;
      }
      // Further when an answer was lost, and behind when the database was restored to an earlier moment
      const reached = await this.askDatabase();
      if (reached === from) throw new Error('D1 refused the slice that comes next');
      from = reached;
    }
  }

  /** The next changes in order, added up: every group once and every person as they are after the last of them */
  private slice(from: number): Slice {
    const changes = new Changes();
    const people = new Map<string, PersonDays>();
    let to = from;
    let chars = 0;
    for (const { id, change } of this.ctx.storage.sql.exec<{ id: number; change: string }>(
      'SELECT id,change FROM waiting WHERE id>? ORDER BY id LIMIT ?',
      from,
      FULL
    )) {
      chars += change.length;
      if (to > from && chars > SLICE_CHARS) break;
      const [account, groups, person] = JSON.parse(change) as Waiting;
      for (const [kind, day, amounts] of groups) changes.add(kind, day, Object.entries(amounts));
      people.set(account, person);
      to = id;
    }
    return { to, groups: changes.list(), people: [...people].map(([account, person]) => [account, ...person]) };
  }
}

interface Slice {
  to: number;
  groups: GroupChange[];
  people: [account: string, ...PersonDays][];
}

const PEOPLE = `WITH person AS (
  SELECT m.joined,m.eligible,m.studied AS was,m.uploaded AS sent,
    json_extract(p.value,'$[2]') AS studied,json_extract(p.value,'$[3]') AS uploaded
  FROM json_each(?) p JOIN usage_members m ON m.user_id=json_extract(p.value,'$[0]')
  WHERE EXISTS(SELECT 1 FROM usage_settled WHERE applying=1)
)`;
const later = (days: number) => `(studied>=date(joined,'+${days} days'))-(was>=date(joined,'+${days} days'))`;

/**
 * Adds one slice to D1 in one transaction. False when D1 is not where the slice starts, and then nothing changed: every
 * statement after the first applies only once that one has found its place.
 */
async function applySlice(db: D1Database, from: number, { to, groups, people }: Slice): Promise<boolean> {
  const persons = JSON.stringify(people);
  const results = await db.batch([
    db.prepare('UPDATE usage_settled SET applying=1 WHERE through=?').bind(from),
    db
      .prepare(
        `INSERT INTO count_changes
  SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),1 FROM json_each(?)
  WHERE EXISTS(SELECT 1 FROM usage_settled WHERE applying=1)`
      )
      .bind(JSON.stringify(groups)),
    // Admin's people groups: how many studied last, and shared last, on each day
    db
      .prepare(
        `INSERT INTO count_changes ${PEOPLE},
  moved(kind,day,n) AS (
    SELECT 'active',was,-1 FROM person WHERE was<>studied UNION ALL SELECT 'active',studied,1 FROM person WHERE was<>studied
    UNION ALL SELECT 'sharing',sent,-1 FROM person WHERE sent<>uploaded
    UNION ALL SELECT 'sharing',uploaded,1 FROM person WHERE sent<>uploaded
  )
  SELECT kind,day,json_object('n',sum(n)),1 FROM moved WHERE day<>'' GROUP BY kind,day HAVING sum(n)<>0`
      )
      .bind(persons),
    // And how many of each sign-up day came back 1, 7 and 30 days later
    db
      .prepare(
        `INSERT INTO count_changes ${PEOPLE},
  back AS (
    SELECT joined,sum((studied<>'')-(was<>'')) AS n,sum(${later(1)}) AS n1,sum(${later(7)}) AS n7,sum(${later(30)}) AS n30
    FROM person WHERE eligible AND was<>studied GROUP BY joined
  )
  SELECT 'signup',joined,json_object('reporting',n,'1',n1,'7',n7,'30',n30),1 FROM back WHERE (n,n1,n7,n30)<>(0,0,0,0)`
      )
      .bind(persons),
    db
      .prepare(
        `UPDATE usage_members SET days=p.days,studied=p.studied,uploaded=p.uploaded FROM (
  SELECT json_extract(value,'$[0]') AS id,json_extract(value,'$[1]') AS days,
    json_extract(value,'$[2]') AS studied,json_extract(value,'$[3]') AS uploaded FROM json_each(?)
) p WHERE user_id=p.id AND EXISTS(SELECT 1 FROM usage_settled WHERE applying=1)`
      )
      .bind(persons),
    db.prepare('UPDATE usage_settled SET through=?,applying=0 WHERE applying=1').bind(to)
  ]);
  return results.at(-1)!.meta.changes > 0;
}
