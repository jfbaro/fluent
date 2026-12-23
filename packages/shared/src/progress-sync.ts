/**
 * Progress sync (docs/decisions/0114-progress-is-kept-in-the-learners-account.md and 0115-one-rule-for-progress-conflicts.md).
 *
 * Every phone keeps its whole study history in IndexedDB and works without a network. It sends what changed as
 * batches to POST /api/v1/progress/sync and receives the batches the account's other phones sent. The Worker checks
 * each change with `parseChange`, stores each batch once and numbers it per account; it decides nothing. Every phone
 * merges the same changes into the same result, whatever order they arrive in and however often, by one rule (0115):
 * an answer is kept once and never changed, and for everything else the most recent change wins.
 */
import { TOPIC_CHOICES, type TopicChoice } from './catalog.ts';
import { isLayout } from './swipe-layout.ts';
import {
  ACCENTS,
  GUIDANCE_CHOICES,
  SPEED_CHOICES,
  SYNCED_SETTINGS,
  THINK_CHOICES,
  type SyncedSetting,
  type SyncedSettings
} from './synced-settings.ts';
import { DAY_MS } from './time.ts';

/** Version of the change format inside a batch. A phone stops at a batch with a newer one until it is updated. */
export const BATCH_FORMAT = 1;
/** Version of a checkpoint page (decision 0233): a release from before checkpoints stops at one until it is updated */
export const CHECKPOINT_FORMAT = 2;
/**
 * What a release reads, sent with each request: 2 reads checkpoint pages (0233), 3 also the answer to Hide card's
 * question (decision 0550), 4 every choice on Study, Pronunciation and Listen (decision 0551), 5 builds checkpoints that
 * keep every answer (decision 0590). Raised whenever a release reads a change an older one would refuse (0115), or folds
 * by another rule.
 */
export const PROGRESS_FORMAT = 5;
/**
 * The first release whose checkpoints keep every answer (decision 0590). The store offers a checkpoint only to it and
 * later ones: an earlier release would build one by its own rule, have it refused and build it again at every sync.
 */
export const FOLDS_EVERY_ANSWER = 5;

export const PROGRESS_LIMITS = {
  /** Changes in one batch */
  batchChanges: 400,
  /** UTF-8 bytes of one batch's changes written as JSON */
  batchBytes: 64_000,
  /** Batches one request sends */
  pushBatches: 4,
  /** Request body, in bytes */
  requestBytes: 280_000,
  /** Batches one answer returns, and roughly their bytes; an answer always holds at least one waiting batch */
  pullBatches: 100,
  pullBytes: 1_000_000,
  /** Requests that send batches, per account per UTC day: a day of study needs about 30, a first upload of a long
   * history about 10 */
  pushesPerDay: 400
} as const;

/** Times outside these are refused: a clock this wrong is a bug, not a study session */
const EARLIEST = Date.UTC(2020, 0, 1);
const LATEST = Date.UTC(2100, 0, 1);
/** A due date can be far ahead: the longest maximum interval is 36,500 days */
const LATEST_DUE = Date.UTC(2300, 0, 1);

/** A card's FSRS memory after a review (the learner app's MemoryState), with dates as epoch milliseconds */
export interface WireMemory {
  /** stability */
  s: number;
  /** difficulty */
  d: number;
  /** dueAt */
  due: number;
  /** lastReviewAt */
  last: number | null;
  /** FSRS state: 0 new, 1 learning, 2 review, 3 relearning */
  st: 0 | 1 | 2 | 3;
  /** scheduleStatus */
  ss: string;
  reps: number;
  lapses: number;
  /** scheduledDays */
  sd: number;
  /** learningStep */
  ls: number;
}

/**
 * A rating (an answer), as the phone that gave it saved it. Identified by its card and time: the same rating received
 * twice is kept once. Its card's schedule is the `after` of the card's most recent rating (0115).
 */
export interface ReviewChange {
  k: 'review';
  card: string;
  at: number;
  /** The learner's local study day on the phone that rated */
  day: string;
  grade: 1 | 2 | 3 | 4;
  /** How long the answer took, in milliseconds */
  ms: number;
  early: boolean;
  /** The card's memory before the rating, on the phone that rated; null for the card's first */
  before: WireMemory | null;
  after: WireMemory;
}

