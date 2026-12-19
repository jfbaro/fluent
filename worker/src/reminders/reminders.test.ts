import { describe, expect, it } from 'vitest';
import { afterSend } from './reminders.ts';

const now = Date.parse('2026-12-12T19:30:00Z');
const row = { frequency: 'weekly' as const, next_at: now - 60_000, failures: 2 };

describe('reminder delivery', () => {
  it('moves a delivered reminder to the next week and clears failures', () => {
    expect(afterSend(row, 201, now)).toEqual({
      remove: false,
      nextAt: row.next_at + 7 * 86_400_000,
      failures: 0,
      sent: true
    });
  });

  it('forgets an address the push service no longer knows', () => {
    expect(afterSend(row, 410, now)).toEqual({ remove: true });
    expect(afterSend(row, 404, now)).toEqual({ remove: true });
  });

  it('retries a failed send in an hour, and gives up after five in a row', () => {
    expect(afterSend(row, 503, now)).toEqual({ remove: false, nextAt: now + 3_600_000, failures: 3, sent: false });
    expect(afterSend({ ...row, failures: 4 }, 0, now)).toEqual({ remove: true });
  });
});
