/**
 * Progress sync (docs/decisions/0114-progress-is-kept-in-the-learners-account.md).
 *
 *   POST /api/v1/progress/sync   a phone sends its new batches of changes and receives the ones it does not have
 *
 * The Worker checks every change, stores each batch once under the account and numbers it; it never merges or
 * changes them. Every phone merges the changes itself, by the same rules (0115). After an administrator makes
 * the account start as new, a phone that has not emptied its own copy yet stores nothing (0402, staging only).
 */
import {
  BATCH_FORMAT,
  CHECKPOINT_FORMAT,
  FOLDS_EVERY_ANSWER,
  isRandomId,
  type ProgressSyncRequest,
  PROGRESS_LIMITS,
  type PulledBatch,
  parseBatch,
  type ProgressBatch,
  type ProgressSyncResponse,
  versionFor
} from '@fluent/shared/progress-sync';
import { DAY_MS } from '@fluent/shared/time';
import type { Env } from '../env.ts';
import { withSession } from '../sign-in/sessions.ts';

import { PLACE, acceptCheckpoint, checkpointHead, namesPlace, offer, placeAt, readCheckpoint } from './checkpoint.ts';
import { HttpError, json, readJson } from '../http.ts';

export async function syncProgress(request: Request, env: Env, now = Date.now(), highLoad = false): Promise<Response> {
  return withSession(request, env, 'sync', now, highLoad ? { busy: '1' } : {});
}

/** The phone's release reads checkpoint pages (decision 0233) */
const readsCheckpoints = (body: ProgressSyncRequest): boolean => (body.format ?? BATCH_FORMAT) >= CHECKPOINT_FORMAT;
/** The phone's release folds the account's old batches by the store's rule, keeping every answer (decision 0590) */
const foldsLikeTheStore = (body: ProgressSyncRequest): boolean => (body.format ?? BATCH_FORMAT) >= FOLDS_EVERY_ANSWER;

export async function progressRequest(request: Request, userId: string) {
  const body = await readJson<ProgressSyncRequest>(request, PROGRESS_LIMITS.requestBytes);
  if (body.accountId !== userId)
    throw new HttpError(409, 'ACCOUNT_MISMATCH', 'This progress belongs to another account.');
  const cursor = body.cursor;
  if (typeof cursor !== 'number' || !Number.isSafeInteger(cursor) || cursor < 0)
    throw new HttpError(400, 'INVALID_CURSOR');
  const cursorId = body.cursorId ?? null;
  if (cursorId !== null && typeof cursorId !== 'string') throw new HttpError(400, 'INVALID_CURSOR');
  const erased = body.erased;
  if (erased !== undefined && erased !== null && !isRandomId(erased)) throw new HttpError(400, 'INVALID_CURSOR');
  if (body.format !== undefined && !Number.isSafeInteger(body.format)) throw new HttpError(400, 'INVALID_FORMAT');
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

  if (body.checkpoint && (push.length || !readsCheckpoints(body))) throw new HttpError(400, 'INVALID_CHECKPOINT');
  return { ...body, cursorId, erased, push };
}

/** The id of the latest request to start as new, or null when there has been none (decision 0402) */
export function erasureOf(sql: SqlStorage): string | null {
  return sql.exec<{ id: string }>('SELECT id FROM erasure').toArray()[0]?.id ?? null;
}

/** Called in one SQLite transaction with the account's upload count and checkpoint. */
export function exchange(sql: SqlStorage, request: ProgressSyncRequest, now: number, highLoad = false) {
  const { cursor, push } = request;
  // The account starts as new since this phone last looked (decision 0402): nothing it sends is stored. A release that
  // knows the request empties its copy; an older one is refused and keeps trying, storing nothing.
  const erased = erasureOf(sql);
  if (erased !== null && request.erased !== erased) {
    if (request.erased === undefined)
      throw new HttpError(409, 'PROGRESS_ERASED', 'This account starts as new. Update Fluent to go on saving.');
    return json({ stored: [], pull: [], cursor: 0, cursorId: null, more: false, erased });
  }
  const head = checkpointHead(sql);
  // Also behind the checkpoint: a phone away since a restore must still send what the store lost (R392)
  const place = cursor > 0 ? placeAt(sql, head, cursor) : null;
  if (place !== null && !namesPlace(request.cursorId, place))
    return json({ stored: [], pull: [], cursor: 0, cursorId: null, more: false, reset: true });
  // From here the cursor names its whole place, also for a phone that still keeps only the batch's id (0574)
  const body = { ...request, cursorId: place };
  if (body.checkpoint) {
    acceptCheckpoint(sql, head, body, now);
    return json({ stored: [], pull: [], cursor, cursorId: place, more: false });
  }
  const stored: ProgressSyncResponse['stored'] = [];
  if (push.length) {
    const quota = sql
      .exec<{ window_start: number; count: number }>('SELECT window_start,count FROM upload_limit')
      .toArray()[0];
    const active = quota && quota.window_start > now - DAY_MS ? quota : { window_start: now, count: 0 };
    if (active.count >= PROGRESS_LIMITS.pushesPerDay)
      throw new HttpError(
        429,
        'RATE_LIMITED',
        'Too many uploads today.',
        Math.ceil((active.window_start + DAY_MS - now) / 1000)
      );
    sql.exec('INSERT OR REPLACE INTO upload_limit VALUES(1,?,?)', active.window_start, active.count + 1);
    for (const b of push) {
      sql.exec(
        `INSERT OR IGNORE INTO progress_batches(seq,id,v,received_at,changes_count,changes)
        SELECT COALESCE(MAX(seq),?)+1,?,?,?,?,? FROM progress_batches`,
        head.seq,
        b.id,
        BATCH_FORMAT,
        now,
        b.changes.length,
        JSON.stringify(b.changes)
      );
      stored.push(sql.exec<{ id: string; seq: number }>('SELECT id,seq FROM progress_batches WHERE id=?', b.id).one());
    }
  }
  if (cursor < head.seq) return json(readCheckpoint(sql, head, body, stored));
  const own = new Set(push.map((b) => b.id));
  const answer: ProgressSyncResponse = { stored, pull: [], cursor, cursorId: place, more: false };
  let bytes = 0,
    i = 0;
  for (const row of sql.exec<{ id: string; place: string; seq: number; v: number; changes: string }>(
    `SELECT id,${PLACE} AS place,seq,v,changes FROM progress_batches WHERE seq>? ORDER BY seq LIMIT ?`,
    cursor,
    PROGRESS_LIMITS.pullBatches + 1
  )) {
    if (i++ === PROGRESS_LIMITS.pullBatches || (bytes && bytes + row.changes.length > PROGRESS_LIMITS.pullBytes)) {
      answer.more = true;
      break;
    }
    answer.cursor = row.seq;
    answer.cursorId = row.place;
    if (!own.has(row.id)) {
      bytes += row.changes.length;
      const changes: PulledBatch['changes'] = JSON.parse(row.changes);
      answer.pull.push({ id: row.place, seq: row.seq, v: versionFor(body.format, row.v, changes), changes });
    }
  }
  if (!answer.more && foldsLikeTheStore(body) && answer.cursor > head.seq && !answer.pull.length)
    answer.source = offer(sql, head, now, answer.cursor);
  if (highLoad && !answer.more) answer.automaticWaitSeconds = 900;
  return json(answer);
}
