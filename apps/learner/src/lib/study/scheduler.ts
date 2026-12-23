/**
 * FSRS-6 scheduling and the daily plan. Pure functions over card states so they can be unit tested.
 * Grades: Knew it 3 and Missed it 1 (decision 0030, `OUTCOMES` in @fluent/shared/fsrs-settings); a 4 (Effortless)
 * comes only from history saved before 0030.
 */
import {
  dateChrono,
  defineScheduler,
  schedulerDesiredRetentionMiddleware,
  schedulerFuzzingMiddleware,
  schedulerLearningStepsMiddleware,
  schedulerMaximumIntervalMiddleware,
  schedulerMonotonicIntervalMiddleware,
  schedulerScheduledDaysMiddleware,
  schedulerStatsMiddleware
} from 'ts-fsrs';
import { FSRS6Model, FSRS6_DEFAULT_WEIGHTS } from 'ts-fsrs/models/fsrs-6';
import { SCHEDULER_DEFAULTS } from '@fluent/shared/fsrs-settings';
import type { CardState, MemoryState } from '../storage/db.ts';
import { hash32 } from '../seeded.ts';
import { dayKey, endOfDay, startOfDay } from '../local-day.ts';
import { HOUR_MS, DAY_MS } from '@fluent/shared/time';

/**
 * The library's own FSRS-6 scheduler, put together here from its parts. Its `DefaultScheduler` does the same, but picks
 * the model by name, so a phone would carry the five it never uses in its launch files (decision 0585). The order
 * is the library's, and tests/properties/scheduler-library.test.ts holds both to the same schedules.
 */
const FSRS6 = defineScheduler({ model: FSRS6Model, chrono: dateChrono }).use(
  schedulerDesiredRetentionMiddleware,
  schedulerFuzzingMiddleware,
  schedulerStatsMiddleware,
  schedulerScheduledDaysMiddleware,
  schedulerLearningStepsMiddleware,
  schedulerMaximumIntervalMiddleware,
  schedulerMonotonicIntervalMiddleware
);

const createScheduler = (desiredRetention: number, maximumInterval: number) =>
  FSRS6.create({
    config: {
      desiredRetention,
      maximumInterval,
      enableFuzz: true,
      enableShortTerm: true,
      weights: [...FSRS6_DEFAULT_WEIGHTS],
      numRelearningSteps: SCHEDULER_DEFAULTS.relearningSteps.length,
      learningSteps: [...SCHEDULER_DEFAULTS.learningSteps],
      relearningSteps: [...SCHEDULER_DEFAULTS.relearningSteps]
    }
  });

const cache = new Map<string, ReturnType<typeof createScheduler>>();

function scheduler(retention: number, maxInterval: number) {
  const key = `${retention}:${maxInterval}`;
  let s = cache.get(key);
  if (!s) cache.set(key, (s = createScheduler(retention, maxInterval)));
  return s;
}

export function review(
  memory: MemoryState | null,
  cardId: string,
  grade: 1 | 3 | 4,
  now: number,
  retention: number,
  maxInterval: number
): MemoryState {
  const s = scheduler(retention, maxInterval);
  const current = memory ?? (s.newCard({ now: new Date(now), cardId }) as unknown as MemoryState);
  const result = s.review({ card: current as never, grade, now: new Date(now) });
  return { ...(result.card as unknown as MemoryState) };
}

/** Probability of recall now. Zero for never-reviewed cards. */
export function retrievability(
  memory: MemoryState | null,
  now: number,
  retention: number,
  maxInterval: number
): number {
  if (!memory || memory.state === 0 || !memory.lastReviewAt) return 0;
  const s = scheduler(retention, maxInterval);
  const elapsed = Math.max(0, (now - memory.lastReviewAt.getTime()) / DAY_MS);
  return s.model.forgettingCurve({ stability: memory.stability, difficulty: memory.difficulty } as never, elapsed);
}

const isLearning = (m: MemoryState) => m.state === 1 || m.state === 3;

