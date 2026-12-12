/** Scheduling defaults agreed in the v7 baseline (docs/product/product-guide.md). */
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

/** Swipe intent to FSRS grade. Grade 2 (Hard) is intentionally unused. */
export const OUTCOMES = {
  effortless: 4,
  recalled: 3,
  reallyHard: 1
} as const;

export type Outcome = keyof typeof OUTCOMES;
