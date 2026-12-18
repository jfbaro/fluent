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
  USAGE_KEEP_UNSENT_DAYS,
  HISTOGRAM_NAMES,
  USAGE_MAX_BODY_BYTES,
  USAGE_MAX_DAYS_PER_UPLOAD,
  emptyDay,
  mergeDay,
  quantile,
  ratingsIn,
  sanitizeDay,
  type Platform,
  type UsageDay,
  type UsageUploadResult
} from '@fluent/shared/usage';
import type { PlanReach, UsageReport, UsageSummary } from '@fluent/shared/api';
import { plansOf, platformsOf, type Total } from './usage-totals.ts';
import type { Env } from './env.ts';
import { requireUser } from './auth.ts';
import { exceededLimit } from './protection.ts';
import { HttpError, json, readJson } from './http.ts';
import { cohorts, stopped, type LearnerActivity } from './retention.ts';
import { DAY_MS, utcDay } from '@fluent/shared/time';
import { browserAndSystem } from '@fluent/shared/user-agent';

const INSTALL_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const REPORT_DAYS = [7, 30, 90];

/** The owner's switch for fault details (decision 0116): on unless switched off in the admin */
export async function diagnosticsOn(env: Env): Promise<boolean> {
  const row = await env.DB.prepare(`SELECT value FROM app_settings WHERE key = 'diagnostics'`).first<{
    value: string;
  }>();
  return row?.value !== 'off';
}

