import { describe, expect, it } from 'vitest';
import { loadOnce } from './load-once.ts';

describe('loadOnce', () => {
  it('loads once and gives the same promise every time', async () => {
    let loads = 0;
    const screen = loadOnce(async () => ({ n: ++loads }));
    const first = screen();
    expect(screen()).toBe(first);
    expect(await first).toEqual({ n: 1 });
    expect(await screen()).toEqual({ n: 1 });
    expect(loads).toBe(1);
  });

  it('tries again after a load that failed', async () => {
    let loads = 0;
    const screen = loadOnce(async () => {
      if (++loads === 1) throw new Error('offline');
      return 'loaded';
    });
    await expect(screen()).rejects.toThrow('offline');
    expect(await screen()).toBe('loaded');
    expect(loads).toBe(2);
  });
});
