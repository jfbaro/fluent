/**
 * People, Submissions and the audit log as pages (decision 0401). Every query walks one index in its own order:
 * People newest first, waiting submissions oldest first (the queue), decided ones newest first, the log newest first.
 * Only fixed SQL fragments are joined; every value is bound.
 */
import type { SubmissionView, UserView } from '@fluent/shared/api';
import { DAY_MS } from '@fluent/shared/time';
import type { Env } from '../env.ts';
import { ADMIN_PAGE, cursorOf, pageOf } from './admin-pages.ts';

const PEOPLE_FILTERS = ['all', 'new', 'blocked'] as const;
export type PeopleFilter = (typeof PEOPLE_FILTERS)[number];

/** The account counts kept by migration 0014, without reading an account */
async function accountCounts(env: Env): Promise<Record<string, number>> {
  const row = await env.DB.prepare(`SELECT counts FROM admin_counts WHERE kind='overview' AND day=''`).first<{
    counts: string;
  }>();
  return row ? (JSON.parse(row.counts) as Record<string, number>) : {};
}

/**
 * GET /api/v1/admin/users?filter=all|new|blocked&q=&before= : 50 accounts, newest first. A search reads addresses in
 * that order until it has a page, so a rare one reads the whole list once (about a million rows at a million accounts).
 */
export async function listPeople(env: Env, params: URLSearchParams, now = Date.now()) {
  const asked = params.get('filter') as PeopleFilter;
  const filter = PEOPLE_FILTERS.includes(asked) ? asked : 'all';
  const query = (params.get('q') ?? '').trim().slice(0, 254).toLowerCase();
  const [time, id] = cursorOf(params.get('before'), [Number.MAX_SAFE_INTEGER, '']);
  const where = ['(created_at,id)<(?,?)'];
  const values: (string | number)[] = [time, id];
  if (filter === 'new') {
    where.push('created_at>=?');
    values.push(now - 7 * DAY_MS);
  }
  // A literal, so the partial index of blocked accounts answers it
  if (filter === 'blocked') where.push(`status='blocked'`);
  // Part of an address, in any case, with every character read as itself. Not LIKE: D1 refuses a LIKE pattern over
  // 50 bytes, and an address may be 254
  if (query) {
    where.push('instr(lower(email),?)>0');
    values.push(query);
  }
  const [{ results }, counts] = await Promise.all([
    env.DB.prepare(
      `SELECT id,email,role,status,country,created_at AS createdAt,last_seen_at AS lastSeenAt FROM users
      WHERE ${where.join(' AND ')} ORDER BY created_at DESC,id DESC LIMIT ?`
    )
      .bind(...values, ADMIN_PAGE + 1)
      .all<UserView>(),
    !query && filter !== 'new' ? accountCounts(env) : undefined
  ]);
  const { items, next } = pageOf(results, ADMIN_PAGE, (u) => [u.createdAt, u.id]);
  const total = !counts
    ? null
    : filter === 'blocked'
      ? (counts.blocked ?? 0)
      : (counts.active ?? 0) + (counts.invited ?? 0) + (counts.blocked ?? 0);
  return { users: items, next, total };
}

const SUBMISSION_FILTERS = ['with_editor', 'accepted', 'rejected', 'all'] as const;

/**
 * GET /api/v1/admin/submissions?status=&before= : 50 at a time. Waiting ones come oldest first, so the editor works
 * through the queue; decided ones newest first. Never who sent them (decision 0184).
 */
export async function listSubmissions(env: Env, params: URLSearchParams) {
  const asked = (params.get('status') ?? 'with_editor') as (typeof SUBMISSION_FILTERS)[number];
  const status = SUBMISSION_FILTERS.includes(asked) ? asked : 'with_editor';
  const queue = status === 'with_editor';
  const [time, id] = cursorOf(params.get('before'), [queue ? -1 : Number.MAX_SAFE_INTEGER, '']);
  const order = queue ? 'created_at,id' : 'created_at DESC,id DESC';
  const where = [queue ? '(created_at,id)>(?,?)' : '(created_at,id)<(?,?)'];
  const values: (string | number)[] = [time, id];
  if (status !== 'all') {
    where.unshift('status=?');
    values.unshift(status);
  }
  const [{ results }, counts] = await Promise.all([
    env.DB.prepare(
      `SELECT id, client_id AS clientId, term, meaning, explanation_language AS explanationLanguage, status,
              created_at AS createdAt, resolved_at AS resolvedAt, resolution_note AS resolutionNote
         FROM submissions WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ?`
    )
      .bind(...values, ADMIN_PAGE + 1)
      .all<SubmissionView>(),
    queue ? accountCounts(env) : undefined
  ]);
  const { items, next } = pageOf(results, ADMIN_PAGE, (s) => [s.createdAt, s.id]);
  return { submissions: items, next, total: counts ? (counts.pending ?? 0) : null };
}

/** GET /api/v1/admin/audit?before= : 100 administrative events at a time, newest first */
export async function listAudit(env: Env, params: URLSearchParams) {
  const before = Number(params.get('before'));
  const { results } = await env.DB.prepare(
    `SELECT id, at, actor, action, detail FROM audit_events WHERE id<? ORDER BY id DESC LIMIT 101`
  )
    .bind(Number.isSafeInteger(before) && before > 0 ? before : Number.MAX_SAFE_INTEGER)
    .all<{ id: number }>();
  const events = results.slice(0, 100);
  return { events, next: results.length > 100 ? String(events.at(-1)!.id) : null };
}
