/**
 * Whether learners come back (decision 0066): learners grouped by the UTC week they signed up, the share who studied
 * again a day, a week and a month later, and who has stopped. Built from account dates, the server's last sight of
 * each learner and the days their phones reported a session. A learner who does not share usage statistics reports
 * no session, so the shares are of the learners who do. The Worker counts this in SQL since 0237; the tests compare
 * the two.
 */
import type { StoppedLearner, UsageCohort } from '@fluent/shared/api';
import { DAY_MS, utcDay, utcWeek } from '@fluent/shared/time';

/** Days after the sign-up day at which coming back is measured */
const RETURN_AFTER_DAYS = [1, 7, 30];
/** Sign-up weeks shown, newest first */
const COHORT_WEEKS = 26;
/** A learner neither seen nor studying for this many days has stopped */
const STOPPED_AFTER_DAYS = 7;
const STOPPED_SHOWN = 50;

export interface LearnerActivity {
  email: string;
  createdAt: number;
  /** When the server last saw the learner's session, epoch ms */
  lastSeenAt: number | null;
  blocked: boolean;
  /** UTC days with a session reported, without repeats */
  studyDays: string[];
  /** Lifetime count including days reduced to return dates. */
  studyCount?: number;
}

const addDays = (day: string, n: number) => utcDay(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS);
const latest = (days: string[]) => days.reduce((a, d) => (d > a ? d : a), '');

/** Sign-up weeks, newest first, with how many learners came back 1, 7 and 30 days or more after signing up */
export function cohorts(learners: readonly LearnerActivity[], now: number): UsageCohort[] {
  const today = utcDay(now);
  const byWeek = new Map<string, LearnerActivity[]>();
  for (const l of learners) {
    const week = utcWeek(l.createdAt);
    (byWeek.get(week) ?? byWeek.set(week, []).get(week)!).push(l);
  }
  return [...byWeek]
    .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
    .slice(0, COHORT_WEEKS)
    .map(([week, group]) => {
      const reporting = group.filter((l) => l.studyDays.length);
      return {
        week,
        signedUp: group.length,
        reporting: reporting.length,
        returned: RETURN_AFTER_DAYS.map((afterDays) => {
          let learners = 0;
          let of = 0;
          for (const l of reporting) {
            const from = addDays(utcDay(l.createdAt), afterDays);
            if (from > today) continue;
            of++;
            if (l.studyDays.some((d) => d >= from)) learners++;
          }
          return { afterDays, learners, of };
        })
      };
    });
}

/**
 * Learners not blocked whose last session reported and last request to the server are both a week old or more, the
 * most recent first: the ones most worth asking why
 */
export function stopped(learners: readonly LearnerActivity[], now: number): StoppedLearner[] {
  const since = addDays(utcDay(now), -STOPPED_AFTER_DAYS);
  return learners
    .filter((l) => !l.blocked)
    .map((l) => ({
      email: l.email,
      signedUpAt: l.createdAt,
      lastActive: latest([utcDay(l.createdAt), l.lastSeenAt ? utcDay(l.lastSeenAt) : '', ...l.studyDays]),
      studyDays: l.studyCount ?? l.studyDays.length
    }))
    .filter((l) => l.lastActive <= since)
    .sort((a, b) => (a.lastActive < b.lastActive ? 1 : a.lastActive > b.lastActive ? -1 : b.studyDays - a.studyDays))
    .slice(0, STOPPED_SHOWN);
}