/** Undo of the rating given to `card` at `at`. Permanent: the rating never counts again on any phone. */
export interface UndoChange {
  k: 'undo';
  card: string;
  at: number;
}

/** A card hidden or shown again. The latest wins. */
export interface HideChange {
  k: 'hide';
  card: string;
  at: number;
  hidden: boolean;
}

export type PersonalStatus = 'private' | 'queued' | 'with_editor' | 'accepted' | 'rejected' | 'withdrawn';
const PERSONAL_STATUSES: readonly PersonalStatus[] = [
  'private',
  'queued',
  'with_editor',
  'accepted',
  'rejected',
  'withdrawn'
];

/**
 * A personal expression as the learner wrote it. `private` keeps its meaning on every phone: never sent to the
 * editor. Syncing is not sharing: no one reads these but the learner's own phones.
 */
export interface WirePersonal {
  term: string;
  meaning: string;
  note: string;
  private: boolean;
  status: PersonalStatus;
  createdAt: number;
}

/** A personal expression saved (`item`) or deleted (`item` null), at `at`. The latest wins; a deletion is final. */
export interface PersonalChange {
  k: 'personal';
  id: string;
  at: number;
  item: WirePersonal | null;
}

/** The day's recall estimate for Progress. The latest of the day wins. */
export interface SnapshotChange {
  k: 'snapshot';
  day: string;
  at: number;
  estimate: number;
  studied: number;
}

/** One study setting chosen at `at`. The latest wins, setting by setting. */
export type SettingChange = {
  [K in SyncedSetting]: { k: 'setting'; key: K; at: number; value: SyncedSettings[K] };
}[SyncedSetting];

export type ProgressChange = ReviewChange | UndoChange | HideChange | PersonalChange | SnapshotChange | SettingChange;

export interface ProgressBatch {
  /** Random, chosen by the phone: a batch sent twice is stored once */
  id: string;
  changes: ProgressChange[];
}

interface CheckpointRange {
  base: number;
  upTo: number;
  id: string;
  since: number;
}

export interface CheckpointSource extends CheckpointRange {
  changes: ProgressChange[];
}

export interface Checkpoint extends CheckpointRange {
  keep: number[];
}

export interface ProgressSyncRequest {
  format?: number;
  /** Where a checkpoint read in pages goes on, as the last answer gave it. `id` is the place of its last batch. */
  page?: { upTo: number; id?: string; after: string };
  checkpoint?: Checkpoint;
  /** The account the phone's database belongs to; refused when it is not the session's (409) */
  accountId: string;
  /** The number of the last batch this phone has from the server, 0 at first */
  cursor: number;
  /**
   * That batch's place, as the server gave it: its id and when it was saved (decision 0574). Another batch under that
   * number, the same one saved at another time, or none, means the server lost batches (a database restore) and numbers
   * them again: the answer is `reset`. A phone sends back what it got and reads nothing in it.
   */
  cursorId: string | null;
  /**
   * The id of the latest request to start as new (decision 0402, staging only) that this phone has applied, or null
   * when it has applied none. A release from before 0402 leaves it out: once the account has started as new, the
   * Worker refuses such a request (409) rather than store what that phone still holds.
   */
  erased?: string | null;
  push: ProgressBatch[];
}

/** A batch stored on the server. `changes` is checked JSON, as the Worker stored it. */
export interface PulledBatch {
  /** Its place, which a phone that stops after this batch sends as its `cursorId` */
  id: string;
  seq: number;
  v: number;
  changes: ProgressChange[];
}

export interface ProgressSyncResponse {
  automaticWaitSeconds?: number;
  source?: CheckpointSource;
  folded?: boolean;
  page?: ProgressSyncRequest['page'];
  /** The number each sent batch has on the server, also for a batch it already had */
  stored: { id: string; seq: number }[];
  /** Batches after the cursor, oldest first, without the ones this request sent */
  pull: PulledBatch[];
  /** The cursor to send next time, and the place of its batch */
  cursor: number;
  cursorId: string | null;
  /** More batches wait after this answer */
  more: boolean;
  /**
   * The server has no batch at the phone's place: it lost batches (a database restore). Nothing was
   * stored; the phone sends its whole history again and reads from 0.
   */
  reset?: true;
  /**
   * An administrator made the account start as new since this phone last looked (decision 0402, staging only). Nothing
   * was stored; the phone empties its own copy, keeps this id and opens on the welcome. Never sent with `reset`.
   */
  erased?: string;
}

