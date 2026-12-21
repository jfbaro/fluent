/**
 * Usage statistics (docs/decisions/0011-usage-statistics.md).
 *
 *   POST /api/v1/usage                 a learner device uploads its daily summaries
 *   GET  /api/v1/admin/usage?days=30   aggregate report for the admin console
 *   GET  /api/v1/admin/usage/export    raw daily summaries as JSON, for deeper analysis
 *
 * Each (user, install, day) keeps only its highest revision, so retries and repeated uploads of a
 * day that is still growing are harmless. Faults (decision 0116) arrive inside the days and are read by health.ts;
 * while the owner has their details switched off, they are dropped here and the answer tells phones to stop. The
 * browser and system each day names are read here from the upload's User-Agent header.
 */
import {
  USAGE_BUSY_RETRY_S,
  USAGE_KEEP_UNSENT_DAYS,
  USAGE_MAX_BODY_BYTES,
  USAGE_MAX_DAYS_PER_UPLOAD,
  sanitizeDay,
  type UsageDay,
  type UsageUploadResult
} from '@fluent/shared/usage';
import type { UsageReport } from '@fluent/shared/api';
import { type Total } from './usage-totals.ts';
import type { Env } from '../env.ts';
import { requireUser } from '../sign-in/auth.ts';
import { exceededLimit } from '../sign-in/protection.ts';
import { HttpError, json, jsonText, readJson } from '../http.ts';
import { adminCounts } from './admin-analytics.ts';
import { usageCounts, stoppedLearners, learnerPage, LEARNER_PAGE } from './usage-counts.ts';
import { DAY_MS, utcDay } from '@fluent/shared/time';
import { browserAndSystem } from '@fluent/shared/user-agent';
import { backgroundLoad } from '../operations/high-load.ts';
import { signal } from '../operations/alerts.ts';

const INSTALL_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const REPORT_DAYS = [7, 30, 90];

/** The owner's switch for fault details (decision 0116): on unless switched off in the admin */
export async function diagnosticsOn(env: Env): Promise<boolean> {
  const row = await env.DB.prepare(`SELECT value FROM app_settings WHERE key = 'diagnostics'`).first<{
    value: string;
  }>();
  return row?.value !== 'off';
}

/**
 * Asks a phone to send its statistics later, after a time drawn in USAGE_BUSY_RETRY_S (decision 0480). Statistics are
 * what can wait best, so they are the first to wait when Fluent is under high load or the database is overloaded.
 */
export function comeBackLater(random = Math.random()): HttpError {
  const [least, most] = USAGE_BUSY_RETRY_S;
  const seconds = Math.round(least + (most - least) * random);
  return new HttpError(503, 'BUSY', 'Statistics wait while Fluent is busy.', seconds);
}

/** D1 refuses work it has no room to queue with an error that says it is overloaded */
export const overloaded = (error: unknown) => /overloaded/i.test(String((error as Error | null)?.message ?? error));

export async function receiveUsage(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
  // Before the session and the database are read, so a busy site spends nothing on statistics
  if (ctx && backgroundLoad(env, ctx)) throw comeBackLater();
  const user = await requireUser(request, env);
  const limited = await exceededLimit(env, [{ bucket: `usage:${user.id}`, max: 48, windowMs: DAY_MS }]);
  if (limited) throw new HttpError(429, 'RATE_LIMITED', 'Too many uploads today.', limited.retryAfter);
  const body = await readJson<{ accountId?: unknown; installId?: unknown; days?: unknown }>(
    request,
    USAGE_MAX_BODY_BYTES
  );
  if (body.accountId !== user.id)
    throw new HttpError(409, 'ACCOUNT_MISMATCH', 'These statistics belong to another account.');
  if (typeof body.installId !== 'string' || !INSTALL_RE.test(body.installId))
    throw new HttpError(400, 'INVALID_INSTALL');
  if (!Array.isArray(body.days) || !body.days.length || body.days.length > USAGE_MAX_DAYS_PER_UPLOAD)
    throw new HttpError(400, 'INVALID_DAYS');

  const now = Date.now();
  const diagnostics = await diagnosticsOn(env);
  // The browser and system come from the upload's own header (decision 0116), so no phone carries a parser for them
  const agent = request.headers.get('User-Agent') ?? '';
  // Days are UTC days (decision 0015). Device clocks drift; a day more than one day ahead of the server, or older
  // than the device keeps, is refused.
  const latest = utcDay(now + DAY_MS);
  const earliest = utcDay(now - USAGE_KEEP_UNSENT_DAYS * DAY_MS);
  const accepted: UsageUploadResult['accepted'] = [];
  const statements: D1PreparedStatement[] = [];
  for (const entry of body.days as { day?: unknown; revision?: unknown; data?: unknown }[]) {
    const data = sanitizeDay(entry?.data);
    const revision = entry?.revision;
    if (!data || data.day !== entry.day || typeof revision !== 'number' || !Number.isInteger(revision) || revision < 1)
      continue;
    if (!diagnostics) delete data.faults;
    const { browser, os } = browserAndSystem(agent, data.context.platform);
    data.context.browser = browser;
    data.context.os = os;
    if (data.day > latest || data.day < earliest) {
      accepted.push({ day: data.day, revision }); // acknowledged so the device stops resending it
      continue;
    }
    statements.push(
      env.DB.prepare(
        `INSERT INTO usage_days (user_id, install_id, day, revision, received_at, data) SELECT ?1,?2,?3,?4,?5,?6 WHERE NOT EXISTS (SELECT 1 FROM usage_totals WHERE day=?3)
         ON CONFLICT (user_id, install_id, day) DO UPDATE SET revision = excluded.revision, received_at = excluded.received_at, data = excluded.data
         WHERE excluded.revision > usage_days.revision`
      ).bind(user.id, body.installId, data.day, revision, now, JSON.stringify(data))
    );
    accepted.push({ day: data.day, revision });
  }
  if (statements.length)
    await env.DB.batch(statements).catch((error: unknown) => {
      if (!overloaded(error)) throw error;
      // The owner still hears that the database was overloaded (decision 0155)
      ctx?.waitUntil?.(signal(env, { database: 1 }, Date.now()).catch(() => undefined));
      throw comeBackLater();
    });
  return json({ accepted, diagnostics } satisfies UsageUploadResult);
}

