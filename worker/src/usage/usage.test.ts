import { emptyDay } from '@fluent/shared/usage';
import { describe, expect, it } from 'vitest';
import { planReach } from '../../../tools/quality/support/usage-reference.ts';

const day = (planDone: number | undefined, planTotal: number | undefined, done = 0) => {
  const d = emptyDay('2026-12-13');
  d.context = { planDone, planTotal };
  if (done) d.counters['study.done'] = done;
  return d;
};

describe('how far the plan got', () => {
  it('puts a day with a plan in one of five groups', () => {
    expect(planReach(day(20, 20))).toBe('finished');
    expect(planReach(day(18, 30, 1))).toBe('finished'); // finished, then Learn 10 more
    expect(planReach(day(15, 20))).toBe('most');
    expect(planReach(day(10, 20))).toBe('half');
    expect(planReach(day(1, 20))).toBe('some');
    expect(planReach(day(0, 20))).toBe('none');
    expect(planReach(day(undefined, 20))).toBe('none');
  });

  it('leaves out a day with nothing planned, or from a release that did not count the plan', () => {
    expect(planReach(day(0, 0))).toBeNull();
    expect(planReach(day(undefined, undefined))).toBeNull();
  });
});