// ---------- Checks shared by the Worker and the app ----------

const CARD_ID = /^[A-Za-z0-9._:-]{1,100}$/;
const PERSONAL_ID = /^u-[A-Za-z0-9-]{1,80}$/;
const BATCH_ID = /^[A-Za-z0-9_-]{16,64}$/;
/** A batch's id, and the id of a request to start as new (decision 0402) */
export const isRandomId = (v: unknown): v is string => typeof v === 'string' && BATCH_ID.test(v);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const STATUS_WORD = /^[a-z]{1,20}$/;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const int = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const num = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const time = (v: unknown): v is number => int(v, EARLIEST, LATEST);
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;

export function parseMemory(v: unknown): WireMemory | null {
  if (!isObj(v)) return null;
  const { s, d, due, last, st, ss, reps, lapses, sd, ls } = v;
  if (!num(s, 0, 1e9) || !num(d, 0, 1e9) || !int(due, EARLIEST, LATEST_DUE)) return null;
  if (last !== null && !time(last)) return null;
  if (st !== 0 && st !== 1 && st !== 2 && st !== 3) return null;
  if (typeof ss !== 'string' || !STATUS_WORD.test(ss)) return null;
  if (!int(reps, 0, 1e7) || !int(lapses, 0, 1e7) || !int(sd, 0, 1e6) || !int(ls, 0, 1000)) return null;
  return { s, d, due, last, st, ss, reps, lapses, sd, ls };
}

function parsePersonal(v: unknown): WirePersonal | null {
  if (!isObj(v)) return null;
  const { term, meaning, note, status, createdAt } = v;
  if (!text(term, 500) || !text(meaning, 2000) || !text(note, 4000) || typeof v.private !== 'boolean') return null;
  if (!PERSONAL_STATUSES.includes(status as PersonalStatus) || !time(createdAt)) return null;
  return { term, meaning, note, private: v.private, status: status as PersonalStatus, createdAt };
}

const bool = (v: unknown) => (typeof v === 'boolean' ? v : undefined);
const oneOf =
  <T>(choices: readonly T[]) =>
  (v: unknown) =>
    choices.includes(v as T) ? (v as T) : undefined;

/** Each setting's check: a clean copy of the value, or undefined when it is not one Settings offers */
const SETTING_VALUES: { [K in SyncedSetting]: (v: unknown) => SyncedSettings[K] | undefined } = {
  newPerDay: (v) => (int(v, 0, 500) ? v : undefined),
  maxInterval: (v) => (int(v, 1, 36_500) ? v : undefined),
  retention: (v) => (num(v, 0.5, 0.99) ? v : undefined),
  topics: (v) => {
    if (!Array.isArray(v) || !v.length || v.length > TOPIC_CHOICES.length) return undefined;
    const known = v.filter((t): t is TopicChoice => TOPIC_CHOICES.includes(t as TopicChoice));
    return known.length === v.length && new Set(known).size === known.length ? known : undefined;
  },
  confirmHide: bool,
  accent: oneOf(ACCENTS),
  speed: oneOf(SPEED_CHOICES),
  autoPlayExpression: bool,
  autoPlayMeaning: bool,
  swipeFeedback: bool,
  // Always in the same order, so two phones compare the same layout as the same text (0115)
  gestures: (v) => (isLayout(v) ? { left: v.left, right: v.right, up: v.up, down: v.down } : undefined),
  listenThink: oneOf(THINK_CHOICES),
  listenSpeed: oneOf(SPEED_CHOICES),
  listenGuidance: oneOf(GUIDANCE_CHOICES),
  listenShuffle: bool,
  listenAutoPlay: bool
};

/**
 * The format a release must read to take each setting (decision 0550): 1 for the first four (0114), 3 for the answer
 * to Hide card's question (0550) and 4 for the rest (0551). A setting added later takes the format raised for it.
 */
const SETTING_FORMAT: Readonly<Record<SyncedSetting, number>> = {
  newPerDay: 1,
  topics: 1,
  retention: 1,
  maxInterval: 1,
  confirmHide: 3,
  accent: 4,
  speed: 4,
  autoPlayExpression: 4,
  autoPlayMeaning: 4,
  swipeFeedback: 4,
  gestures: 4,
  listenThink: 4,
  listenSpeed: 4,
  listenGuidance: 4,
  listenShuffle: 4,
  listenAutoPlay: 4
};

