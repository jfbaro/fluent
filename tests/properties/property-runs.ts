/**
 * How every property test runs (decision 0380). In `npm test` and CI each property checks a fixed number of cases
 * from a fixed seed, so every machine sees the same cases. In a soak (`npm run test:soak`, tools/quality/soak/run.mjs)
 * each round brings a new seed, a property runs for a time budget instead of a count, every result goes to a log
 * with the shrunk case of any failure, and nothing may reach the network.
 */
import * as fc from 'fast-check';
import { appendFileSync } from 'node:fs';
import { expect } from 'vitest';

const env = process.env;
/** The quick run's seed. FLUENT_PROPERTY_SEED and FLUENT_PROPERTY_PATH replay a case a soak logged */
const SEED = Number(env.FLUENT_PROPERTY_SEED ?? 380);
const PATH = env.FLUENT_PROPERTY_PATH;
/** Milliseconds each property runs in a soak round; 0 outside a soak */
const SOAK_MS = Number(env.FLUENT_SOAK_MS ?? 0);
const LOG = env.FLUENT_SOAK_LOG;

// Once per process: a worker that runs several test files shares one fast-check
const installed = globalThis as { fluentSoak?: true };
if (SOAK_MS > 0 && !installed.fluentSoak) {
  installed.fluentSoak = true;
  const offline = () => {
    throw new Error('A property test tried to reach the network (decision 0380)');
  };
  globalThis.fetch = offline;
  globalThis.WebSocket = offline as unknown as typeof WebSocket;
  fc.installGlobalPlugin(fc.interruptAfterTimeLimit(SOAK_MS));
  if (LOG)
    fc.installGlobalPlugin(() => ({
      onAllRunsComplete(run: fc.RunDetails<unknown>) {
        const { currentTestName, testPath } = expect.getState();
        const error = run.errorInstance instanceof Error ? run.errorInstance.message : run.errorInstance;
        const line = {
          file: testPath?.slice(testPath.indexOf('tests/properties/')),
          name: currentTestName,
          seed: run.seed,
          cases: run.numRuns,
          failed: run.failed,
          shrinks: run.numShrinks,
          path: run.counterexamplePath,
          counterexample: run.failed ? fc.stringify(run.counterexample) : null,
          error: error === null || error === undefined ? null : String(error).slice(0, 4000)
        };
        appendFileSync(LOG, JSON.stringify(line) + '\n');
      }
    }));
}

/** A test's time limit: `quickMs` in a normal run; in a soak, the property's budget plus time to shrink and report */
export function timeLimit(quickMs: number): number {
  return SOAK_MS > 0 ? SOAK_MS + 5 * 60_000 : quickMs;
}

/** The parameters of one property: `quick` cases in a normal run, as many as its time allows in a soak */
export function runs<T>(quick: number): fc.Parameters<T> {
  return { seed: SEED, numRuns: SOAK_MS > 0 ? 2 ** 31 - 1 : quick, ...(PATH ? { path: PATH } : {}) };
}
