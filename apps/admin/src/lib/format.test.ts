import { describe, expect, it } from 'vitest';
import {
  formatBucket,
  formatDate,
  formatDateInUtc,
  formatDay,
  formatDayShort,
  formatDuration,
  formatLabel,
  formatLanguage,
  formatMonth,
  formatShare,
  plural
} from './format.ts';

describe('admin formats', () => {
  it('writes moments in UTC, and a dash when there is none', () => {
    const ms = Date.UTC(2026, 11, 13, 23, 5);
    expect(formatDate(ms)).toMatch(/2026.*23:05 UTC$/);
    expect(formatDate(null)).toBe('–');
    expect(`${formatDateInUtc(ms)} UTC`).toBe(formatDate(ms));
    expect(formatDay(ms)).toMatch(/13/);
    expect(formatDay(ms)).not.toMatch(/23:05/);
    expect(formatDay(undefined)).toBe('–');
  });

  it('writes a UTC day short, without moving it by the local time zone', () => {
    expect(formatDayShort('2026-12-01')).toMatch(/\b1\b/);
    expect(formatDayShort('2026-12-31')).toMatch(/\b31\b/);
    expect(formatMonth('2026-12-01')).toBe(formatMonth('2026-12-31'));
    expect(formatMonth('2026-11-30')).not.toBe(formatMonth('2026-12-01'));
  });

  it('writes shares and durations', () => {
    expect(formatShare(1, 3)).toBe('33%');
    expect(formatShare(1, 0)).toBe('–');
    expect(formatDuration(5_400_000)).toBe('1.5\u00a0h');
    expect(formatDuration(90_000)).toBe('2\u00a0min');
    expect(formatDuration(4_000)).toBe('4\u00a0s');
    expect(formatDuration(0)).toBe('0');
  });

  it('writes timing buckets by their upper bound', () => {
    expect(formatBucket(250)).toBe('≤\u00a0250\u00a0ms');
    expect(formatBucket(2000)).toBe('≤\u00a02\u00a0s');
    expect(formatBucket(300_000)).toBe('≤\u00a05\u00a0min');
    expect(formatBucket(Infinity)).toBe('slower than the last bucket');
    expect(formatBucket(null)).toBe('–');
  });

  it('says one or many', () => {
    expect(plural(1, 'phone', 'phones')).toBe('1\u00a0phone');
    expect(plural(3, 'phone', 'phones')).toBe('3\u00a0phones');
  });
});

describe('labels', () => {
  it('names a language in English, and keeps a code it cannot name', () => {
    expect(formatLanguage('pt-BR')).toBe('Brazilian Portuguese');
    expect(formatLanguage('not a code')).toBe('not a code');
  });

  it('starts a reported value with a capital', () => {
    expect(formatLabel('browser tab')).toBe('Browser tab');
  });
});
