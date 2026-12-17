import { describe, expect, it } from 'vitest';
import { readDailyCap } from './daily-cap.ts';

describe('the daily cap typed on Overview (decision 0185)', () => {
  it('an empty field is refused, never saved as 0 (R141)', () => {
    // A cleared number field reads as null in Svelte and as '' in the DOM
    for (const empty of [null, undefined, '', '  '])
      expect(readDailyCap(empty)).toEqual({ error: 'Enter a daily cap.' });
  });

  it('takes a whole number from 0 to 100,000', () => {
    expect(readDailyCap(250)).toEqual({ cap: 250 });
    expect(readDailyCap('0')).toEqual({ cap: 0 });
    expect(readDailyCap('100000')).toEqual({ cap: 100_000 });
    for (const wrong of [-1, 2.5, '1e9', 'many', 100_001])
      expect(readDailyCap(wrong)).toEqual({ error: 'The daily cap is a whole number from 0 to 100,000.' });
  });
});
