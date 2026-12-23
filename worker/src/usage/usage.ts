/**
 * Usage statistics for the admin (docs/decisions/0011-usage-statistics.md). Phones send them through usage-upload.ts.
 *
 *   GET  /api/v1/admin/usage?days=30   aggregate report for the admin console
 *   GET  /api/v1/admin/usage/learners  the people behind it, a page at a time
 *   GET  /api/v1/admin/usage/export    raw daily summaries as JSON, for deeper analysis
 *
 * The totals are in D1. The reports they come from are in each person's own store (decision 0570), so the two lists
 * of people choose a page in D1 and then ask those people's stores.
 */
import { USAGE_KEEP_UNSENT_DAYS } from '@fluent/shared/usage';
import type { UsageReport } from '@fluent/shared/api';
import type { Env } from '../env.ts';
import { json, jsonText } from '../http.ts';
import { adminCounts } from './admin-analytics.ts';
import { usageCounts, stoppedLearners, learnerPage, LEARNER_PAGE } from './usage-counts.ts';
import { DAY_MS, utcDay } from '@fluent/shared/time';
import { storedReports } from './person-usage.ts';
import { settleNow } from './usage-tally.ts';

const REPORT_DAYS = [7, 30, 90];

export function periodOf(url: URL): { days: number; from: string } {
  const asked = Number(url.searchParams.get('days'));
  const days = REPORT_DAYS.includes(asked) ? asked : 30;
  return { days, from: utcDay(Date.now() - (days - 1) * DAY_MS) };
}

const recentFrom = () => utcDay(Date.now() - (USAGE_KEEP_UNSENT_DAYS - 1) * DAY_MS);

/** Asking for names is separate from loading a large report. */
export async function usageLearners(env: Env, url: URL) {
  const { days, from } = periodOf(url);
  return json(
    await learnerPage(env, days > USAGE_KEEP_UNSENT_DAYS ? recentFrom() : from, url.searchParams.get('before'))
  );
}

export async function usageReport(env: Env, url: URL): Promise<Response> {
  const { days, from } = periodOf(url);
  const now = Date.now();
  const recent = days > USAGE_KEEP_UNSENT_DAYS ? recentFrom() : from;
  await settleNow(env);
  const [groups, inactive, invitations] = await Promise.all([
    adminCounts(env, 'usage', from),
    stoppedLearners(env.DB, now),
    invitationCounts(env.DB, from, now)
  ]);
  const report = usageCounts(groups.rows, recent, from, now);
  // Never rank the entire audience before showing the numbers.
  const { learners, next } =
    report.sharing && report.sharing <= LEARNER_PAGE
      ? await learnerPage(env, recent, null)
      : { learners: [], next: null };
  return json(
    {
      ...report,
      from,
      days,
      learners,
      learnersNext: next,
      invitationDays: invitations.results,
      stopped: inactive
    } satisfies UsageReport,
    200,
    { 'X-Fluent-Analytics': groups.source }
  );
}

function invitationCounts(db: D1Database, from: string, now: number) {
  // Sign-in events are aggregate counts. The expiry range is indexed and never walks members.
  return db
    .prepare(
      `SELECT day,
  sum(CASE WHEN event='invitation.created' THEN n ELSE 0 END) AS created,
  sum(CASE WHEN event='invitation.used' THEN n ELSE 0 END) AS used,
  sum(CASE WHEN event='expired' THEN n ELSE 0 END) AS expired,
  sum(CASE WHEN event='invitation.extraGiven' THEN n ELSE 0 END) AS earned
  FROM (SELECT day,event,count AS n FROM security_days WHERE day>=? AND event IN ('invitation.created','invitation.used','invitation.extraGiven')
   UNION ALL SELECT date(expires_at/1000,'unixepoch'),'expired',1 FROM invitations WHERE expires_at BETWEEN ? AND ? AND cancelled_at IS NULL AND seats_taken<seats)
  GROUP BY day ORDER BY day DESC`
    )
    .bind(from, Date.parse(from), now)
    .all<NonNullable<UsageReport['invitationDays']>[number]>();
}

/** People in one page of the export. The raw JSON is copied, never parsed, so a page costs little CPU. */
export const EXPORT_PAGE = 50;

/**
 * One page of the raw daily summaries: everyone who shared some, by account, each with their own days in order.
 * `after` is the `next` of the page before; the admin joins the pages into one file (decision 0400).
 */
export async function usageExport(env: Env, url: URL): Promise<Response> {
  const days = Math.min(periodOf(url).days, USAGE_KEEP_UNSENT_DAYS);
  const from = utcDay(Date.now() - (days - 1) * DAY_MS);
  await settleNow(env);
  const { results: people } = await env.DB.prepare(
    `SELECT m.user_id AS id,u.email FROM usage_members m JOIN users u ON u.id=m.user_id
  WHERE m.user_id>? AND m.uploaded>=? ORDER BY m.user_id LIMIT ?`
  )
    .bind(url.searchParams.get('after') ?? '', from, EXPORT_PAGE)
    .all<{ id: string; email: string }>();
  const reports = await Promise.all(people.map(({ id }) => storedReports(env, id, from)));
  // Each report's data was written as JSON by the store after sanitizeDay, so it is copied as it is.
  const rows = people.flatMap(({ email }, i) =>
    reports[i]!.map(
      (r) =>
        `{"email":${JSON.stringify(email)},"installId":${JSON.stringify(r.install_id)},"day":${JSON.stringify(r.day)},"receivedAt":${r.received_at},"data":${r.data}}`
    )
  );
  const next = people.length === EXPORT_PAGE ? JSON.stringify(people.at(-1)!.id) : 'null';
  return jsonText(`{"from":${JSON.stringify(from)},"days":${days},"rows":[${rows.join(',')}],"next":${next}}`);
}
