/**
 * Checkpoints of an account's progress (decision 0233): which old batches a phone may fold into one, accepting the
 * checkpoint it sends, and reading it in pages.
 */
import { buildCheckpoint } from '@fluent/shared/checkpoint';
import { keyOf } from '@fluent/shared/progress-order';
import {
  BATCH_FORMAT,
  CHECKPOINT_FORMAT,
  PROGRESS_LIMITS,
  parseChange,
  type CheckpointSource,
  type ProgressChange,
  type ProgressSyncRequest,
  type ProgressSyncResponse,
  versionFor
} from '@fluent/shared/progress-sync';
import { DAY_MS } from '@fluent/shared/time';
import { HttpError } from '../http.ts';

/** `id` is the place of its last batch (placeAt) */
type Head = { seq: number; id: string; next_at: number };
type Part = { name: string; changes: string };
const MAX_BATCHES = 128;
const AGE = 35 * DAY_MS;
const MAX_SOURCE = 400_000;

export function checkpointHead(sql: SqlStorage): Head {
  return sql.exec<Head>('SELECT seq,id,next_at FROM checkpoint').toArray()[0] ?? { seq: 0, id: '', next_at: 0 };
}

/**
 * A phone's place in the store: the id of the last batch it has, and when the store saved it (decision 0574). After a
 * restore the same batch can be sent again and get the number it had, with other batches before it. It is then saved
 * at another time, so the place vouches for every batch before it too. Phones send it back as they got it.
 */
export const PLACE = "id||'@'||received_at";

/**
 * The place of the batch the store numbered `seq`, saved or already folded into the checkpoint, or undefined when it
 * has none: a phone whose cursor names another place holds batches the store lost in a restore (decision 0381).
 */
export function placeAt(sql: SqlStorage, head: Head, seq: number): string | undefined {
  if (seq === head.seq) return head.id;
  const rows =
    seq < head.seq
      ? sql.exec<{ id: string }>('SELECT id FROM folded_batches WHERE seq=?', seq)
      : sql.exec<{ id: string }>(`SELECT ${PLACE} AS id FROM progress_batches WHERE seq=?`, seq);
  return rows.toArray()[0]?.id;
}

/** Whether a phone's cursor names this place. One kept since before decision 0574 is the batch's id alone. */
export function namesPlace(cursorId: string | null | undefined, place: string | undefined): place is string {
  return place !== undefined && (place === cursorId || place.startsWith(cursorId + '@'));
}

// Ratings and Undos need each other. Everything else is an independent register.
function partOf(change: ProgressChange) {
  return change.k === 'review' || change.k === 'undo' ? 'card:' + change.card : keyOf(change);
}

/** Only contiguous old batches. A younger batch or an unknown version ends the range.
 * Include the previous entries for the very same keys, in deterministic order. */
export function offer(
  sql: SqlStorage,
  head: Head,
  now: number,
  until: number,
  since = now - AGE
): CheckpointSource | undefined {
  if (now < head.next_at || since > now - AGE || since < now - AGE - DAY_MS) return;
  const rows = sql.exec<{ id: string; seq: number; v: number; received_at: number; changes: string }>(
    'SELECT id,seq,v,received_at,changes FROM progress_batches WHERE seq>? AND seq<=? ORDER BY seq LIMIT ?',
    head.seq,
    until,
    MAX_BATCHES
  );
  let upTo = head.seq,
    id = '',
    size = 0;
  const changes: ProgressChange[] = [];
  const previous = new Map<string, string>();
  for (const row of rows) {
    if (row.seq !== upTo + 1 || row.received_at >= since || row.v !== BATCH_FORMAT) break;
    const incoming = (JSON.parse(row.changes) as unknown[]).map(parseChange);
    if (!incoming.every((c) => c !== null)) break;
    const names = new Set(incoming.map(partOf).filter((k) => !previous.has(k)));
    let bytes = row.changes.length;
    const parts = sql
      .exec<Part>(
        'SELECT name,changes FROM checkpoint_parts WHERE name IN (SELECT value FROM json_each(?))',
        JSON.stringify([...names])
      )
      .toArray();
    for (const part of parts) bytes += part.changes.length;
    if (upTo > head.seq && size + bytes > MAX_SOURCE) break;
    size += bytes;
    changes.push(...incoming);
    for (const key of names) previous.set(key, '[]');
    for (const p of parts) previous.set(p.name, p.changes);
    upTo = row.seq;
    id = row.id;
  }
  if (upTo === head.seq) return;
  for (const part of previous.values()) changes.push(...JSON.parse(part));
  return { base: head.seq, upTo, id, since, changes };
}

