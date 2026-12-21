/** Private messages in Health. A message and an automatic tap never share a key (0462). */
import { ISSUE_MESSAGE_LIMIT, type IssueReport } from '@fluent/shared/api';
import { DAY_MS, monthsBefore } from '@fluent/shared/time';
import type { Env } from '../env.ts';
import { HttpError, json, readJson, str } from '../http.ts';
import { requireUser } from '../sign-in/auth.ts';
import { exceededLimit } from '../sign-in/protection.ts';
import { issueKey } from './issue-attempts.ts';

export async function receiveReport(request: Request, env: Env): Promise<Response> {
  const user = await requireUser(request, env);
  const body = await readJson(request);
  if (body.accountId !== user.id) throw new HttpError(409, 'ACCOUNT_MISMATCH');
  const id = 'report:' + issueKey(body.id);
  const message = str(body.message, ISSUE_MESSAGE_LIMIT);
  if (!message) throw new HttpError(400, 'INVALID_REPORT');
  const data = JSON.stringify({ message });
  // A lost reply can be retried even after reaching the limit. Never change another report.
  const stored = async () => {
    const row = await env.DB.prepare('SELECT user_id, details FROM issue_attempts WHERE id=?')
      .bind(id)
      .first<{ user_id: string; details: string }>();
    if (row && (row.user_id !== user.id || row.details !== data)) throw new HttpError(409, 'REPORT_CONFLICT');
    return !!row;
  };
  if (!(await stored())) {
    const limited = await exceededLimit(env, [{ bucket: `report:${user.id}`, max: 5, windowMs: DAY_MS }]);
    if (limited) throw new HttpError(429, 'RATE_LIMITED', 'Try again later.', limited.retryAfter);
    const result = await env.DB.prepare(
      'INSERT INTO issue_attempts (id,attempted_at,user_id,details) VALUES (?,?,?,?) ON CONFLICT(id) DO NOTHING'
    )
      .bind(id, Date.now(), user.id, data)
      .run();
    if (!result.meta.changes && !(await stored())) throw new HttpError(409, 'REPORT_CONFLICT');
  }
  return json({ accepted: true });
}

export async function recentReports(env: Env, from: string): Promise<IssueReport[]> {
  const { results } = await env.DB.prepare(
    // Walk newest to oldest and stop at 100. An id prefix scan would need a second sort.
    `SELECT a.attempted_at AS at, u.email, a.details
     FROM issue_attempts a INDEXED BY issue_attempts_by_attempted_at JOIN users u ON a.user_id=u.id
     WHERE a.attempted_at >= ? AND a.id GLOB 'report:*'
     ORDER BY a.attempted_at DESC, a.rowid DESC LIMIT 100`
  )
    .bind(Math.max(Date.parse(from), monthsBefore(Date.now(), 3)))
    .all<{ at: number; email: string; details: string }>();
  return results.map(({ at, email, details }) => ({ at, email, message: JSON.parse(details).message }));
}
