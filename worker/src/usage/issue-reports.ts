/**
 * Private issue reports (decisions 0462 and 0491): the message a learner chose to send, kept 13 months in its own
 * table and read by Admin › Health in pages along the time index, so a page costs the same for 100 reports or 50,000.
 * A report may carry the phone's app and device and one screenshot, kept 60 days in a table of its own (0523).
 */
import {
  ISSUE_MESSAGE_LIMIT,
  ISSUE_PICTURE_DAYS,
  ISSUE_PICTURE_LIMIT,
  ISSUE_REPORT_MONTHS,
  type IssueDetails,
  type IssueReportsPage
} from '@fluent/shared/api';
import { DAY_MS, monthsBefore } from '@fluent/shared/time';
import type { Env } from '../env.ts';
import { HttpError, json, readJson, str } from '../http.ts';
import { requireUser } from '../sign-in/auth.ts';
import { exceededLimit } from '../sign-in/protection.ts';
import { cursorOf, pageOf } from '../admin/admin-pages.ts';
import { issueDetails, issueKey } from './issue-attempts.ts';

/** Reports in one page of Health */
export const REPORT_PAGE = 50;

/** A JPEG sent as base64: valid text within the limit, starting and ending like a JPEG. Throws INVALID_REPORT. */
export function pictureOf(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || value.length < 8 || value.length > ISSUE_PICTURE_LIMIT)
    throw new HttpError(400, 'INVALID_REPORT');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value) || value.length % 4 !== 0) throw new HttpError(400, 'INVALID_REPORT');
  const head = atob(value.slice(0, 8));
  const tail = atob(value.slice(-8));
  if (head.charCodeAt(0) !== 0xff || head.charCodeAt(1) !== 0xd8 || head.charCodeAt(2) !== 0xff)
    throw new HttpError(400, 'INVALID_REPORT');
  // Two groups of base64, so the last two bytes are in `tail` whatever the padding
  if (tail.charCodeAt(tail.length - 2) !== 0xff || tail.charCodeAt(tail.length - 1) !== 0xd9)
    throw new HttpError(400, 'INVALID_REPORT');
  return value;
}

export async function receiveReport(request: Request, env: Env): Promise<Response> {
  const user = await requireUser(request, env);
  const body = await readJson(request, ISSUE_PICTURE_LIMIT + 8192);
  if (body.accountId !== user.id) throw new HttpError(409, 'ACCOUNT_MISMATCH');
  const id = issueKey(body.id);
  const message = str(body.message, ISSUE_MESSAGE_LIMIT);
  if (!message) throw new HttpError(400, 'INVALID_REPORT');
  const picture = pictureOf(body.picture);
  // The app and device only when the phone sent them (its usage sharing is on). Never faults: those go with the tap.
  const details =
    body.details && typeof body.details === 'object'
      ? JSON.stringify(issueDetails(body.details, request.headers.get('User-Agent') ?? '', false))
      : null;
  // A lost reply can be retried even after reaching the limit. Never change another report.
  const stored = async () => {
    const row = await env.DB.prepare('SELECT user_id, message, has_picture FROM issue_reports WHERE id=?')
      .bind(id)
      .first<{ user_id: string; message: string; has_picture: number }>();
    if (row && (row.user_id !== user.id || row.message !== message || !!row.has_picture !== !!picture))
      throw new HttpError(409, 'REPORT_CONFLICT');
    return !!row;
  };
  if (!(await stored())) {
    const limited = await exceededLimit(env, [{ bucket: `report:${user.id}`, max: 5, windowMs: DAY_MS }]);
    if (limited) throw new HttpError(429, 'RATE_LIMITED', 'Try again later.', limited.retryAfter);
    const now = Date.now();
    const insert = env.DB.prepare(
      'INSERT INTO issue_reports (id,user_id,received_at,message,details,has_picture) VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING'
    ).bind(id, user.id, now, message, details, picture ? 1 : 0);
    // The picture goes in the same batch, so a report never says it has one it lacks.
    const [result] = picture
      ? await env.DB.batch([
          insert,
          env.DB.prepare(
            'INSERT INTO issue_report_pictures (report_id,received_at,jpeg) SELECT ?,?,? WHERE changes() > 0'
          ).bind(id, now, picture)
        ])
      : [await insert.run()];
    if (!result!.meta.changes && !(await stored())) throw new HttpError(409, 'REPORT_CONFLICT');
  }
  return json({ accepted: true });
}

/** A report's screenshot as the JPEG it was sent as, for the signed-in admin only */
export async function reportPicture(env: Env, id: string): Promise<Response> {
  issueKey(id);
  const row = await env.DB.prepare('SELECT jpeg FROM issue_report_pictures WHERE report_id=?')
    .bind(id)
    .first<{ jpeg: string }>();
  if (!row) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
  const text = atob(row.jpeg);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return new Response(bytes, {
    headers: {
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox"
    }
  });
}

/** One page of the kept reports, newest first. `before` is the `next` of the page before. */
export async function reportsPage(env: Env, before: string | null, now = Date.now()): Promise<IssueReportsPage> {
  const [at, row] = cursorOf(before, [Number.MAX_SAFE_INTEGER, String(Number.MAX_SAFE_INTEGER)]);
  const { results } = await env.DB.prepare(
    `SELECT r.rowid AS row, r.id, r.received_at AS at, u.email, r.message, r.has_picture AS picture, r.details
     FROM issue_reports r INDEXED BY issue_reports_by_received_at JOIN users u ON r.user_id=u.id
     WHERE (r.received_at, r.rowid) < (?, ?) AND r.received_at >= ?
     ORDER BY r.received_at DESC, r.rowid DESC LIMIT ?`
  )
    .bind(at, Number(row), monthsBefore(now, ISSUE_REPORT_MONTHS), REPORT_PAGE + 1)
    .all<{
      row: number;
      id: string;
      at: number;
      email: string;
      message: string;
      picture: number;
      details: string | null;
    }>();
  const { items, next } = pageOf(results, REPORT_PAGE, (r) => [r.at, String(r.row)]);
  const keptSince = now - ISSUE_PICTURE_DAYS * DAY_MS;
  return {
    reports: items.map(({ id, at, email, message, picture, details }) => ({
      id,
      at,
      email,
      message,
      picture: !!picture && at >= keptSince,
      details: details ? (JSON.parse(details) as IssueDetails) : null
    })),
    next
  };
}