/** Called inside transactionSync. Nothing supplied by a phone becomes a SQL value
 * until it agrees exactly with the saved history. An older proposal is harmless. */
export function acceptCheckpoint(sql: SqlStorage, head: Head, body: ProgressSyncRequest, now: number) {
  const c = body.checkpoint!;
  if (!Number.isSafeInteger(c.upTo) || !Number.isSafeInteger(c.since) || c.upTo > body.cursor || !Array.isArray(c.keep))
    throw new HttpError(400, 'INVALID_CHECKPOINT');
  if (c.base !== head.seq || c.upTo <= head.seq) return;
  const source = offer(sql, head, now, c.upTo, c.since);
  if (
    !source ||
    source.id !== c.id ||
    source.upTo !== c.upTo ||
    JSON.stringify(c.keep) !== JSON.stringify(buildCheckpoint(source).keep)
  )
    throw new HttpError(400, 'INVALID_CHECKPOINT');
  const groups = new Map<string, ProgressChange[]>();
  for (const i of c.keep) {
    const change = source.changes[i]!;
    const name = partOf(change);
    const group = groups.get(name) ?? [];
    group.push(change);
    groups.set(name, group);
  }
  for (const [name, part] of groups)
    sql.exec('INSERT OR REPLACE INTO checkpoint_parts VALUES(?,?)', name, JSON.stringify(part));
  const backlog = sql
    .exec('SELECT 1 FROM progress_batches WHERE seq=? AND received_at<?', c.upTo + 1, c.since)
    .toArray().length;
  sql.exec(
    'INSERT OR REPLACE INTO checkpoint VALUES(1,?,?,?)',
    source.upTo,
    placeAt(sql, head, source.upTo),
    backlog ? now : now + 7 * DAY_MS
  );
  sql.exec(
    `INSERT OR REPLACE INTO folded_batches SELECT seq,${PLACE} FROM progress_batches WHERE seq<=? AND received_at<?`,
    source.upTo,
    source.since
  );
  sql.exec('DELETE FROM progress_batches WHERE seq<=? AND received_at<?', source.upTo, source.since);
}

export function readCheckpoint(
  sql: SqlStorage,
  head: Head,
  body: ProgressSyncRequest,
  stored: ProgressSyncResponse['stored']
): ProgressSyncResponse {
  // A page read before a restore can belong to another checkpoint with the same number: that one is read from its start
  const after = body.page?.id === head.id && typeof body.page.after === 'string' ? body.page.after : '';
  const changes: ProgressChange[] = [];
  /** The part read so far as one batch, in the version the asking phone sees (decision 0550) */
  const batch = () => ({
    seq: head.seq,
    id: head.id,
    v: versionFor(body.format, CHECKPOINT_FORMAT, changes),
    changes
  });
  let size = 0,
    end = '';
  const rows = sql.exec<Part>('SELECT name,changes FROM checkpoint_parts WHERE name>? ORDER BY name', after);
  for (const row of rows) {
    if (end && size + row.changes.length > PROGRESS_LIMITS.pullBytes) {
      return {
        stored,
        folded: true,
        pull: [batch()],
        cursor: body.cursor,
        cursorId: body.cursorId,
        more: true,
        page: { upTo: head.seq, id: head.id, after: end }
      };
    }
    changes.push(...JSON.parse(row.changes));
    size += row.changes.length;
    end = row.name;
  }
  if (!end) throw new HttpError(400, 'INVALID_PAGE');
  return { stored, folded: true, pull: [batch()], cursor: head.seq, cursorId: head.id, more: true };
}
