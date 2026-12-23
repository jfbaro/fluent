/**
 * Fault reports (decision 0481): what one fault looked like, kept seven days for Admin › Health.
 *
 *   POST /api/v1/fault-reports            a phone sends the first of each fault of a day, at most 5 a request
 *   GET  /api/v1/admin/fault-reports      the newest reports of one fault, with who met it
 *   GET  /api/v1/admin/source-maps/<file> the private source map of one learner script (decision 0484)
 *
 * Every field is checked again here with the phone's own code (shared/fault-reports.ts), and the message is cleaned
 * again. The server keeps at most FAULT_REPORT_SAMPLES of one fault a day, and every report sent with Report an issue.
 * The daily cleanup deletes them after FAULT_REPORT_DAYS (cleanup.ts).
 */
import {
  checkContext,
  checkReport,
  FAULT_REPORT_DAYS,
  FAULT_REPORT_MAX_BYTES,
  FAULT_REPORT_SAMPLES,
  FAULT_REPORTS_PER_UPLOAD,
  type FaultReport
} from '@fluent/shared/fault-reports';
import type { FaultExample } from '@fluent/shared/api';
import { SOURCE_MAP_SCRIPT, sourceMapKey } from '@fluent/shared/release';
import { DAY_MS, utcDay } from '@fluent/shared/time';
import { FAULT_KINDS, FAULT_NAME_RE, FAULT_WHERE_RE } from '@fluent/shared/usage';
import { browserAndSystem } from '@fluent/shared/user-agent';
import type { Env } from '../env.ts';
import { HttpError, IMMUTABLE_PRIVATE, json, notFound, readJson } from '../http.ts';
import { backgroundLoad } from '../operations/high-load.ts';
import { signal } from '../operations/alerts.ts';
import { recentSettings } from '../operations/settings.ts';
import { requireUser } from '../sign-in/auth.ts';
import { exceededLimit } from '../sign-in/protection.ts';
import { comeBackLater } from './usage-upload.ts';

/** D1 refuses work it has no room to queue with an error that says it is overloaded */
export const overloaded = (error: unknown) => /overloaded/i.test(String((error as Error | null)?.message ?? error));

/** Requests one person may send a day: 20 faults a day in fours, and the same again with Report an issue */
const UPLOADS_A_DAY = 30;

export async function receiveFaultReports(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
  // Like statistics, reports wait while Fluent is busy (decision 0480)
  if (ctx && backgroundLoad(env, ctx)) throw comeBackLater();
  const user = await requireUser(request, env);
  const limited = await exceededLimit(env, [{ bucket: `faults:${user.id}`, max: UPLOADS_A_DAY, windowMs: DAY_MS }]);
  if (limited) throw new HttpError(429, 'RATE_LIMITED', 'Too many fault reports today.', limited.retryAfter);
  const body = await readJson<{ accountId?: unknown; context?: unknown; reports?: unknown }>(
    request,
    FAULT_REPORT_MAX_BYTES
  );
  if (body.accountId !== user.id)
    throw new HttpError(409, 'ACCOUNT_MISMATCH', 'These reports belong to another account.');
  if (!Array.isArray(body.reports) || !body.reports.length || body.reports.length > FAULT_REPORTS_PER_UPLOAD)
    throw new HttpError(400, 'INVALID_REPORTS');
  // The owner's switch for fault details (decision 0116): off, nothing is kept
  if (!(await recentSettings(env)).diagnostics) return json({ accepted: 0 });

  const now = Date.now();
  const context = checkContext(body.context);
  const where = browserAndSystem(request.headers.get('User-Agent') ?? '', context.platform);
  const statements: D1PreparedStatement[] = [];
  for (const raw of body.reports) {
    const report = checkReport(raw, now - FAULT_REPORT_DAYS * DAY_MS, now + DAY_MS);
    if (!report) continue;
    statements.push(keepReport(env.DB, user.id, report, { ...context, ...where }, now));
  }
  if (statements.length)
    await env.DB.batch(statements).catch((error: unknown) => {
      if (!overloaded(error)) throw error;
      ctx?.waitUntil?.(signal(env, { database: 1 }, Date.now()).catch(() => undefined));
      throw comeBackLater();
    });
  return json({ accepted: statements.length });
}

/**
 * Keeps one report: one row a person, day and fault, at most FAULT_REPORT_SAMPLES of one fault a day unless sent with
 * Report an issue, which also marks a row already kept
 */
export function keepReport(
  db: D1Database,
  userId: string,
  report: FaultReport,
  context: FaultExample['context'],
  now: number
): D1PreparedStatement {
  const { kind, name, where, generation, at, message, frames, trail, reported } = report;
  return db
    .prepare(
      `INSERT INTO fault_reports (user_id,day,received_at,happened_at,kind,name,place,generation,reported,report)
       SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,?10
       WHERE ?9=1 OR (SELECT count(*) FROM fault_reports WHERE kind=?5 AND name=?6 AND place=?7 AND day=?2)<?11
       ON CONFLICT (user_id,day,kind,name,place,generation) DO UPDATE SET reported=1 WHERE excluded.reported=1`
    )
    .bind(
      userId,
      utcDay(at),
      now,
      at,
      kind,
      name,
      where,
      generation,
      reported ? 1 : 0,
      JSON.stringify({ message, frames, trail, context }),
      FAULT_REPORT_SAMPLES
    );
}

/** The newest reports of the fault Health names in `url` (kind, name, where), over the last FAULT_REPORT_DAYS */
export async function faultExamples(env: Env, url: URL): Promise<Response> {
  const kind = url.searchParams.get('kind') ?? '';
  const name = url.searchParams.get('name') ?? '';
  const place = url.searchParams.get('where') ?? '';
  if (
    !(FAULT_KINDS as readonly string[]).includes(kind) ||
    (name && !FAULT_NAME_RE.test(name)) ||
    (place && !FAULT_WHERE_RE.test(place))
  )
    throw new HttpError(400, 'INVALID_FAULT');
  const { results } = await env.DB.prepare(
    `SELECT r.happened_at AS at,u.email,r.generation,r.reported,r.report FROM fault_reports r JOIN users u ON u.id=r.user_id
     WHERE r.kind=? AND r.name=? AND r.place=? AND r.day>=? ORDER BY r.day DESC,r.happened_at DESC LIMIT ?`
  )
    .bind(kind, name, place, utcDay(Date.now() - (FAULT_REPORT_DAYS - 1) * DAY_MS), FAULT_REPORT_SAMPLES)
    .all<{ at: number; email: string; generation: number; reported: number; report: string }>();
  const examples: FaultExample[] = results.map(({ report, reported, ...row }) => ({
    ...row,
    reported: reported === 1,
    ...(JSON.parse(report) as Pick<FaultExample, 'message' | 'frames' | 'trail' | 'context'>)
  }));
  return json({ examples });
}

/**
 * The source map of a learner script, for Admin to show a stack as source code (decision 0484). One R2 read. The first
 * map published for a script is kept, so it never changes and the admin's browser may keep it.
 */
export async function sourceMap(env: Env, script: string): Promise<Response> {
  if (!SOURCE_MAP_SCRIPT.test(script)) throw new HttpError(400, 'INVALID_SCRIPT');
  const map = await env.OBJECTS.get(sourceMapKey(script));
  if (!map) return notFound();
  return new Response(map.body, {
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': IMMUTABLE_PRIVATE,
      'X-Content-Type-Options': 'nosniff'
    }
  });
}
