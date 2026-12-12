import { describe, expect, it, vi } from 'vitest';

vi.mock('./usage.ts', () => ({ usage: { active: false, frames: () => undefined } }));
const { summarize } = await import('./frames.ts');

describe('frame pacing', () => {
  it('detects a 60 Hz display and counts late frames', () => {
    const s = summarize([16.7, 16.6, 16.7, 33.4, 16.7, 16.6, 70, 16.7]);
    expect(s).toMatchObject({ hz: 60, frames: 8, slow: 2, severe: 1, worst: 70 });
  });

  it('detects 120 Hz and judges lateness against its shorter interval', () => {
    const s = summarize([8.3, 8.4, 8.3, 8.3, 16.7, 8.3, 8.4, 8.3, 8.3, 8.3]);
    expect(s).toMatchObject({ hz: 120, slow: 1, severe: 0 });
  });

  it('ignores motions too short to judge', () => {
    expect(summarize([16, 16])).toBeNull();
  });
});
