/**
 * The learner profile (docs/decisions/0023-learner-profile-on-the-phone.md).
 *
 * Built on the phone from the review log and the stored usage days, kept in the learner's own database
 * (meta `profile`) and never uploaded. It describes how this learner actually studies so the app can
 * adapt to them: their real recall against the retention target, a daily new-card count that fits what
 * they finish, and the hour they usually study (for reminders).
 */
import { NEW_PER_DAY_CHOICES } from '@fluent/shared/fsrs-settings';
import type { UsageDay } from '@fluent/shared/usage';
import type { ReviewRecord } from '../storage/db.ts';
import { DAY_MS } from '@fluent/shared/time';

/** Days of history the profile looks at */
const PROFILE_WINDOW_DAYS = 30;
/** Study days needed before the profile suggests anything */
const PROFILE_MIN_STUDY_DAYS = 7;
/** Due reviews needed before the measured recall is trusted */
const PROFILE_MIN_RECALL_REVIEWS = 30;

/**
 * A different number of new cards per day, and why: the plan is finished nearly every day with recall on target
 * (`doingWell`), it is finished on fewer than half the days (`unfinished`), or recall is clearly below the target
 * (`forgetting`). Progress offers it (decision 0065).
 */
export interface NewPerDaySuggestion {
  newPerDay: number;
  why: 'doingWell' | 'unfinished' | 'forgetting';
}

export interface LearnerProfile {
  computedAt: number;
  /** Days with at least one rating in the window */
  studyDays: number;
  /** Ratings per study day, rounded to one decimal */
  ratingsPerStudyDay: number;
  /**
   * Ratings of learned cards that were due, and the share not rated Missed it (Really hard before 0030); null below
   * the minimum
   */
  recall: { reviewed: number; rate: number } | null;
  /** Median seconds from the card on screen (or the meaning shown) to the rating */
  secondsPerCard: number | null;
  /** Local hour (0 to 23) in which this learner rates the most cards; null before enough study days */
  usualHour: number | null;
  /** Days in the app, and of those the days on which the daily plan was finished; null without usage days */
  planDays: { finished: number; used: number } | null;
  /** A better number of new cards per day, or null when the current setting fits or there is too little history */
  suggestion: NewPerDaySuggestion | null;
}

export interface ProfileInput {
  reviews: ReviewRecord[];
  /** Stored usage days of this account (sent, unsent and local-only) */
  days: UsageDay[];
  newPerDay: number;
  retention: number;
  now: number;
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export function buildProfile({ reviews, days, newPerDay, retention, now }: ProfileInput): LearnerProfile {
  const since = now - PROFILE_WINDOW_DAYS * DAY_MS;
  const recent = reviews.filter((r) => r.at >= since && r.at <= now);

  const studyDays = new Set(recent.map((r) => r.day)).size;
  const due = recent.filter((r) => !r.early && r.before?.state === 2);
  const recall =
    due.length >= PROFILE_MIN_RECALL_REVIEWS
      ? {
          reviewed: due.length,
          rate: Math.round((due.filter((r) => r.grade !== 1).length / due.length) * 1000) / 1000
        }
      : null;

  const hours = new Array<number>(24).fill(0);
  for (const r of recent) hours[new Date(r.at).getHours()]!++;
  const busiest = hours.indexOf(Math.max(...hours));
  const usualHour = studyDays >= PROFILE_MIN_STUDY_DAYS ? busiest : null;

  const sinceDay = new Date(since).toISOString().slice(0, 10);
  const used = days.filter((d) => d.day >= sinceDay && (d.counters['session.count'] ?? 0) > 0);
  const finished = used.reduce((n, d) => n + Math.min(1, d.counters['study.done'] ?? 0), 0);

  const seconds = median(recent.map((r) => r.durationMs));
  const profile: LearnerProfile = {
    computedAt: now,
    studyDays,
    ratingsPerStudyDay: studyDays ? Math.round((recent.length / studyDays) * 10) / 10 : 0,
    recall,
    secondsPerCard: seconds === null ? null : Math.round(seconds / 100) / 10,
    usualHour,
    planDays: used.length ? { finished, used: used.length } : null,
    suggestion: null
  };
  profile.suggestion = suggestNewPerDay(profile, newPerDay, retention);
  return profile;
}

/**
 * More new cards when the learner finishes the plan nearly every day and remembers at least as well as the target;
 * fewer when they rarely finish or forget clearly more than the target allows. The next choice Settings offers, up
 * or down, never below 5 and never above the largest.
 */
function suggestNewPerDay(profile: LearnerProfile, current: number, retention: number): NewPerDaySuggestion | null {
  if (profile.studyDays < PROFILE_MIN_STUDY_DAYS || profile.planDays === null) return null;
  const finishedShare = profile.planDays.finished / profile.planDays.used;
  const recall = profile.recall?.rate;
  const forgetting = recall !== undefined && recall < retention - 0.05;
  const unfinished = finishedShare < 0.5;
  if (unfinished || forgetting) {
    const fewer = NEW_PER_DAY_CHOICES.filter((n) => n >= 5 && n < current).at(-1);
    return fewer === undefined ? null : { newPerDay: fewer, why: unfinished ? 'unfinished' : 'forgetting' };
  }
  const doingWell = finishedShare >= 0.8 && (recall === undefined || recall >= retention - 0.02);
  const more = NEW_PER_DAY_CHOICES.find((n) => n > current);
  return doingWell && more !== undefined ? { newPerDay: more, why: 'doingWell' } : null;
}

/** How long a suggestion put off with Not now stays away, unless a different one comes */
const SUGGESTION_QUIET_MS = 14 * DAY_MS;

/** A suggestion the learner put off with Not now (account meta `suggestionDismissed`) */
export interface DismissedSuggestion {
  newPerDay: number;
  at: number;
}

/** Whether Progress offers the suggestion now: it changes the setting, and was not just put off */
export function offeredSuggestion(
  suggestion: NewPerDaySuggestion | null | undefined,
  current: number,
  dismissed: DismissedSuggestion | null | undefined,
  now: number
): NewPerDaySuggestion | null {
  if (!suggestion || suggestion.newPerDay === current) return null;
  if (dismissed?.newPerDay === suggestion.newPerDay && now - dismissed.at < SUGGESTION_QUIET_MS) return null;
  return suggestion;
}
