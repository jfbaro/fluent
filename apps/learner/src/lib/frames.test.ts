import { describe, expect, it } from 'vitest';
import { summarize } from './frame-stats.ts';

describe('frame pacing', () => {
  it('detects a 60 Hz display and counts late frames', () => {
    const s = summarize([16.7, 16.6, 16.7, 33.4, 16.7, 16.6, 70, 16.7]);
    expect(s).toMatchObject({ hz: 60, frames: 8, slow: 2, severe: 1, worst: 70 });
  });

  it('detects 120 Hz and judges lateness against its shorter interval', () => {
    const s = summarize([8.3, 8.4, 8.3, 8.3, 16.7, 8.3, 8.4, 8.3, 8.3, 8.3]);
    expect(s).toMatchObject({ hz: 120, slow: 1, severe: 0 });
  });

  it('treats a missed 90 Hz frame as slow even below the old 34 ms report column', () => {
    expect(summarize([11.1, 11.2, 11, 22.2, 11.1])).toMatchObject({ hz: 90, slow: 1, severe: 0 });
  });

  it('ignores motions too short to judge', () => {
    expect(summarize([16, 16])).toBeNull();
  });
});