const isSetting = (key: unknown): key is SyncedSetting => SYNCED_SETTINGS.includes(key as SyncedSetting);

/**
 * The version a phone that reads `format` sees for a stored batch or checkpoint page: its own, or PROGRESS_FORMAT
 * when it holds a change that phone's release would refuse. That release then stops before it and says it needs an
 * update, as for any newer format (0114), instead of passing the change for good (decision 0550). A release from
 * before checkpoints sends no format.
 */
export function versionFor(format: number | undefined, v: number, changes: readonly unknown[]): number {
  const reads = format ?? BATCH_FORMAT;
  if (reads >= PROGRESS_FORMAT) return v;
  const unknown = changes.some(
    (c) => isObj(c) && c.k === 'setting' && isSetting(c.key) && SETTING_FORMAT[c.key] > reads
  );
  return unknown ? PROGRESS_FORMAT : v;
}

/** The change as a clean copy with only the fields of its kind, or null when anything in it is out of range */
export function parseChange(v: unknown): ProgressChange | null {
  if (!isObj(v)) return null;
  switch (v.k) {
    case 'review': {
      const { card, at, day, grade, ms, early } = v;
      if (typeof card !== 'string' || !CARD_ID.test(card) || !time(at)) return null;
      if (typeof day !== 'string' || !DAY.test(day) || !int(grade, 1, 4) || !int(ms, 0, DAY_MS)) return null;
      if (typeof early !== 'boolean') return null;
      const before = v.before === null ? null : parseMemory(v.before);
      const after = parseMemory(v.after);
      if ((v.before !== null && !before) || !after) return null;
      return { k: 'review', card, at, day, grade: grade as ReviewChange['grade'], ms, early, before, after };
    }
    case 'undo': {
      const { card, at } = v;
      if (typeof card !== 'string' || !CARD_ID.test(card) || !time(at)) return null;
      return { k: 'undo', card, at };
    }
    case 'hide': {
      const { card, at, hidden } = v;
      if (typeof card !== 'string' || !CARD_ID.test(card) || !time(at) || typeof hidden !== 'boolean') return null;
      return { k: 'hide', card, at, hidden };
    }
    case 'personal': {
      const { id, at } = v;
      if (typeof id !== 'string' || !PERSONAL_ID.test(id) || !time(at)) return null;
      if (v.item === null) return { k: 'personal', id, at, item: null };
      const item = parsePersonal(v.item);
      return item ? { k: 'personal', id, at, item } : null;
    }
    case 'snapshot': {
      const { day, at, estimate, studied } = v;
      if (typeof day !== 'string' || !DAY.test(day) || !time(at)) return null;
      if (!num(estimate, 0, 1e7) || !int(studied, 0, 1e7)) return null;
      return { k: 'snapshot', day, at, estimate, studied };
    }
    case 'setting': {
      const { key, at } = v;
      if (!time(at) || !isSetting(key)) return null;
      // nosemgrep: javascript.lang.security.audit.unsafe-dynamic-method -- key is one of SYNCED_SETTINGS, checked above
      const value = SETTING_VALUES[key](v.value);
      return value === undefined ? null : ({ k: 'setting', key, at, value } as SettingChange);
    }
    default:
      return null;
  }
}

const encoder = new TextEncoder();

/** UTF-8 bytes of a batch's changes as JSON, the size the Worker limits */
export function changesBytes(changes: readonly ProgressChange[]): number {
  return encoder.encode(JSON.stringify(changes)).length;
}

/** A sent batch as a clean copy, or null when its id, size or any change is not acceptable */
export function parseBatch(v: unknown): ProgressBatch | null {
  if (!isObj(v) || !isRandomId(v.id)) return null;
  if (!Array.isArray(v.changes) || !v.changes.length || v.changes.length > PROGRESS_LIMITS.batchChanges) return null;
  const changes: ProgressChange[] = [];
  for (const raw of v.changes) {
    const change = parseChange(raw);
    if (!change) return null;
    changes.push(change);
  }
  return changesBytes(changes) <= PROGRESS_LIMITS.batchBytes ? { id: v.id, changes } : null;
}
