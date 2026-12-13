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
 * The two ratings and their FSRS grades (docs/decisions/0030-two-grade-study-card.md): Knew it is Good (3), Missed
 * it is Again (1). Hard (2) and Easy (4) are not offered. Ratings of 4 (Effortless) saved before 0030 stay valid in
 * history, backups and Progress, where every grade of 3 or more counts as recalled.
 */
export const OUTCOMES = {
  knew: 3,
  missed: 1
} as const;

export type Outcome = keyof typeof OUTCOMES;
