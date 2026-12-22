/**
 * Private issue reports (decisions 0462 and 0491): the message a learner chose to send, kept 13 months in its own
 * table and read by Admin › Health in pages along the time index, so a page costs the same for 100 reports or 50,000.
 */
import { ISSUE_MESSAGE_LIMIT, ISSUE_REPORT_MONTHS, type IssueReportsPage } from '@fluent/shared/api';
import { DAY_MS, monthsBefore } from '@fluent/shared/time';
import type { Env } from '../env.ts';
import { HttpError, json, readJson, str } from '../http.ts';
import { requireUser } from '../sign-in/auth.ts';
import { exceededLimit } from '../sign-in/protection.ts';
import { cursorOf, pageOf } from '../admin/admin-pages.ts';
import { issueKey } from './issue-attempts.ts';

/** Reports in one page of Health */
export const REPORT_PAGE = 50;

export async function receiveReport(request: Request, env: Env): Promise<Response> {
  const user = await requireUser(request, env);
  const body = await readJson(request);
  if (body.accountId !== user.id) throw new HttpError(409, 'ACCOUNT_MISMATCH');
  const id = issueKey(body.id);
  const message = str(body.message, ISSUE_MESSAGE_LIMIT);
  if (!message) throw new HttpError(400, 'INVALID_REPORT');
  // A lost reply can be retried even after reaching the limit. Never change another report.
  const stored = async () => {
    const row = await env.DB.prepare('SELECT user_id, message FROM issue_reports WHERE id=?')
      .bind(id)
      .first<{ user_id: string; message: string }>();
    if (row && (row.user_id !== user.id || row.message !== message)) throw new HttpError(409, 'REPORT_CONFLICT');
    return !!row;
  };
  if (!(await stored())) {
    const limited = await exceededLimit(env, [{ bucket: `report:${user.id}`, max: 5, windowMs: DAY_MS }]);
    if (limited) throw new HttpError(429, 'RATE_LIMITED', 'Try again later.', limited.retryAfter);
    const result = await env.DB.prepare(
      'INSERT INTO issue_reports (id,user_id,received_at,message) VALUES (?,?,?,?) ON CONFLICT(id) DO NOTHING'
    )
      .bind(id, user.id, Date.now(), message)
      .run();
    if (!result.meta.changes && !(await stored())) throw new HttpError(409, 'REPORT_CONFLICT');
  }
  return json({ accepted: true });
}

/** One page of the kept reports, newest first. `before` is the `next` of the page before. */
export async function reportsPage(env: Env, before: string | null, now = Date.now()): Promise<IssueReportsPage> {
  const [at, row] = cursorOf(before, [Number.MAX_SAFE_INTEGER, String(Number.MAX_SAFE_INTEGER)]);
  const { results } = await env.DB.prepare(
    `SELECT r.rowid AS row, r.received_at AS at, u.email, r.message
     FROM issue_reports r INDEXED BY issue_reports_by_received_at JOIN users u ON r.user_id=u.id
     WHERE (r.received_at, r.rowid) < (?, ?) AND r.received_at >= ?
     ORDER BY r.received_at DESC, r.rowid DESC LIMIT ?`
  )
    .bind(at, Number(row), monthsBefore(now, ISSUE_REPORT_MONTHS), REPORT_PAGE + 1)
    .all<{ row: number; at: number; email: string; message: string }>();
  const { items, next } = pageOf(results, REPORT_PAGE, (r) => [r.at, String(r.row)]);
  return { reports: items.map(({ at, email, message }) => ({ at, email, message })), next };
}
