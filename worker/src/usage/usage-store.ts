/**
 * An account's usage statistics in its own learner store (decision 0570): each phone's report of each day for 31 days,
 * and the changes those reports make to Admin's totals until the tally has them. Every function runs in the store's
 * SQLite database; the tables start with the store's version 6.
 */
import { ratingsIn, USAGE_KEEP_UNSENT_DAYS, type Platform } from '@fluent/shared/usage';
import type { UsageReport } from '@fluent/shared/api';
import { DAY_MS, HOUR_MS, utcDay } from '@fluent/shared/time';
import { HttpError } from '../http.ts';
import { Changes, dayCounts, healthCounts, phoneLabels, type GroupChange, type Report } from './report-counts.ts';

export const USAGE_TABLES = [
  `CREATE TABLE usage_days(install_id TEXT NOT NULL,day TEXT NOT NULL,revision INTEGER NOT NULL,received_at INTEGER NOT NULL,
    studied INTEGER NOT NULL,data TEXT NOT NULL,PRIMARY KEY(day,install_id)) WITHOUT ROWID`,
  // One row: the study days whose reports are gone, today's uploads, and the changes the tally has not confirmed
  `CREATE TABLE usage_state(singleton INTEGER PRIMARY KEY CHECK(singleton=1),account TEXT NOT NULL,older_days INTEGER NOT NULL,older_studied TEXT NOT NULL,
    window_start INTEGER NOT NULL,uploads INTEGER NOT NULL,seq INTEGER NOT NULL,changes TEXT NOT NULL)`
];

const UPLOADS_PER_DAY = 48;
/** A report is kept while a phone may still correct its day, and one day more */
const KEPT_MS = (USAGE_KEEP_UNSENT_DAYS + 1) * DAY_MS;
/** How long changes wait before the store offers them again on its own; the next upload does it sooner */
const OFFER_AGAIN_MS = HOUR_MS;

/** One phone's days, each part checked by `usageRequest` */
export interface CheckedUpload {
  installId: string;
  days: { day: string; revision: number; data: Report }[];
}
/** What `usage_members` keeps of a learner: study days ever, the latest one, and the latest day reported */
export type PersonDays = [days: number, studied: string, uploaded: string];
/** One upload's difference, numbered so the tally can tell a repeat */
export type NumberedChange = [seq: number, groups: GroupChange[], person: PersonDays];

type State = {
  account: string;
  older_days: number;
  older_studied: string;
  window_start: number;
  uploads: number;
  seq: number;
  changes: string;
};
export type StoredDay = {
  install_id: string;
  day: string;
  revision: number;
  received_at: number;
  data: string;
};

const stateOf = (sql: SqlStorage): State | undefined => sql.exec<State>('SELECT * FROM usage_state').toArray()[0];
const saveState = (sql: SqlStorage, s: State) =>
  sql.exec(
    'INSERT OR REPLACE INTO usage_state VALUES(1,?,?,?,?,?,?,?)',
    s.account,
    s.older_days,
    s.older_studied,
    s.window_start,
    s.uploads,
    s.seq,
    s.changes
  );

/** Whether this store holds the account's reports: true once they came from D1, or there were none (usage-move.ts) */
export const holdsUsage = (sql: SqlStorage): boolean => !!stateOf(sql);

export function keepDay(sql: SqlStorage, { install_id, day, revision, received_at, data }: StoredDay): void {
  const { counters } = JSON.parse(data) as Report;
  sql.exec(
    'INSERT OR REPLACE INTO usage_days(install_id,day,revision,received_at,studied,data) VALUES(?,?,?,?,?,?)',
    install_id,
    day,
    revision,
    received_at,
    Number((counters?.['session.count'] ?? 0) > 0),
    data
  );
}

const studyDays = (sql: SqlStorage, before = '9999') =>
  sql
    .exec<{ n: number; last: string }>(
      "SELECT count(DISTINCT day) AS n,coalesce(max(day),'') AS last FROM usage_days WHERE studied=1 AND day<?",
      before
    )
    .one();

/**
 * Starts the account's statistics here with the reports already kept (`keepDay`). `days` and `studied` are what D1
 * counted for the person, so study days whose reports are long gone still count; `uncounted` lists the reports D1 left
 * out of its phone totals.
 */
export function startUsage(
  sql: SqlStorage,
  account: string,
  { days, studied }: { days: number; studied: string },
  uncounted: Pick<StoredDay, 'day' | 'data'>[]
): void {
  const state: State = {
    account,
    older_days: Math.max(0, days - studyDays(sql).n),
    older_studied: studied,
    window_start: 0,
    uploads: 0,
    seq: 0,
    changes: '[]'
  };
  if (uncounted.length) {
    const changes = new Changes();
    for (const { day, data } of uncounted) changes.add('phone', day, phoneLabels(JSON.parse(data) as Report));
    note(sql, state, changes);
  }
  saveState(sql, state);
}

/** Adds one numbered change to those the tally has not confirmed */
function note(sql: SqlStorage, state: State, changes: Changes): void {
  const here = studyDays(sql);
  const { uploaded } = sql.exec<{ uploaded: string }>("SELECT coalesce(max(day),'') AS uploaded FROM usage_days").one();
  const person: PersonDays = [
    state.older_days + here.n,
    here.last > state.older_studied ? here.last : state.older_studied,
    uploaded
  ];
  const change: NumberedChange = [++state.seq, changes.list(), person];
  state.changes = JSON.stringify([...(JSON.parse(state.changes) as NumberedChange[]), change]);
}

