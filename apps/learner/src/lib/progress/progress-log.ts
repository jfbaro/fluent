/**
 * What study writes down for progress sync (decision 0114), in the same IndexedDB transaction as the change itself:
 * nothing is saved without its place in the queue, and nothing is queued that was not saved.
 *
 * Ratings need nothing here: the reviews store is their queue, and every review past the sent mark that did not come
 * from another phone is still to be sent. Every other change waits in the meta store under a key of its own, where
 * a newer change to the same thing replaces the older one. The keys below are new to the meta store; releases from
 * before sync never read them, so going back to one is safe.
 *
 * This module is on the way to the first card, so it stays small: sending, merging and their checks load later
 * (progress-sync.ts).
 */
import { keyOf, later } from '@fluent/shared/progress-order';
export { keyOf, later };
import { DEFAULT_TOPIC_CHOICES } from '@fluent/shared/catalog';
import { SCHEDULER_DEFAULTS } from '@fluent/shared/fsrs-settings';
import type {
  HideChange,
  PersonalChange,
  ProgressChange,
  SettingChange,
  WireMemory
} from '@fluent/shared/progress-sync';
import { SYNCED_SETTINGS, type SyncedSetting } from '@fluent/shared/synced-settings';
import type { MemoryState, PersonalExpression, Snapshot } from '../storage/db.ts';

/** A change waiting to be sent: `sync:c:<what it changes>` */
export const PENDING = 'sync:c:';
/** When a card was last hidden or shown, on this phone or another: `sync:h:<card>` */
export const SHOWN_AT = 'sync:h:';
/** A rating that was undone, so a copy of it that arrives later never counts: `sync:u:<card>@<at>` */
export const UNDONE = 'sync:u:';
/** A deleted personal expression, so a copy that arrives later never brings it back: `sync:d:<id>` */
export const DELETED = 'sync:d:';

/**
 * Asks, inside a transaction that writes the card, whether the card's personal expression was deleted on any phone.
 * Such a card keeps its ratings but never has a card again (decision 0115). Catalog cards have no such marker.
 * Read it before the request whose answer writes the card: requests answer in the order they were made.
 */
export function readDeleted(meta: IDBObjectStore, id: string): IDBRequest | null {
  return id.startsWith('u-') ? meta.get(DELETED + id) : null;
}

/** True when `readDeleted` found the marker */
export function wasDeleted(read: IDBRequest | null): boolean {
  return read !== null && read.result !== undefined;
}
/** Where sync keeps its place (progress-merge.ts SyncState) */
export const STATE_KEY = 'sync:state';
/** Batches sealed for the server and not yet confirmed: sent again, unchanged, until they are */
export const OUT_KEY = 'sync:out';
/**
 * Set once every rating from before sync has its memory after it and everything else this phone holds is queued. A
 * restored backup and a server that lost batches clear it, and the next round does it all again.
 */
export const SEEDED_KEY = 'sync:seeded';

export function toWire(m: MemoryState): WireMemory {
  return {
    s: m.stability,
    d: m.difficulty,
    due: m.dueAt.getTime(),
    last: m.lastReviewAt ? m.lastReviewAt.getTime() : null,
    st: m.state,
    ss: m.scheduleStatus,
    reps: m.reps,
    lapses: m.lapses,
    sd: m.scheduledDays,
    ls: m.learningStep
  };
}

export function fromWire(w: WireMemory, cardId: string): MemoryState {
  return {
    stability: w.s,
    difficulty: w.d,
    dueAt: new Date(w.due),
    lastReviewAt: w.last === null ? null : new Date(w.last),
    state: w.st,
    scheduleStatus: w.ss,
    cardId,
    reps: w.reps,
    lapses: w.lapses,
    scheduledDays: w.sd,
    learningStep: w.ls
  };
}

/**
 * The time of a change made here: this phone's clock, or just after the time it already holds for the same thing. The
 * most recent change wins on every phone (decision 0115), so a phone whose clock runs behind must not stamp the
 * learner's latest choice earlier than the one it replaces (R391).
 */
export function changeAt(now: number, held: number | undefined): number {
  return held === undefined || held < now ? now : held + 1;
}

/** A card's latest rating, whose memory after it is the card's schedule on every phone (decision 0115) */
export function latestRating<T extends { at: number }>(ratings: readonly T[]): T | undefined {
  let last: T | undefined;
  for (const r of ratings) if (!last || r.at > last.at) last = r;
  return last;
}

/** Queues changes in a transaction that has the meta store */
export function queue(tx: IDBTransaction, ...changes: ProgressChange[]): void {
  const meta = tx.objectStore('meta');
  for (const change of changes) meta.put(change, PENDING + keyOf(change));
}