export interface Row {
  email: string;
  install_id: string;
  day: string;
  received_at: number;
  data: string;
}

export function periodOf(url: URL): { days: number; from: string } {
  const asked = Number(url.searchParams.get('days'));
  const days = REPORT_DAYS.includes(asked) ? asked : 30;
  return { days, from: utcDay(Date.now() - (days - 1) * DAY_MS) };
}

const recentFrom = () => utcDay(Date.now() - (USAGE_KEEP_UNSENT_DAYS - 1) * DAY_MS);
function rawSince(env: Env, from: string) {
  return env.DB.prepare(
    `SELECT u.email,d.install_id,d.day,d.received_at,d.data
  FROM usage_days d JOIN users u ON u.id=d.user_id
  WHERE d.day>=? AND NOT EXISTS (SELECT 1 FROM usage_totals t WHERE t.day=d.day) ORDER BY d.day`
  ).bind(from);
}

/** One snapshot so a day cannot be counted twice or skipped during cleanup. */
export async function rowsSince(env: Env, from: string) {
  const [raw, archive] = await env.DB.batch([
    rawSince(env, from),
    env.DB.prepare('SELECT * FROM usage_totals WHERE day>=? ORDER BY day').bind(from)
  ]);
  return {
    rows: raw!.results as unknown as Row[],
    archive: archive!.results as unknown as Total[],
    recent: recentFrom()
  };
}

export function parse(row: Row): UsageDay | null {
  try {
    return sanitizeDay(JSON.parse(row.data));
  } catch {
    return null;
  }
}

/** Asking for names is separate from loading a large report. */
export async function usageLearners(env: Env, url: URL) {
  const { days, from } = periodOf(url);
  return json(
    await learnerPage(env.DB, days > USAGE_KEEP_UNSENT_DAYS ? recentFrom() : from, url.searchParams.get('before'))
  );
}

export async function usageReport(env: Env, url: URL): Promise<Response> {
  const { days, from } = periodOf(url);
  const now = Date.now();
  const recent = days > USAGE_KEEP_UNSENT_DAYS ? recentFrom() : from;
  const [groups, inactive, invitations] = await Promise.all([
    adminCounts(env, 'usage', from),
    stoppedLearners(env.DB, now),
    invitationCounts(env.DB, from, now)
  ]);
  const report = usageCounts(groups.rows, recent, from, now);
  // Never rank the entire audience before showing the numbers.
  const { learners, next } =
    report.sharing && report.sharing <= LEARNER_PAGE
      ? await learnerPage(env.DB, recent, null)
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

/** Rows in one page of the export. The raw JSON is copied, never parsed, so a page costs little CPU. */
export const EXPORT_PAGE = 1000;

/**
 * One page of the raw daily summaries, oldest day first (decision 0400). `after` is the `next` of the page before;
 * the admin joins the pages into one file. Each page reads at most EXPORT_PAGE rows through the day index.
 */
export async function usageExport(env: Env, url: URL): Promise<Response> {
  const days = Math.min(periodOf(url).days, USAGE_KEEP_UNSENT_DAYS);
  const from = utcDay(Date.now() - (days - 1) * DAY_MS);
  const [, afterDay = '', afterRow = '0'] =
    /^(\d{4}-\d{2}-\d{2})\.(\d{1,16})$/.exec(url.searchParams.get('after') ?? '') ?? [];
  const { results: rows } = await env.DB.prepare(
    `SELECT d.rowid AS position,u.email,d.install_id,d.day,d.received_at,d.data
  FROM usage_days d INDEXED BY usage_days_by_day JOIN users u ON u.id=d.user_id
  WHERE d.day>=?1 AND (d.day,d.rowid)>(?2,?3) AND NOT EXISTS (SELECT 1 FROM usage_totals t WHERE t.day=d.day)
  ORDER BY d.day,d.rowid LIMIT ?4`
  )
    .bind(from, afterDay, Number(afterRow), EXPORT_PAGE)
    .all<Row & { position: number }>();
  const last = rows.length === EXPORT_PAGE ? rows.at(-1) : undefined;
  // Each row's data was written as JSON by receiveUsage after sanitizeDay, so it is copied as it is.
  const body = rows
    .map(
      (r) =>
        `{"email":${JSON.stringify(r.email)},"installId":${JSON.stringify(r.install_id)},"day":${JSON.stringify(r.day)},"receivedAt":${r.received_at},"data":${r.data}}`
    )
    .join(',');
  const next = last ? JSON.stringify(`${last.day}.${last.position}`) : 'null';
  return jsonText(`{"from":${JSON.stringify(from)},"days":${days},"rows":[${body}],"next":${next}}`);
}