/** Deletes reports kept long enough; their study days stay in the person's count, their numbers in Admin's totals */
function forgetOld(sql: SqlStorage, state: State, now: number): boolean {
  const cutoff = utcDay(now - KEPT_MS);
  const old = studyDays(sql, cutoff);
  state.older_days += old.n;
  if (old.last > state.older_studied) state.older_studied = old.last;
  return sql.exec('DELETE FROM usage_days WHERE day<? RETURNING day', cutoff).toArray().length > 0;
}

/**
 * Keeps an upload: the highest revision of each phone's day wins, so a repeat changes nothing. What the new reports
 * change in Admin's totals waits in the same transaction until the tally confirms it.
 */
export function keepUpload(sql: SqlStorage, { installId, days }: CheckedUpload, now: number): true {
  const state = stateOf(sql)!;
  if (state.window_start <= now - DAY_MS) Object.assign(state, { window_start: now, uploads: 0 });
  if (state.uploads >= UPLOADS_PER_DAY)
    throw new HttpError(
      429,
      'RATE_LIMITED',
      'Too many uploads today.',
      Math.max(1, Math.ceil((state.window_start + DAY_MS - now) / 1000))
    );
  state.uploads++;
  forgetOld(sql, state, now);

  const changes = new Changes();
  const count = (day: string, report: Report, sign: number) =>
    changes.add('day', day, dayCounts(report), sign).add('health', day, healthCounts(report), sign);
  // A phone's settings count once, on its latest day
  const latest = () =>
    sql
      .exec<StoredDay>('SELECT day,data FROM usage_days WHERE install_id=? ORDER BY day DESC LIMIT 1', installId)
      .toArray()[0];
  const label = (row: StoredDay | undefined, sign: number) =>
    row && changes.add('phone', row.day, phoneLabels(JSON.parse(row.data) as Report), sign);

  const before = latest();
  let kept = 0;
  for (const { day, revision, data } of days) {
    const old = sql
      .exec<StoredDay>('SELECT revision,data FROM usage_days WHERE day=? AND install_id=?', day, installId)
      .toArray()[0];
    if (old && old.revision >= revision) continue;
    if (old) count(day, JSON.parse(old.data) as Report, -1);
    else if (!sql.exec('SELECT 1 FROM usage_days WHERE day=? LIMIT 1', day).toArray().length)
      changes.add('day', day, [['learners', 1]]);
    count(day, data, 1);
    keepDay(sql, { install_id: installId, day, revision, received_at: now, data: JSON.stringify(data) });
    kept++;
  }
  if (kept) {
    label(before, -1);
    label(latest(), 1);
    note(sql, state, changes);
  }
  saveState(sql, state);
  return true;
}

/** What a store offers the tally: its account, its unconfirmed changes as JSON and the number of the last one */
export type Offer = { account: string; changes: string; through: number };

export function unconfirmed(sql: SqlStorage): Offer | null {
  const state = stateOf(sql);
  return state && state.changes !== '[]'
    ? { account: state.account, changes: state.changes, through: state.seq }
    : null;
}

/** The tally has every change through `seq` */
export function confirmed(sql: SqlStorage, seq: number): void {
  const state = stateOf(sql);
  if (!state) return;
  const left = (JSON.parse(state.changes) as NumberedChange[]).filter(([n]) => n > seq);
  sql.exec('UPDATE usage_state SET changes=?', JSON.stringify(left));
}

/** The store's alarm: reports that outlived their month go even when the phone never comes back */
export function forgetOldUsage(sql: SqlStorage, now: number): void {
  const state = stateOf(sql);
  if (state && forgetOld(sql, state, now)) saveState(sql, state);
}

/**
 * When the store must wake for its statistics: within the hour while a change waits, else the day after its oldest
 * report ends its month, at the time of day the report came, so stores do not all wake at midnight.
 */
export function nextUsageWake(sql: SqlStorage, now: number): number | null {
  if (unconfirmed(sql)) return now + OFFER_AGAIN_MS;
  const oldest = sql.exec<StoredDay>('SELECT day,received_at FROM usage_days ORDER BY day LIMIT 1').toArray()[0];
  if (!oldest) return null;
  return Date.parse(oldest.day) + KEPT_MS + DAY_MS + (oldest.received_at % DAY_MS);
}

/** The person's reports since a day, oldest first, for Admin › People and the export */
export function reportsSince(sql: SqlStorage, from: string): StoredDay[] {
  return sql
    .exec<StoredDay>(
      'SELECT install_id,day,revision,received_at,data FROM usage_days WHERE day>=? ORDER BY day,received_at,install_id',
      from
    )
    .toArray();
}

export type LearnerSummary = Omit<UsageReport['learners'][number], 'email'>;

/** The person's line in Admin › Usage › Learners: their reports since a day, added up */
export function learnerSummary(sql: SqlStorage, from: string): LearnerSummary {
  const installs = new Set<string>();
  const active = new Set<string>();
  const line = {
    sessions: 0,
    activeMs: 0,
    reviews: 0,
    platform: null as Platform | null,
    release: null as string | null,
    lastUploadAt: 0
  };
  for (const row of reportsSince(sql, from)) {
    const { counters = {}, context = {} } = JSON.parse(row.data) as Report;
    installs.add(row.install_id);
    if ((counters['session.count'] ?? 0) > 0) active.add(row.day);
    line.sessions += counters['session.count'] ?? 0;
    line.activeMs += counters['session.activeMs'] ?? 0;
    line.reviews += ratingsIn(counters);
    // The latest day that says it wins
    line.platform = context.platform ?? line.platform;
    line.release = context.release ?? line.release;
    line.lastUploadAt = Math.max(line.lastUploadAt, row.received_at);
  }
  return { installs: installs.size, activeDays: active.size, ...line };
}
