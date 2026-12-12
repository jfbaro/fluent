import { describe, expect, it } from 'vitest';
import { utcDay } from './time.ts';

describe('utcDay', () => {
  it('uses the UTC date whatever the local time zone', () => {
    // 22:00 on 12 December in São Paulo (UTC-3) is already 13 December in UTC
    expect(utcDay(Date.UTC(2026, 11, 13, 1, 0))).toBe('2026-12-13');
    expect(utcDay(Date.UTC(2026, 11, 12, 23, 59, 59, 999))).toBe('2026-12-12');
    expect(utcDay(Date.UTC(2026, 11, 13, 0, 0))).toBe('2026-12-13');
  });
});
