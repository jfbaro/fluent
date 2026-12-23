// One place in the page knows whether there is a connection (decision 0594): a file that asks the browser itself would
// refuse to work on a phone whose browser says offline by mistake (R602, R603, R607).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const SOURCE = join(import.meta.dirname, '../../apps/learner/src');
/** The one place, and the code the service worker runs, which has no page to ask */
const MAY_ASK = /^(lib\/platform\/connection\.ts|lib\/usage\/usage-store\.ts|sw\/.+)$/;

it('only platform/connection.ts asks the browser whether the page is online', () => {
  const asking = readdirSync(SOURCE, { recursive: true })
    .map((path) => path.replaceAll('\\', '/'))
    .filter((path) => /\.(ts|svelte)$/.test(path) && !path.endsWith('.test.ts') && !MAY_ASK.test(path))
    .filter((path) => /navigator\.onLine/.test(readFileSync(join(SOURCE, path), 'utf8')));
  expect(asking).toEqual([]);
});