/** A planned card is finished for today once it was reviewed today and is not waiting on a learning step today. */
export function isDoneToday(state: CardState | undefined, now: number): boolean {
  const m = state?.memory;
  if (!m || !m.lastReviewAt) return false;
  if (m.lastReviewAt.getTime() < startOfDay(now)) return false;
  return !isLearning(m) || m.dueAt.getTime() > endOfDay(now);
}

/** Due means: a review card due by the end of today, or a learning card due now. */
export function isDue(state: CardState | undefined, now: number): boolean {
  const m = state?.memory;
  if (!m || state?.hidden) return false;
  if (isLearning(m)) return m.dueAt.getTime() <= now;
  return m.state === 2 && m.dueAt.getTime() <= endOfDay(now) && !isDoneToday(state, now);
}

export interface PlanInput {
  states: Map<string, CardState>;
  /**
   * The next `count` new cards, never studied or hidden: personal expressions first, then the catalog at the
   * learner's level (decision 0082)
   */
  newCards: (count: number) => string[];
  newPerDay: number;
  introducedToday: number;
  now: number;
  /** New cards the learner asked for today beyond the daily limit, with Learn more on All done (decision 0057) */
  more?: number;
  cap?: number;
}

/** The first `count` cards in `newOrder` that were never studied or hidden, leaving out those in `skip` */
export function nextNewCards(
  newOrder: readonly string[],
  states: Map<string, CardState>,
  count: number,
  skip: ReadonlySet<string> = new Set()
): string[] {
  const fresh: string[] = [];
  for (const id of newOrder) {
    if (fresh.length >= count) break;
    const s = states.get(id);
    if (s?.hidden || s?.memory || skip.has(id)) continue;
    fresh.push(id);
  }
  return fresh;
}

/** Today's plan: due cards first, then new ones up to the daily limit plus any rounds asked for, within the cap */
export function buildPlan({
  states,
  newCards,
  newPerDay,
  introducedToday,
  now,
  more = 0,
  cap = SCHEDULER_DEFAULTS.dailyCap
}: PlanInput): string[] {
  const due = [...states.values()]
    .filter(
      (s) =>
        !s.hidden &&
        s.memory &&
        s.memory.state !== 0 &&
        (isDue(s, now) || (isLearning(s.memory) && s.memory.dueAt.getTime() <= endOfDay(now)))
    )
    .sort((a, b) => a.memory!.dueAt.getTime() - b.memory!.dueAt.getTime())
    .map((s) => s.id)
    .slice(0, cap);
  const allowance = Math.max(0, Math.min(newPerDay + more - introducedToday, cap + more - due.length));
  return allowance > 0 ? [...due, ...newCards(allowance)] : due;
}

/** Adds cards that became due after the plan was made (for example yesterday's learning steps). */
export function extendPlan(plan: string[], states: Map<string, CardState>, now: number): string[] {
  const inPlan = new Set(plan);
  const extra = [...states.values()].filter((s) => !inPlan.has(s.id) && isDue(s, now)).map((s) => s.id);
  return extra.length ? [...plan, ...extra] : plan;
}

/** The next card, marked early when it is a learning step shown before its time; or the end of the plan */
export type Next = { kind: 'card'; id: string; early: boolean } | { kind: 'done' } | { kind: 'empty' };

/** Whether the card was rated today, whatever the rating */
export function answeredToday(state: CardState | undefined, now: number): boolean {
  const at = state?.memory?.lastReviewAt;
  return !!at && at.getTime() >= startOfDay(now);
}

/**
 * Cards rated today that come back today: missed, so still on a learning step today, and shown fewer times than
 * the daily most (decision 0070). `rated` lists today's ratings, oldest first.
 */
function returningCards(
  candidates: readonly string[],
  states: Map<string, CardState>,
  now: number,
  rated: readonly string[]
): string[] {
  return candidates.filter((id) => {
    const s = states.get(id);
    const m = s?.memory;
    if (!m || !isLearning(m) || !answeredToday(s, now) || isDoneToday(s, now)) return false;
    return showsToday(id, rated) < SCHEDULER_DEFAULTS.maxShowsPerDay;
  });
}

