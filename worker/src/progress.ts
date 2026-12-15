/**
 * Progress sync (docs/decisions/0114-progress-is-kept-in-the-learners-account.md).
 *
 *   POST /api/v1/progress/sync   a phone sends its new batches of changes and receives the ones it does not have
 *
 * The Worker checks every change, stores each batch once under the account and numbers it; it never merges or
 * changes them. Every phone merges the changes itself, by the same rules (0115).
 */
import {
  PROGRESS_FORMAT,
  PROGRESS_LIMITS,
  parseBatch,
  type ProgressBatch,
  type ProgressSyncResponse
} from '@fluent/shared/progress-sync';
import { DAY_MS } from '@fluent/shared/time';
import type { Env } from './env.ts';
import { requireUser } from './auth.ts';
import { exceededLimit } from './protection.ts';
import { HttpError, readJson } from './http.ts';

interface StoredRow {
  id: string;
  seq: number;
  v: number;
  changes: string;
}

export async function syncProgress(request: Request, env: Env, now = Date.now()): Promise<Response> {
  const user = await requireUser(request, env);
  const body = await readJson<{ accountId?: unknown; cursor?: unknown; cursorId?: unknown; push?: unknown }>(
    request,
    PROGRESS_LIMITS.requestBytes
  );
  if (body.accountId !== user.id)
    throw new HttpError(409, 'ACCOUNT_MISMATCH', 'This progress belongs to another account.');
  const cursor = body.cursor;
  if (typeof cursor !== 'number' || !Number.isSafeInteger(cursor) || cursor < 0)
    throw new HttpError(400, 'INVALID_CURSOR');
  const cursorId = body.cursorId ?? null;
  if (cursorId !== null && typeof cursorId !== 'string') throw new HttpError(400, 'INVALID_CURSOR');
  const sent = body.push ?? [];
  if (!Array.isArray(sent) || sent.length > PROGRESS_LIMITS.pushBatches) throw new HttpError(400, 'INVALID_BATCH');
  const push: ProgressBatch[] = [];
  for (const raw of sent) {
    const batch = parseBatch(raw);
    // The phone keeps a refused batch: nothing it holds is dropped, and a fixed release sends it again
    if (!batch) throw new HttpError(400, 'INVALID_BATCH', `Batch ${push.length + 1} is not valid.`);
    push.push(batch);
  }
  if (new Set(push.map((b) => b.id)).size !== push.length) throw new HttpError(400, 'INVALID_BATCH');

  if (push.length) {
    const limited = await exceededLimit(
      env,
      [{ bucket: `progress:${user.id}`, max: PROGRESS_LIMITS.pushesPerDay, windowMs: DAY_MS }],
      now
    );
    if (limited) throw new HttpError(429, 'RATE_LIMITED', 'Too many uploads today.', limited.retryAfter);
  }

  // The batch under the cursor must still be the one the phone read: otherwise the server lost batches
  if (cursor > 0) {
    const at = await env.DB.prepare(`SELECT id FROM progress_batches WHERE user_id = ? AND seq = ?`)
      .bind(user.id, cursor)
      .first<{ id: string }>();
    if (!at || at.id !== cursorId)
      return answer({ stored: [], pull: '', cursor: 0, cursorId: null, more: false }, true);
  }

  const statements: D1PreparedStatement[] = push.map((batch) =>
    env.DB.prepare(
      `INSERT OR IGNORE INTO progress_batches (user_id, seq, id, v, received_at, changes_count, changes)
       SELECT ?1, COALESCE(MAX(seq), 0) + 1, ?2, ?3, ?4, ?5, ?6 FROM progress_batches WHERE user_id = ?1`
    ).bind(user.id, batch.id, PROGRESS_FORMAT, now, batch.changes.length, JSON.stringify(batch.changes))
  );
  const ids = push.map((b) => b.id);
  if (ids.length)
    statements.push(
      env.DB.prepare(
        `SELECT id, seq FROM progress_batches WHERE user_id = ? AND id IN (${ids.map(() => '?').join(', ')})`
      ).bind(user.id, ...ids)
    );
  statements.push(
    env.DB.prepare(
      `SELECT id, seq, v, changes FROM progress_batches WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ?`
    ).bind(user.id, cursor, PROGRESS_LIMITS.pullBatches + 1)
  );
  const results = await env.DB.batch(statements);
  const pulled = (results.at(-1)?.results ?? []) as StoredRow[];
  const storedRows = (ids.length ? (results.at(-2)?.results ?? []) : []) as { id: string; seq: number }[];
  const seqOf = new Map(storedRows.map((r) => [r.id, r.seq]));
  // A batch that could not be numbered (it lost a race for its number) is not confirmed: the phone sends it again
  const stored = ids.flatMap((id) => (seqOf.has(id) ? [{ id, seq: seqOf.get(id)! }] : []));
  const own = new Set(ids);

  let next = cursor;
  let nextId = cursorId;
  let bytes = 0;
  const parts: string[] = [];
  let more = false;
  for (const [i, row] of pulled.entries()) {
    if (i === PROGRESS_LIMITS.pullBatches || (parts.length && bytes + row.changes.length > PROGRESS_LIMITS.pullBytes)) {
      more = true;
      break;
    }
    next = row.seq;
    nextId = row.id;
    if (own.has(row.id)) continue;
    bytes += row.changes.length;
    parts.push(`{"id":${JSON.stringify(row.id)},"seq":${row.seq},"v":${row.v},"changes":${row.changes}}`);
  }
  // A batch this request stored past the page comes back with a later page: merged again, it changes nothing (0115)
  return answer({ stored, pull: parts.join(','), cursor: next, cursorId: nextId, more });
}

/** The answer, written by hand so stored changes go out as stored, without being read and written again */
function answer(
  a: { stored: ProgressSyncResponse['stored']; pull: string; cursor: number; cursorId: string | null; more: boolean },
  reset = false
): Response {
  const text =
    `{"stored":${JSON.stringify(a.stored)},"pull":[${a.pull}],"cursor":${a.cursor},` +
    `"cursorId":${JSON.stringify(a.cursorId)},"more":${a.more}${reset ? ',"reset":true' : ''}}`;
  return new Response(text, {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store' }
  });
}
