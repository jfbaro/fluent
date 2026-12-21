import { describe, expect, it, vi } from 'vitest';
import { pause, utcDay, utcWeek } from './time.ts';

describe('utcDay', () => {
  it('uses the UTC date whatever the local time zone', () => {
    // 22:00 on 12 December in São Paulo (UTC-3) is already 13 December in UTC
    expect(utcDay(Date.UTC(2026, 11, 13, 1, 0))).toBe('2026-12-13');
    expect(utcDay(Date.UTC(2026, 11, 12, 23, 59, 59, 999))).toBe('2026-12-12');
    expect(utcDay(Date.UTC(2026, 11, 13, 0, 0))).toBe('2026-12-13');
  });
});

describe('utcWeek', () => {
  it('is the Monday of the UTC week, a Sunday included', () => {
    // 13 December 2026 is a Sunday; its week started on Monday 7 December
    expect(utcWeek(Date.UTC(2026, 11, 13, 23, 0))).toBe('2026-12-07');
    expect(utcWeek(Date.UTC(2026, 11, 14, 0, 0))).toBe('2026-12-14');
    expect(utcWeek(Date.UTC(2026, 11, 7, 0, 0))).toBe('2026-12-07');
  });
});

describe('pause', () => {
  it('resolves once the time has passed, not before', async () => {
    vi.useFakeTimers();
    let done = false;
    const waiting = pause(500).then(() => (done = true));
    await vi.advanceTimersByTimeAsync(499);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await waiting;
    expect(done).toBe(true);
    vi.useRealTimers();
  });
});