export async function receiveUsage(request: Request, env: Env): Promise<Response> {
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
  if (statements.length) await env.DB.batch(statements);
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

function summary(day: UsageDay): UsageSummary {
  const timings = {} as UsageSummary['timings'];
  for (const name of HISTOGRAM_NAMES) {
    const counts = day.timings[name];
    timings[name] = { counts: counts ?? null, p50: quantile(name, counts, 0.5), p90: quantile(name, counts, 0.9) };
  }
  return { counters: day.counters, timings };
}

const reviews = (d: UsageDay) => ratingsIn(d.counters);

/** How far one phone's daily plan got on a day (decision 0066), or null when the day has no plan to count */
export function planReach(day: UsageDay): PlanReach | null {
  const { planDone = 0, planTotal } = day.context;
  if (!planTotal) return null;
  if ((day.counters['study.done'] ?? 0) > 0 || planDone >= planTotal) return 'finished';
  const share = planDone / planTotal;
  return share >= 0.75 ? 'most' : share >= 0.5 ? 'half' : share > 0 ? 'some' : 'none';
}

/**
 * Every learner who signed up (administrators and invitations never accepted are left out), with the days their
 * phones reported a session, all time (decision 0066)
 */
async function learnerActivity(env: Env): Promise<LearnerActivity[]> {
  const { results: users } = await env.DB.prepare(
    `SELECT u.id,u.email,u.status,u.created_at,u.last_seen_at,
   r.last_day,r.days,r.day1,r.day7,r.day30,
   (SELECT json_group_array(DISTINCT d.day) FROM usage_days d WHERE d.user_id=u.id
   AND NOT EXISTS(SELECT 1 FROM usage_totals t WHERE t.day=d.day)
   AND json_extract(d.data,'$.counters."session.count"')>0) AS recent
   FROM users u LEFT JOIN usage_returns r ON r.user_id=u.id
   WHERE u.role='learner' AND u.status!='invited'`
  ).all<{
    id: string;
    email: string;
    status: string;
    created_at: number;
    last_seen_at: number | null;
    last_day: string | null;
    days: number | null;
    day1: string | null;
    day7: string | null;
    day30: string | null;
    recent: string;
  }>();
  return users.map((u) => {
    const recent = JSON.parse(u.recent) as string[];
    const dates = new Set([u.last_day, u.day1, u.day7, u.day30].filter((d): d is string => !!d));
    return {
      email: u.email,
      createdAt: u.created_at,
      lastSeenAt: u.last_seen_at,
      blocked: u.status === 'blocked',
      studyDays: [...dates, ...recent],
      studyCount: (u.days ?? 0) + recent.length
    };
  });
}

export async function usageReport(env: Env, url: URL): Promise<Response> {
  const { days, from } = periodOf(url);
  const [{ rows, archive, recent }, activity] = await Promise.all([rowsSince(env, from), learnerActivity(env)]);
  const now = Date.now();
  const totals = emptyDay(from);
  const plans: Record<PlanReach, number> = { finished: 0, most: 0, half: 0, some: 0, none: 0 };
  const platforms = new Map<Platform, UsageDay>();
  const daily = new Map<string, { learners: Set<string>; sessions: number; activeMs: number; reviews: number }>();
  const learners = new Map<
    string,
    { installs: Set<string>; days: Set<string>; data: UsageDay; lastUploadAt: number }
  >();
  const latestByInstall = new Map<string, UsageDay>();

  for (const row of rows) {
    const data = parse(row);
    if (!data) continue;
    mergeDay(totals, data);
    const reach = planReach(data);
    if (reach) plans[reach]++;
    const platform = data.context.platform ?? 'other';
    mergeDay(platforms.get(platform) ?? platforms.set(platform, emptyDay(from)).get(platform)!, data);

    const d =
      daily.get(row.day) ??
      daily.set(row.day, { learners: new Set(), sessions: 0, activeMs: 0, reviews: 0 }).get(row.day)!;
    d.learners.add(row.email);
    d.sessions += data.counters['session.count'] ?? 0;
    d.activeMs += data.counters['session.activeMs'] ?? 0;
    d.reviews += reviews(data);

    if (row.day < recent) continue;
    const l =
      learners.get(row.email) ??
      learners
        .set(row.email, { installs: new Set(), days: new Set(), data: emptyDay(from), lastUploadAt: 0 })
        .get(row.email)!;
    l.installs.add(row.install_id);
    if ((data.counters['session.count'] ?? 0) > 0) l.days.add(row.day);
    mergeDay(l.data, data);
    l.lastUploadAt = Math.max(l.lastUploadAt, row.received_at);
    latestByInstall.set(row.install_id, data); // rows are ordered by day, so the last one wins
  }

  const older = archive.map((row) => {
    const sum = emptyDay(row.day);
    for (const [key, part] of platformsOf(row)) {
      mergeDay(sum, part);
      mergeDay(platforms.get(key) ?? platforms.set(key, emptyDay(from)).get(key)!, part);
    }
    mergeDay(totals, sum);
    for (const [key, count] of plansOf(row)) plans[key] += count;
    return {
      day: row.day,
      learners: row.learners,
      sessions: sum.counters['session.count'] ?? 0,
      activeMs: sum.counters['session.activeMs'] ?? 0,
      reviews: reviews(sum)
    };
  });
  const tally = (pick: (d: UsageDay) => string | undefined) => {
    const out = new Map<string, number>();
    for (const d of latestByInstall.values()) {
      const key = pick(d) ?? 'unknown';
      out.set(key, (out.get(key) ?? 0) + 1);
    }
    return [...out].map(([value, installs]) => ({ value, installs })).sort((a, b) => b.installs - a.installs);
  };

  // Sign-in events are aggregate counts. The expiry range is indexed and never walks members.
  const invitationDays = await env.DB.prepare(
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
  const report: UsageReport = {
    invitationDays: invitationDays.results,
    days,
    from,
    installs: latestByInstall.size,
    totals: summary(totals),
    platforms: Object.fromEntries([...platforms].map(([p, d]) => [p, summary(d)])) as UsageReport['platforms'],
    daily: older
      .concat(
        [...daily].map(([day, d]) => ({
          day,
          learners: d.learners.size,
          sessions: d.sessions,
          activeMs: d.activeMs,
          reviews: d.reviews
        }))
      )
      .sort((a, b) => a.day.localeCompare(b.day)),
    learners: [...learners]
      .map(([email, l]) => ({
        email,
        installs: l.installs.size,
        activeDays: l.days.size,
        sessions: l.data.counters['session.count'] ?? 0,
        activeMs: l.data.counters['session.activeMs'] ?? 0,
        reviews: reviews(l.data),
        platform: l.data.context.platform ?? null,
        release: l.data.context.release ?? null,
        lastUploadAt: l.lastUploadAt
      }))
      .sort((a, b) => b.reviews - a.reviews),
    releases: tally((d) => d.context.release),
    gestures: tally((d) => d.context.gestures),
    explanations: tally((d) => d.context.explanations),
    standalone: tally((d) =>
      d.context.standalone === undefined ? undefined : d.context.standalone ? 'installed' : 'browser tab'
    ),
    plans,
    cohorts: cohorts(activity, now),
    stopped: stopped(activity, now)
  };
  return json(report);
}

export async function usageExport(env: Env, url: URL): Promise<Response> {
  const days = Math.min(periodOf(url).days, USAGE_KEEP_UNSENT_DAYS);
  const from = utcDay(Date.now() - (days - 1) * DAY_MS);
  const { results: rows } = await rawSince(env, from).all<Row>();
  const out = rows.map((r) => ({
    email: r.email,
    installId: r.install_id,
    day: r.day,
    receivedAt: r.received_at,
    data: parse(r)
  }));
  return json(out, 200, { 'Content-Disposition': `attachment; filename="fluent-usage-${from}-${days}d.json"` });
}
