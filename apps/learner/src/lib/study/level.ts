/**
 * The learner's level (docs/decisions/0082-new-cards-at-the-learners-level.md): one number on the scale of the
 * catalog's difficulty bands, measured from how the learner answers new cards the first time they see them.
 *
 * It is the one-parameter IRT (Rasch) model fitted one answer at a time, which is the Elo update: the chance of
 * knowing a card is `1 / (1 + 10 ** ((anchor - rating) / 400))`, and each first answer moves the rating by K times
 * the surprise. Every learner starts at the top and comes down (top-down placement), quickly for the first cards and
 * slowly once the level is known, with a short faster window after a week. Only a card's first answer counts: the
 * spaced-repetition scheduler alone decides when cards come back, and reviews never move the level.
 *
 * Pure functions over plain values, so the same history always gives the same level.
 */
import type { MemoryState, ReviewRecord } from '../storage/db.ts';
import { DAY_MS } from '@fluent/shared/time';

/** A difficulty band, as the catalog grades cards: 1 basic, 2 medium, 3 difficult, 4 very difficult */
export type Band = 1 | 2 | 3 | 4;
export const BANDS: readonly Band[] = [1, 2, 3, 4];

/** The numbers of decision 0082 */
export const LEVEL_RULES = {
  /** Each band's place on the rating scale */
  anchors: { 1: 1000, 2: 1250, 3: 1500, 4: 1750 } as Readonly<Record<Band, number>>,
  /** Where every learner starts: the top band, so placement comes down */
  start: 1750,
  lowest: 850,
  highest: 1950,
  /** First answers that place a new learner, with the largest steps */
  placementCards: 10,
  /** First answers after which steps are smallest */
  steadyAfterCards: 25,
  placementK: 160,
  transitionK: 64,
  steadyK: 32,
  /** Time since the last calibration after which a few larger steps follow the learner's progress */
  recalibrateAfterMs: 7 * DAY_MS,
  recalibrationCards: 5,
  recalibrationK: 64,
  /** Where the shown level changes, from the top: very difficult, difficult, medium; below is basic */
  shownFrom: { 4: 1625, 3: 1375, 2: 1125 } as Readonly<Record<2 | 3 | 4, number>>
} as const;

/** Where the learner's level is kept in their own database: the meta record under this key */
export const LEVEL_KEY = 'level';

/** The learner's level, kept in their own database (LEVEL_KEY) and never uploaded (decision 0002) */
export interface Level {
  /** The rating, from LEVEL_RULES.lowest to LEVEL_RULES.highest */
  rating: number;
  /** New cards with a band answered for the first time */
  cardsRated: number;
  /** First answers left in the current recalibration window */
  recalibrationRemaining: number;
  /** When placement began or the latest recalibration window opened, epoch ms; null before the first answer */
  lastCalibratedAt: number | null;
}

export const START_LEVEL: Readonly<Level> = {
  rating: LEVEL_RULES.start,
  cardsRated: 0,
  recalibrationRemaining: 0,
  lastCalibratedAt: null
};

/** The chance that a learner at `rating` knows a card whose band sits at `anchor` */
export function expectedSuccess(rating: number, anchor: number): number {
  return 1 / (1 + 10 ** ((anchor - rating) / 400));
}

/**
 * What a first answer says: 1 for Knew it or Mastered (FSRS Good and Easy), 0 for Missed it (Again). Fluent
 * offers no Hard (decision 0030); a 2 from elsewhere would count as half.
 */
export function outcomeOf(grade: 1 | 2 | 3 | 4): number {
  return grade === 1 ? 0 : grade === 2 ? 0.5 : 1;
}

/** Whether a rating is a card's first answer: the card had no memory state before it */
export function isFirstAnswer(before: MemoryState | null | undefined): boolean {
  return !before || before.state === 0;
}

/** How far the next first answer may move the rating */
export function stepSize(level: Level): number {
  const base =
    level.cardsRated < LEVEL_RULES.placementCards
      ? LEVEL_RULES.placementK
      : level.cardsRated < LEVEL_RULES.steadyAfterCards
        ? LEVEL_RULES.transitionK
        : LEVEL_RULES.steadyK;
  return level.recalibrationRemaining > 0 ? Math.max(base, LEVEL_RULES.recalibrationK) : base;
}

const clamp = (value: number) => Math.min(LEVEL_RULES.highest, Math.max(LEVEL_RULES.lowest, value));

/**
 * The level after a card of `band` was answered for the first time at `at`. A week or more after the last
 * calibration, this answer opens a window of a few larger steps first.
 */
export function rateFirstAnswer(level: Level, band: Band, grade: 1 | 2 | 3 | 4, at: number): Level {
  let { recalibrationRemaining, lastCalibratedAt } = level;
  if (lastCalibratedAt === null) lastCalibratedAt = at;
  else if (recalibrationRemaining === 0 && at - lastCalibratedAt >= LEVEL_RULES.recalibrateAfterMs) {
    recalibrationRemaining = LEVEL_RULES.recalibrationCards;
    lastCalibratedAt = at;
  }
  const k = stepSize({ ...level, recalibrationRemaining });
  const surprise = outcomeOf(grade) - expectedSuccess(level.rating, LEVEL_RULES.anchors[band]);
  return {
    rating: clamp(level.rating + k * surprise),
    cardsRated: level.cardsRated + 1,
    recalibrationRemaining: Math.max(0, recalibrationRemaining - 1),
    lastCalibratedAt
  };
}

/**
 * The level after a rating, or null when the rating leaves it as it is: a review of a card answered before, or a card
 * without a band. Study saves the result with the rating (decision 0082).
 */
export function levelAfterRating(
  level: Level,
  before: MemoryState | null | undefined,
  band: Band | undefined,
  grade: 1 | 2 | 3 | 4,
  at: number
): Level | null {
  return band && isFirstAnswer(before) ? rateFirstAnswer(level, band, grade, at) : null;
}

/** The band a rating shows as: the learner's level in words */
export function shownBand(rating: number): Band {
  const from = LEVEL_RULES.shownFrom;
  return rating >= from[4] ? 4 : rating >= from[3] ? 3 : rating >= from[2] ? 2 : 1;
}

/** Whether the first new cards are still placing the learner */
export function placing(level: Level): boolean {
  return level.cardsRated < LEVEL_RULES.placementCards;
}

/**
 * The level the saved ratings give: every card's first answer, oldest first, through `rateFirstAnswer`. For a learner
 * who studied before levels existed and after a backup is restored, so the level always agrees with the history.
 * Cards `bandOf` has no band for (personal expressions, ungraded cards) leave it as it is.
 */
export function levelFromHistory(
  reviews: readonly Pick<ReviewRecord, 'cardId' | 'grade' | 'at' | 'before'>[],
  bandOf: (cardId: string) => Band | undefined
): Level {
  const seen = new Set<string>();
  let level: Level = { ...START_LEVEL };
  for (const r of [...reviews].sort((a, b) => a.at - b.at)) {
    if (seen.has(r.cardId)) continue;
    seen.add(r.cardId);
    level = levelAfterRating(level, r.before, bandOf(r.cardId), r.grade, r.at) ?? level;
  }
  return level;
}
