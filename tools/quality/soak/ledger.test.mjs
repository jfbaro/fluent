import { describe, expect, it } from 'vitest';
import { addRound, failureKey, newState, parseArgs, replayCommand, roundSeed, summary } from './ledger.mjs';

const line = (over = {}) => ({
  file: 'tests/properties/text.test.ts',
  name: 'curly punctuation > changes only quotes',
  seed: 12,
  cases: 1000,
  failed: false,
  shrinks: 0,
  path: null,
  counterexample: null,
  error: null,
  ...over
});

describe('the soak (decision 0380)', () => {
  it('reads its options and refuses what it does not understand', () => {
    expect(parseArgs([])).toEqual({});
    expect(parseArgs(['--hours', '72', '--minutes', '0.5', '--workers', '3', '--only', 'Listen', '--fresh'])).toEqual({
      hours: 72,
      minutes: 0.5,
      workers: 3,
      only: 'Listen',
      fresh: true
    });
    expect(() => parseArgs(['--hours'])).toThrow(/--hours needs a number/);
    expect(() => parseArgs(['--workers', '1.5'])).toThrow(/whole number/);
    expect(() => parseArgs(['--hours', '-1'])).toThrow(/above 0/);
    expect(() => parseArgs(['--days', '2'])).toThrow(/Unknown option --days/);
    expect(parseArgs(['--help']).help).toContain('npm run test:soak');
  });

  it('gives every round its own seed, the same each time the run is replayed', () => {
    const seeds = Array.from({ length: 2000 }, (_, i) => roundSeed(945314517, i + 1));
    expect(new Set(seeds).size).toBe(seeds.length);
    for (const seed of seeds) expect(Number.isInteger(seed) && seed >= 0 && seed < 0x7fff_ffff).toBe(true);
    expect(roundSeed(945314517, 7)).toBe(seeds[6]);
    expect(roundSeed(1, 7)).not.toBe(seeds[6]);
  });

  it('counts the cases of each property and keeps one entry per kind of failure, however often it comes back', () => {
    const state = newState({ hours: 1, minutes: 2 }, 0, 5);
    const failing = (n) =>
      line({
        name: 'facts > stacks',
        seed: n,
        failed: true,
        path: `${n}:1`,
        counterexample: '["9 a"]',
        error: `expected ${n} to be ${n + 1}\nmore`
      });
    expect(addRound(state, 1, [line(), failing(3)], { seed: 3, ms: 60_000, exitCode: 1, log: 'r1.log' })).toHaveLength(
      1
    );
    expect(addRound(state, 2, [line(), failing(8)], { seed: 8, ms: 60_000, exitCode: 1, log: 'r2.log' })).toHaveLength(
      0
    );
    expect(state.round).toBe(2);
    expect(state.elapsedMs).toBe(120_000);
    expect(state.cases).toBe(4000);
    expect(state.properties['tests/properties/text.test.ts › facts > stacks']).toEqual({
      cases: 2000,
      rounds: 2,
      failures: 2
    });
    expect(state.failures).toHaveLength(1);
    expect(state.failures[0]).toMatchObject({ firstRound: 1, lastRound: 2, count: 2, seed: 3, path: '3:1' });
    expect(failureKey(failing(3))).toBe(failureKey(failing(40)));
  });

  it('notes a round that failed without a property saying why, with its log', () => {
    const state = newState({}, 0, 5);
    const fresh = addRound(state, 1, [line()], { seed: 9, ms: 1000, exitCode: 1, log: 'build/soak/rounds/1.log' });
    expect(fresh).toEqual([
      expect.objectContaining({ name: 'a round ended with exit code 1', log: 'build/soak/rounds/1.log' })
    ]);
    expect(addRound(state, 2, [line()], { seed: 10, ms: 1000, exitCode: 0, log: 'x' })).toEqual([]);
    expect(state.failures[0].count).toBe(1);
  });

  it('writes a replay command a shell runs as it is, and a summary with it', () => {
    const failed = line({
      name: 'words > the learner’s (R30) [x]',
      seed: 77,
      path: '5:2:1',
      failed: true,
      error: "it's wrong"
    });
    expect(replayCommand(failed)).toBe(
      "FLUENT_PROPERTY_SEED=77 FLUENT_PROPERTY_PATH='5:2:1' npx vitest run tests/properties/text.test.ts -t 'the learner’s \\(R30\\) \\[x\\]'"
    );
    expect(replayCommand(line({ name: "a > it's", seed: 1 }))).toBe(
      "FLUENT_PROPERTY_SEED=1 npx vitest run tests/properties/text.test.ts -t 'it'\\''s'"
    );
    const state = newState({ hours: 48 }, Date.UTC(2026, 11, 20), 5);
    addRound(state, 1, [line(), failed], { seed: 77, ms: 26 * 60_000, exitCode: 1, log: 'l' });
    const text = summary(state);
    expect(text).toContain('Rounds finished: 1. Ran 26 min of 48 h, 47 h 34 min left.');
    expect(text).toContain('Cases checked: 2,000. Failures: 1.');
    expect(text).toContain(replayCommand(failed));
  });
});
