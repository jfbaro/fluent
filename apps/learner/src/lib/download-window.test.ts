import { describe, expect, it } from 'vitest';
import { BACKGROUND_DOWNLOADS, CRAWLING_MS, nextWindow } from './download-window.ts';

describe('how many background downloads run at once (decision 0250)', () => {
  it('halves when one fails or crawls, never below the fewest', () => {
    expect(nextWindow(64, 'failed', 100)).toBe(32);
    expect(nextWindow(64, 'arrived', CRAWLING_MS + 1)).toBe(32);
    expect(nextWindow(5, 'failed', 100)).toBe(BACKGROUND_DOWNLOADS.fewest);
    expect(nextWindow(BACKGROUND_DOWNLOADS.fewest, 'failed', 100)).toBe(BACKGROUND_DOWNLOADS.fewest);
  });

  it('grows back by one with each that arrives in good time, never above the most', () => {
    expect(nextWindow(4, 'arrived', 200)).toBe(5);
    expect(nextWindow(BACKGROUND_DOWNLOADS.most, 'arrived', 200)).toBe(BACKGROUND_DOWNLOADS.most);
  });

  it('a dropped connection brings it down to the fewest within a few failures, and good answers bring it back', () => {
    let window: number = BACKGROUND_DOWNLOADS.most;
    for (let i = 0; i < 6; i++) window = nextWindow(window, 'failed', 30_000);
    expect(window).toBe(BACKGROUND_DOWNLOADS.fewest);
    for (let i = 0; i < 100; i++) window = nextWindow(window, 'arrived', 200);
    expect(window).toBe(BACKGROUND_DOWNLOADS.most);
  });
});