const showsToday = (id: string, rated: readonly string[]) => rated.reduce((n, r) => (r === id ? n + 1 : n), 0);

/** How many other cards were rated since `id` was, counting every rating today when it was not rated today */
function ratedSince(id: string, rated: readonly string[]): number {
  const last = rated.lastIndexOf(id);
  return last < 0 ? rated.length : rated.length - 1 - last;
}

/**
 * The returning card to show now, or null when none may come yet. A card waits until `returnGap` other cards were
 * shown since it was rated, or as many as can come between when fewer are left, and never comes twice in a row;
 * its learning step falling due lets it come anyway. Among those that may come, the order is shuffled for the day
 * (decision 0070).
 */
function nextReturning(
  returning: readonly string[],
  states: Map<string, CardState>,
  now: number,
  rated: readonly string[]
): string | null {
  const gap = Math.max(1, Math.min(SCHEDULER_DEFAULTS.returnGap, returning.length - 1));
  const day = dayKey(now);
  let best: { id: string; key: number } | null = null;
  for (const id of returning) {
    const due = states.get(id)!.memory!.dueAt.getTime() <= now;
    if (!due && ratedSince(id, rated) < gap) continue;
    const key = hash32(`${day}:${id}:${showsToday(id, rated)}`);
    if (!best || key < best.key) best = { id, key };
  }
  return best?.id ?? null;
}

/**
 * Chooses the next card (decision 0070). First every card of the round once: learning steps left from an earlier
 * day, due reviews, then new cards, in plan order. Then the cards missed today, shuffled, each after other cards and
 * at most `maxShowsPerDay` times a day. Studying never stops to wait (decision 0057): a missed card may come before its
 * step is due, as an early review, and one that cannot come back yet waits for a later visit or the next day.
 * `rated` lists today's ratings, oldest first. With `comeBack` false the round ends before the missed cards: Study shows
 * them only when the learner asks (decision 0370, `missedToReview`).
 */
export function pickNext(
  plan: readonly string[],
  states: Map<string, CardState>,
  now: number,
  rated: readonly string[] = [],
  exclude: ReadonlySet<string> = new Set(),
  { comeBack = true }: { comeBack?: boolean } = {}
): Next {
  const candidates = plan.filter((id) => !exclude.has(id) && !states.get(id)?.hidden);
  if (candidates.length === 0) return plan.length === 0 ? { kind: 'empty' } : { kind: 'done' };
  let stepLeft: { id: string; due: number } | null = null;
  let reviewDue: string | null = null;
  let fresh: string | null = null;
  for (const id of candidates) {
    const s = states.get(id);
    const m = s?.memory;
    if (!m || m.state === 0) {
      if (!m || !m.lastReviewAt) fresh ??= id;
      continue;
    }
    if (answeredToday(s, now) || isDoneToday(s, now)) continue;
    const due = m.dueAt.getTime();
    if (isLearning(m)) {
      if (due <= endOfDay(now) && (!stepLeft || due < stepLeft.due)) stepLeft = { id, due };
    } else if (due <= endOfDay(now)) {
      reviewDue ??= id;
    }
  }
  if (stepLeft) return { kind: 'card', id: stepLeft.id, early: stepLeft.due > now };
  if (reviewDue) return { kind: 'card', id: reviewDue, early: false };
  if (fresh) return { kind: 'card', id: fresh, early: false };
  // Study ends the round here and lets the learner ask for the missed cards (decision 0370)
  if (!comeBack) return { kind: 'done' };
  const back = nextReturning(returningCards(candidates, states, now, rated), states, now, rated);
  if (back) return { kind: 'card', id: back, early: states.get(back)!.memory!.dueAt.getTime() > now };
  return { kind: 'done' };
}

/**
 * The missed cards that may come back today, for the review the learner asks for at the end of a round (decision 0370):
 * each once, in the order they were last rated, so the card missed most recently comes last.
 */
