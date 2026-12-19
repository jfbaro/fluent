/**
 * Scheduling defaults (docs/product/requirements.md, Scheduling). One learning step: Knew it finishes a new card for
 * today (decision 0057). A missed card comes back once every card of the round has had its turn, with other cards
 * between, and at most a few times a day (decision 0070).
 */
import { MINUTE_MS } from './time.ts';
export const SCHEDULER_DEFAULTS = {
  desiredRetention: 0.9,
  maximumIntervalDays: 365,
  newCardsPerDay: 10,
  /** New cards that Learn more on All done adds to today's plan (decision 0057) */
  moreNewCards: 10,
  dailyCap: 100,
  learningSteps: ['10m'] as const,
  relearningSteps: ['10m'] as const,
  /** Other cards shown before a missed card comes back, or as many as are left when fewer (decision 0070) */
  returnGap: 4,
  /** The most times a card shows in a day; a card still missed then comes back the next day (decision 0070) */
  maxShowsPerDay: 3,
  resumeToRecallAfterMs: 2 * MINUTE_MS
};

/** The new-card counts Settings offers, and the only ones Progress suggests (decision 0065) */
export const NEW_PER_DAY_CHOICES = [0, 5, 10, 15, 20, 30] as const;

/**
 * The ratings and their FSRS grades. Knew it is Good (3) and Missed it is Again (1)
 * (docs/decisions/0030-two-grade-study-card.md). Mastered, the swipe up, is Easy (4): the card counts as
 * recalled and comes back much later (docs/decisions/0059-card-turns-both-ways.md). Hard (2) is not offered. Ratings of
 * 4 saved as Effortless before 0030 stay valid in history, backups and Progress, where every grade of 3 or more
 * counts as recalled.
 */
export const OUTCOMES = {
  knew: 3,
  missed: 1,
  known: 4
} as const;

export type Outcome = keyof typeof OUTCOMES;