/** A card hidden or shown again at `at`, queued with its time */
export function queueShown(tx: IDBTransaction, card: string, hidden: boolean, at: number): void {
  const change: HideChange = { k: 'hide', card, at, hidden };
  queue(tx, change);
  tx.objectStore('meta').put(at, SHOWN_AT + card);
}

/** An undone rating: queued, and remembered so a copy of the rating that comes back is left out */
export function queueUndone(tx: IDBTransaction, card: string, at: number): void {
  queue(tx, { k: 'undo', card, at });
  tx.objectStore('meta').put(true, `${UNDONE}${card}@${at}`);
}

/** The saved form of a personal expression, marked as queued */
export function personalQueued(record: PersonalExpression): PersonalExpression {
  return { ...record, loggedAt: record.updatedAt };
}

export function personalChange(m: PersonalExpression): PersonalChange {
  const { term, meaning, note, status, createdAt } = m;
  return {
    k: 'personal',
    id: m.id,
    at: m.updatedAt,
    item: { term, meaning, note, private: m.private, status, createdAt }
  };
}

/** A personal expression deleted at `at`: queued, and remembered so it is never brought back */
export function queueDeleted(tx: IDBTransaction, id: string, at: number): void {
  queue(tx, { k: 'personal', id, at, item: null });
  tx.objectStore('meta').put(at, DELETED + id);
}

export function snapshotChange(s: Required<Snapshot>): ProgressChange {
  return { k: 'snapshot', day: s.day, at: s.at, estimate: s.estimate, studied: s.studied };
}

/**
 * The time given to a study setting chosen before sync, which saved none: older than any choice made since, so a
 * choice made on a phone with sync always wins over it (decision 0115)
 */
export const LEGACY_AT = Date.UTC(2020, 0, 1);

/** When each synced study setting was last chosen on this phone, from Settings (settings.svelte.ts) */
export type SettingTimes = Partial<Record<SyncedSetting, number>>;

function isDefaultSetting(key: SyncedSetting, value: unknown): boolean {
  switch (key) {
    case 'newPerDay':
      return value === SCHEDULER_DEFAULTS.newCardsPerDay;
    case 'retention':
      return value === SCHEDULER_DEFAULTS.desiredRetention;
    case 'maxInterval':
      return value === SCHEDULER_DEFAULTS.maximumIntervalDays;
    case 'topics':
      return (
        Array.isArray(value) &&
        value.length === DEFAULT_TOPIC_CHOICES.length &&
        DEFAULT_TOPIC_CHOICES.every((t) => value.includes(t))
      );
    case 'confirmHide':
      return value === true;
  }
}

/**
 * When a study setting counts as chosen on this phone: its time, or for one chosen before sync LEGACY_AT, or never
 * (-Infinity) when it still has the default, so any choice from another phone wins over it
 */
export function settingAt(key: SyncedSetting, value: unknown, times: SettingTimes | undefined): number {
  return times?.[key] ?? (isDefaultSetting(key, value) ? -Infinity : LEGACY_AT);
}

/**
 * The study settings from other phones that win over this phone's: chosen later, or at the same time with the
 * larger value as JSON. `current` holds this phone's settings and when each was chosen.
 */
export function winningSettings(
  current: Partial<Record<SyncedSetting, unknown>> & { syncAt?: SettingTimes },
  changes: readonly SettingChange[]
): SettingChange[] {
  return changes.filter((change) => {
    const value = current[change.key];
    const mine = { k: 'setting', key: change.key, at: settingAt(change.key, value, current.syncAt), value };
    return later<{ at: number }>(mine, change) === change;
  });
}

/**
 * The settings chosen on this phone before they followed the account, with no time yet: before sync, or before a
 * release added them to the list, as the answer to Hide card's question (decision 0550). Each goes once with
 * LEGACY_AT, so a choice made since on any phone still wins over it, and a phone that never chose one sends nothing.
 */
export function chosenBeforeSync(
  current: Partial<Record<SyncedSetting, unknown>> & { syncAt?: SettingTimes }
): SettingChange[] {
  return SYNCED_SETTINGS.filter(
    (key) => current[key] !== undefined && current.syncAt?.[key] === undefined && !isDefaultSetting(key, current[key])
  ).map((key) => settingChange(key, current[key] as never, LEGACY_AT));
}

export function settingChange<K extends SettingChange['key']>(
  key: K,
  value: Extract<SettingChange, { key: K }>['value'],
  at: number
): SettingChange {
  return { k: 'setting', key, at, value } as SettingChange;
}

let listener: (() => void) | null = null;

/** Progress sync listens here once it has loaded, so this module never imports it */
export function onQueued(fn: (() => void) | null): void {
  listener = fn;
}

/** Tells progress sync that something new waits to be sent */
export function queued(): void {
  listener?.();
}
