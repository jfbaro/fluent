// Keeps docs/quality/regressions.md and the tests in step: every ID in the register has a test whose name ends in
// (Rn), and every (Rn) in a test name is in the register. A regression test can be renamed or moved, never lost.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT } from '../local-files.mjs';

const SKIP = new Set(['node_modules', 'build', 'dist', '.wrangler', 'TRASH', '.git']);

function testFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...testFiles(path));
    else if (/\.(test|spec)\.(ts|mjs)$/.test(name)) out.push(path);
  }
  return out;
}

const rows = [...readFileSync(join(ROOT, 'docs/quality/regressions.md'), 'utf8').matchAll(/^\|\s*(R\d+)\s*\|/gm)].map(
  (m) => m[1]
);
const register = new Set(rows);
const inTests = new Map();
for (const file of testFiles(ROOT)) {
  for (const m of readFileSync(file, 'utf8').matchAll(/\((R\d+)\)['`]/g)) {
    inTests.set(m[1], [...(inTests.get(m[1]) ?? []), relative(ROOT, file)]);
  }
}

describe('regression register', () => {
  it('lists at least one regression', () => {
    expect(register.size).toBeGreaterThan(0);
  });
  it('has one row for each ID, also after a merge that kept both sides', () => {
    expect(rows.filter((id, i) => rows.indexOf(id) !== i)).toEqual([]);
  });
  it('has a test for every ID', () => {
    expect([...register].filter((id) => !inTests.has(id))).toEqual([]);
  });
  it('lists every ID a test names', () => {
    expect([...inTests.keys()].filter((id) => !register.has(id))).toEqual([]);
  });
  it('gives each ID to one test', () => {
    expect([...inTests].filter(([, files]) => files.length > 1)).toEqual([]);
  });
});
