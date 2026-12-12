import { describe, expect, it } from 'vitest';
import { highlight } from './highlight.ts';

describe('highlight', () => {
  it('finds exact and inflected expressions', () => {
    expect(highlight("Let's circle back once we have the numbers.", 'circle back')?.match).toBe('circle back');
    expect(highlight('We circled back on Friday.', 'circle back')?.match).toBe('circled back');
    expect(highlight('It’s a tried and true method.', 'tried and true')?.match).toBe('tried and true');
    expect(highlight('Nothing here.', 'break even')).toBeNull();
  });
});
