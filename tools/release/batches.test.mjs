import { describe, expect, it } from 'vitest';
import { LIMITS } from '../../packages/shared/src/release.ts';
import { CHECK_BATCH, inBatches } from './batches.mjs';

describe('publish batches', () => {
  it('checks objects in batches the Worker accepts', () => {
    expect(CHECK_BATCH).toBe(LIMITS.maxObjectsPerCheck);
  });

  it('splits a list into consecutive batches, the last one shorter', () => {
    expect(inBatches([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(inBatches([], 2)).toEqual([]);
  });
});
