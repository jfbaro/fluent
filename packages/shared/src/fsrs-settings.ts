/** Scheduling defaults (docs/product/requirements.md, Scheduling). */
export const SCHEDULER_DEFAULTS = {
  desiredRetention: 0.9,
  maximumIntervalDays: 365,
  newCardsPerDay: 10,
  dailyCap: 100,
  learningSteps: ['1m', '10m'] as const,
  relearningSteps: ['10m'] as const,
  earlyReviewWindowMinutes: 10,
  resumeToRecallAfterMs: 2 * 60 * 1000
};

/**
 * The ratings and their FSRS grades. Knew it is Good (3) and Missed it is Again (1)
 * (docs/decisions/0030-two-grade-study-card.md). Know it by heart, the swipe up, is Easy (4): the card counts as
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
