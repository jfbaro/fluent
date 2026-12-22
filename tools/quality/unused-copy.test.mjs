// Copy nobody shows is left over (docs/done.md, item 5). knip sees unused exports, not unused keys of the dictionaries.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { ROOT } from '../local-files.mjs';

const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const words = new Set();
for (const path of execFileSync('git', ['ls-files', '-co', '--exclude-standard'], {
  cwd: ROOT,
  encoding: 'utf8'
}).split('\n')) {
  if (!/^(apps|packages|tools|worker)\/.*\.(ts|mjs|svelte|html)$/.test(path)) continue;
  if (path.includes('.test.') || /\/strings(-[\w-]+)?\.ts$/.test(path)) continue;
  if (!existsSync(join(ROOT, path))) continue;
  for (const [word] of read(path).matchAll(/\w+/g)) words.add(word);
}

it.each([
  ['the learner', 'apps/learner/src/lib/i18n/strings.ts'],
  ['the admin', 'apps/admin/src/lib/strings.ts']
])('every text of %s is shown somewhere', (_, path) => {
  const source = read(path);
  const keys = [...source.matchAll(/^ {2}(\w+):/gm)].map(([, key]) => key);
  expect(keys.length).toBeGreaterThan(50);
  expect(keys.filter((key) => !words.has(key))).toEqual([]);
});
