// Keeps docs/quality/optimisations.md true (0580): every improvement on it names a check that exists. A renamed test or a
// budget that went away stops the pull request, so the row is read again before the improvement can be lost.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { ROOT } from '../local-files.mjs';

const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const BUDGETS = {
  size: Object.keys(JSON.parse(read('tools/quality/budgets.json')).bundle),
  cost: Object.keys(JSON.parse(read('tools/quality/action-budgets.json')))
};

/** The rows of the list: what stays, its decisions, and what keeps it */
const rows = (text) =>
  [...text.matchAll(/^\| (?!What stays|---)(.+?) \| (.*?) \| (.*?) \|$/gm)].map(([, what, decisions, kept]) => ({
    what,
    decided: /\]\(\.\.\/decisions\/\d{4}-/.test(decisions),
    kept: kept.split('<br>')
  }));

/** What is wrong with one check: its file, its test or its budget is gone */
function missing(check) {
  const [, budget, name] = /^`(size|cost):` (.+)$/.exec(check) ?? [];
  if (budget) return BUDGETS[budget].includes(name) ? null : `no ${budget} budget "${name}"`;
  const [, path, title] = /^`([^`]+)`(?: › (.+))?$/.exec(check) ?? [];
  if (!path || !existsSync(join(ROOT, path))) return `"${check}" names no file`;
  // A title may be shortened at its end, never at its start.
  const source = read(path);
  return !title || [...`'"\``].some((quote) => source.includes(quote + title))
    ? null
    : `${path} has no test "${title}"`;
}

const problems = (text) =>
  rows(text).flatMap(({ what, decided, kept }) => [
    ...(decided ? [] : [`${what}: no decision`]),
    ...kept.map(missing).flatMap((problem) => (problem ? [`${what}: ${problem}`] : []))
  ]);

it('every improvement that must stay names a check that exists', () => {
  const text = read('docs/quality/optimisations.md');
  expect(rows(text).length).toBeGreaterThan(30);
  expect(problems(text)).toEqual([]);
});

it('says which row lost its test, its file, its budget or its decision', () => {
  const decision = '[0073](../decisions/0073-getting-the-most-from-http3.md)';
  const row = (kept, decided = decision) => problems(`| It stays | ${decided} | ${kept} |`);
  expect(row('`size:` Worker<br>`cost:` open Study<br>`tests/perf/frame-timing.mjs`')).toEqual([]);
  expect(row('`size:` Worker', '')).toEqual(['It stays: no decision']);
  expect(row('`size:` nothing<br>`cost:` nothing')).toEqual([
    'It stays: no size budget "nothing"',
    'It stays: no cost budget "nothing"'
  ]);
  expect(row('trust me')).toEqual(['It stays: "trust me" names no file']);
  expect(row('`tools/quality/gone.test.mjs` › a test')).toEqual([
    'It stays: "`tools/quality/gone.test.mjs` › a test" names no file'
  ]);
  expect(row('`worker/src/http.test.ts` › a test nobody wrote')).toEqual([
    'It stays: worker/src/http.test.ts has no test "a test nobody wrote"'
  ]);
});
