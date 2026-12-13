/**
 * Scheduling defaults (docs/product/requirements.md, Scheduling). One learning step: Knew it finishes a new card for
 * today, and a missed card comes back after 10 minutes, or at once when nothing else is left (decision 0057).
 */
export const SCHEDULER_DEFAULTS = {
  desiredRetention: 0.9,
  maximumIntervalDays: 365,
  newCardsPerDay: 10,
  /** New cards that Learn more on All done adds to today's plan (decision 0057) */
  moreNewCards: 10,
  dailyCap: 100,
  learningSteps: ['10m'] as const,
  relearningSteps: ['10m'] as const,
  resumeToRecallAfterMs: 2 * 60 * 1000
};

/** The new-card counts Settings offers, and the only ones Progress suggests (decision 0065) */
export const NEW_PER_DAY_CHOICES = [0, 5, 10, 15, 20, 30] as const;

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
