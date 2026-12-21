import { describe, expect, it } from 'vitest';
import { SECURITY_EVENTS } from '@fluent/shared/api';
import { ACTIVITY_GROUPS, activityTable } from './sign-in-activity.ts';

describe('sign-in activity', () => {
  it('puts every counted event in exactly one group', () => {
    const grouped = ACTIVITY_GROUPS.flatMap((g) => g.events);
    expect([...grouped].sort()).toEqual([...SECURITY_EVENTS].sort());
  });

  it('reads each event across the days, oldest first, and names the events that did not happen', () => {
    const table = activityTable({
      days: [
        { day: '2026-12-13', events: { 'google.signedIn': 3, 'code.sentNew': 1 } },
        { day: '2026-12-12', events: { 'google.signedIn': 2 } }
      ]
    });
    expect(table.days.map((d) => d.day)).toEqual(['2026-12-12', '2026-12-13']);
    expect(table.days.map((d) => [d.date, d.monthStarts])).toEqual([
      [12, true],
      [13, false]
    ]);
    expect(table.groups.map((g) => g.title)).toEqual(['Email codes', 'Google']);
    const google = table.groups[1]!.rows[0]!;
    expect(google).toMatchObject({ event: 'google.signedIn', label: 'Google sign-ins', counts: [2, 3], total: 5 });
    expect(table.groups[0]!.rows[0]!.counts).toEqual([0, 1]);
    expect(table.quiet).toContain('New accounts');
    expect(table.quiet).not.toContain('Google sign-ins');
    expect(table.quiet).toHaveLength(SECURITY_EVENTS.length - 2);
  });

  it('names the month over the first day and over each first of a month', () => {
    const { days } = activityTable({
      days: ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02'].map((day) => ({ day, events: {} }))
    });
    expect(days.map((d) => d.monthStarts)).toEqual([true, false, true, false]);
  });
});