export function missedToReview(
  plan: readonly string[],
  states: Map<string, CardState>,
  now: number,
  rated: readonly string[] = []
): string[] {
  const candidates = plan.filter((id) => !states.get(id)?.hidden);
  return returningCards(candidates, states, now, rated).sort((a, b) => rated.lastIndexOf(a) - rated.lastIndexOf(b));
}

/**
 * Today's count (decision 0070): every card of the plan rated today counts as done, whatever the rating, and
 * `again` is how many of them come back today because they were missed. Hidden cards leave the count.
 */
export function countProgress(
  plan: readonly string[],
  states: Map<string, CardState>,
  now: number,
  rated: readonly string[] = []
): { done: number; total: number; again: number } {
  let total = 0;
  let done = 0;
  const shown: string[] = [];
  for (const id of plan) {
    const s = states.get(id);
    if (s?.hidden) continue;
    total++;
    if (answeredToday(s, now)) {
      done++;
      shown.push(id);
    }
  }
  return { done, total, again: returningCards(shown, states, now, rated).length };
}

/**
 * When the next card falls due after `now`, for All done. A card shown as often as a day allows comes back the next
 * day, whatever its learning step says.
 */
export function whenNextDue(states: Map<string, CardState>, now: number, rated: readonly string[] = []): number | null {
  let min: number | null = null;
  for (const s of states.values()) {
    const m = s.memory;
    if (s.hidden || !m || m.state === 0) continue;
    let due = m.dueAt.getTime();
    const usedUp =
      isLearning(m) && answeredToday(s, now) && showsToday(s.id, rated) >= SCHEDULER_DEFAULTS.maxShowsPerDay;
    if (usedUp) due = Math.max(due, endOfDay(now) + 1);
    if (due > now && (min === null || due < min)) min = due;
  }
  return min;
}

/** The days ahead whose reviews a round of extra new cards must leave room in (decision 0110) */
export const ROOM_DAYS = 7;

/**
 * Whether another round of `round` new cards fits after today's plan (decision 0110), Anki's rule in one check: every
 * new card brings reviews on the days after, and new cards stop before the reviews pile up. There is room when no
 * card due today is left unanswered (a backlog is caught up first), and when each of the next `ROOM_DAYS` days still
 * has room for the whole round under the daily cap, even if all its cards fell due that same day.
 */
export function roomForMore(
  states: Map<string, CardState>,
  now: number,
  round: number = SCHEDULER_DEFAULTS.moreNewCards,
  cap: number = SCHEDULER_DEFAULTS.dailyCap
): boolean {
  const today = endOfDay(now);
  const ahead = new Map<string, number>();
  const start = startOfDay(now);
  // Noon of each day, so a change of clocks never skips or repeats a day
  for (let d = 1; d <= ROOM_DAYS; d++) ahead.set(dayKey(start + d * DAY_MS + 12 * HOUR_MS), 0);
  for (const s of states.values()) {
    const m = s.memory;
    if (s.hidden || !m || m.state === 0) continue;
    const due = m.dueAt.getTime();
    if (due <= today) {
      if (!answeredToday(s, now)) return false;
      continue;
    }
    const key = dayKey(due);
    const n = ahead.get(key);
    if (n === undefined) continue;
    if (n + 1 + round > cap) return false;
    ahead.set(key, n + 1);
  }
  return true;
}

/** Numbers about the plan and the library for usage statistics; no card ids leave this function. */
export function studyContext(
  plan: string[],
  states: Map<string, CardState>,
  now: number
): { planSize: number; overdue: number; learned: number } {
  const today = startOfDay(now);
  let overdue = 0;
  let learned = 0;
  for (const s of states.values()) {
    const m = s.memory;
    if (s.hidden || !m || m.state === 0) continue;
    if (m.state === 2) learned++;
    if (m.dueAt.getTime() < today) overdue++;
  }
  return { planSize: plan.length, overdue, learned };
}
