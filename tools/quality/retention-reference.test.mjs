// The old calculation of who comes back, which admin-analytics.test.mjs compares the new totals with, is itself right (0066, 0237).
import { describe, expect, it } from 'vitest';
import { cohorts, stopped } from './support/retention-reference.ts';

// Sunday 13 December 2026, afternoon UTC
const now = Date.UTC(2026, 11, 13, 15, 0);
const at = (day, hour = 12) => Date.parse(`${day}T${String(hour).padStart(2, '0')}:00:00Z`);
const learner = (email, signedUp, studyDays, extra = {}) => ({
  email,
  createdAt: at(signedUp),
  lastSeenAt: null,
  blocked: false,
  studyDays,
  ...extra
});

describe('coming back', () => {
  it('groups learners by the UTC week they signed up, newest first', () => {
    const weeks = cohorts(
      [
        learner('a', '2026-12-07', []),
        learner('b', '2026-12-13', []),
        learner('c', '2026-11-30', []),
        learner('d', '2026-12-06', [])
      ],
      now
    );
    expect(weeks.map((w) => [w.week, w.signedUp])).toEqual([
      ['2026-12-07', 2],
      ['2026-11-30', 2]
    ]);
  });

  it('counts a learner who studied again 1, 7 or 30 days or more after signing up, of those signed up that long ago', () => {
    const [week] = cohorts(
      [
        // Studied the next day and eight days later
        learner('a', '2026-11-02', ['2026-11-02', '2026-11-03', '2026-11-10']),
        // Only the sign-up day
        learner('b', '2026-11-03', ['2026-11-03']),
        // Came back a month later
        learner('c', '2026-11-04', ['2026-11-04', '2026-12-05']),
        // Shares no statistics: signed up, but not counted in the shares
        learner('d', '2026-11-05', [])
      ],
      now
    );
    expect(week).toEqual({
      week: '2026-11-02',
      signedUp: 4,
      reporting: 3,
      returned: [
        { afterDays: 1, learners: 2, of: 3 },
        { afterDays: 7, learners: 2, of: 3 },
        // Learner c signed up 4 November: 30 days later is 4 December, already past
        { afterDays: 30, learners: 1, of: 3 }
      ]
    });
  });

  it('leaves out learners who signed up too recently to have come back yet', () => {
    const [week] = cohorts(
      [learner('a', '2026-12-08', ['2026-12-08', '2026-12-09']), learner('b', '2026-12-13', ['2026-12-13'])],
      now
    );
    expect(week?.returned).toEqual([
      { afterDays: 1, learners: 1, of: 1 },
      { afterDays: 7, learners: 0, of: 0 },
      { afterDays: 30, learners: 0, of: 0 }
    ]);
  });
});

describe('who stopped', () => {
  it('lists learners unseen and not studying for a week or more, the most recent first, and never a blocked one', () => {
    const list = stopped(
      [
        learner('studying', '2026-11-01', ['2026-12-12']),
        learner('seen', '2026-11-01', ['2026-11-20'], { lastSeenAt: at('2026-12-10') }),
        learner('long-gone', '2026-10-01', ['2026-10-02']),
        learner('a-week', '2026-11-01', ['2026-11-01', '2026-12-06']),
        learner('never-studied', '2026-11-20', [], { lastSeenAt: at('2026-11-21') }),
        learner('blocked', '2026-11-01', ['2026-11-02'], { blocked: true })
      ],
      now
    );
    expect(list).toEqual([
      { email: 'a-week', signedUpAt: at('2026-11-01'), lastActive: '2026-12-06', studyDays: 2 },
      { email: 'never-studied', signedUpAt: at('2026-11-20'), lastActive: '2026-11-21', studyDays: 0 },
      { email: 'long-gone', signedUpAt: at('2026-10-01'), lastActive: '2026-10-02', studyDays: 1 }
    ]);
  });
});
