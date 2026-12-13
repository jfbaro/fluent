import { describe, expect, it } from 'vitest';
import { addPeriod, nextReminderAt } from './reminders.ts';

const at = (iso: string) => Date.parse(iso);

describe('reminder schedule', () => {
  it('repeats daily and weekly at the same UTC time', () => {
    expect(addPeriod(at('2026-12-12T19:30:00Z'), 'daily')).toBe(at('2026-12-13T19:30:00Z'));
    expect(addPeriod(at('2026-12-12T19:30:00Z'), 'weekly')).toBe(at('2026-12-19T19:30:00Z'));
  });

  it('repeats monthly on the same day, or the last day of a shorter month', () => {
    expect(addPeriod(at('2026-12-12T08:00:00Z'), 'monthly')).toBe(at('2027-01-12T08:00:00Z'));
    expect(addPeriod(at('2027-01-31T08:00:00Z'), 'monthly')).toBe(at('2027-02-28T08:00:00Z'));
    expect(addPeriod(at('2028-01-31T08:00:00Z'), 'monthly')).toBe(at('2028-02-29T08:00:00Z'));
  });

  it('skips reminders that were missed instead of sending them all at once', () => {
    const now = at('2026-12-20T10:00:00Z');
    expect(nextReminderAt(at('2026-12-12T19:30:00Z'), 'daily', now)).toBe(at('2026-12-20T19:30:00Z'));
    expect(nextReminderAt(at('2026-12-12T19:30:00Z'), 'weekly', now)).toBe(at('2026-12-26T19:30:00Z'));
    expect(nextReminderAt(at('2026-12-21T19:30:00Z'), 'weekly', now)).toBe(at('2026-12-21T19:30:00Z'));
  });
});
