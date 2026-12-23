/**
 * The scheduler Fluent puts together from the library's FSRS-6 parts (decision 0585) against the library's own
 * `DefaultScheduler`, which every release before it used: any history of ratings gets the same schedule from both, to
 * the last field, also when it goes on from a card an older release saved. An update of the library that schedules
 * through other parts fails here before it reaches a learner's cards.
 */
import * as fc from 'fast-check';
import { DefaultScheduler } from 'ts-fsrs';
import { expect, it } from 'vitest';
import { SCHEDULER_DEFAULTS } from '../../packages/shared/src/fsrs-settings.ts';
import { DAY_MS, MINUTE_MS } from '../../packages/shared/src/time.ts';
import { parseMemory } from '../../packages/shared/src/progress-sync.ts';
import { fromWire, toWire } from '../../apps/learner/src/lib/progress/progress-log.ts';
import type { MemoryState } from '../../apps/learner/src/lib/storage/db.ts';
import { retrievability, review } from '../../apps/learner/src/lib/study/scheduler.ts';
import { runs } from './property-runs.ts';

const RATED_FROM = Date.UTC(2026, 0, 1);

const rating = fc.record({
  minutes: fc.oneof(fc.integer({ min: 0, max: 30 }), fc.integer({ min: 0, max: 400 * 24 * 60 })),
  grade: fc.constantFrom<1 | 3 | 4>(1, 3, 4)
});
type Rating = { minutes: number; grade: 1 | 3 | 4 };
const history = fc.array(rating, { minLength: 1, maxLength: 12 });

/** Every choice an account can hold (`SETTING_VALUES` in progress-sync.ts), those Settings offers more often */
const choices = fc.record({
  retention: fc.oneof(fc.constantFrom(0.8, 0.85, 0.9, 0.95, 0.97), fc.double({ min: 0.5, max: 0.99, noNaN: true })),
  maxInterval: fc.oneof(fc.constantFrom(30, 180, 365, 36_500), fc.integer({ min: 1, max: 36_500 }))
});
type Choices = { retention: number; maxInterval: number };
const cardId = fc.string({ minLength: 1, maxLength: 12 });

/** What every release up to decision 0585 scheduled with. Only the learning steps ever changed (decision 0057). */
const libraryScheduler = (
  { retention, maxInterval }: Choices,
  learningSteps: readonly ('1m' | '10m')[] = SCHEDULER_DEFAULTS.learningSteps
) =>
  DefaultScheduler({
    version: 'FSRS-6',
    desiredRetention: retention,
    maximumInterval: maxInterval,
    enableFuzz: true,
    enableShortTerm: true,
    learningSteps: [...learningSteps],
    relearningSteps: [...SCHEDULER_DEFAULTS.relearningSteps]
  });
type LibraryCard = ReturnType<Awaited<ReturnType<typeof libraryScheduler>>['newCard']>;

/** Rates on from `saved` with both, and compares the chance of recall before each rating and every field after it */
async function expectSameSchedule(
  saved: MemoryState | null,
  id: string,
  from: number,
  ratings: Rating[],
  set: Choices
) {
  const library = await libraryScheduler(set);
  let now = from;
  let ours = saved;
  let theirs = (saved ?? library.newCard({ now: new Date(now), cardId: id })) as LibraryCard;
  for (const { minutes, grade } of ratings) {
    now += minutes * MINUTE_MS;
    const known = ours?.lastReviewAt && ours.state !== 0;
    expect(retrievability(ours, now, set.retention, set.maxInterval)).toBe(
      known ? library.model.forgettingCurve(theirs, (now - ours!.lastReviewAt!.getTime()) / DAY_MS) : 0
    );
    ours = review(ours, id, grade, now, set.retention, set.maxInterval);
    theirs = library.review({ card: theirs, grade, now: new Date(now) }).card;
    expect(ours).toEqual(theirs);
  }
}

it('gives any history the schedule of the library’s own FSRS-6 scheduler (C-STUDY-11)', async () => {
  await fc.assert(
    fc.asyncProperty(history, choices, cardId, (ratings, set, id) =>
      expectSameSchedule(null, id, RATED_FROM, ratings, set)
    ),
    runs(300)
  );
});

/** The ways a card saved by an older release reaches this one: on the same phone, from the account, from a backup */
const carried: Record<string, (m: MemoryState) => MemoryState> = {
  phone: (m) => structuredClone(m),
  account: (m) => fromWire(parseMemory(JSON.parse(JSON.stringify(toWire(m))))!, m.cardId),
  backup: (m) => {
    const read = JSON.parse(JSON.stringify(m)) as MemoryState;
    return { ...read, dueAt: new Date(read.dueAt), lastReviewAt: read.lastReviewAt && new Date(read.lastReviewAt) };
  }
};

it('goes on from a card any older release saved, wherever it was kept, with the same schedule (C-STUDY-11)', async () => {
  await fc.assert(
    fc.asyncProperty(
      history,
      history,
      choices,
      choices,
      fc.constantFrom<readonly ('1m' | '10m')[]>(['1m', '10m'], ['10m']),
      fc.constantFrom(...Object.keys(carried)),
      cardId,
      async (before, after, setBefore, set, steps, way, id) => {
        const older = await libraryScheduler(setBefore, steps);
        let now = RATED_FROM;
        let card = older.newCard({ now: new Date(now), cardId: id });
        for (const { minutes, grade } of before) {
          now += minutes * MINUTE_MS;
          card = older.review({ card, grade, now: new Date(now) }).card;
        }
        await expectSameSchedule(carried[way]!(card as unknown as MemoryState), id, now, after, set);
      }
    ),
    runs(300)
  );
});
