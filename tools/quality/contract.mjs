/**
 * The contract (docs/product/contract.md, 0514): each promise has an ID, tests carry that ID, and Full must have run
 * them. Two questions, answered here:
 *
 *   linkProblems()   every promise has the proofs it names, and no test points to a promise that is gone. A unit test
 *                    asks it on every pull request.
 *   ranProblems()    every promise with a journey passed in Chrome and in Safari in this run. Full asks it with the
 *                    reports of its parts:  node tools/quality/contract.mjs <folder with the reports>
 */
import { appendFileSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../local-files.mjs';

const CONTRACT = 'docs/product/contract.md';
const ID = /C-[A-Z]+-\d{2}/g;
/** What a proof is, as the contract writes it. "journey in Chrome: why" is a journey Safari cannot run. */
const PROOF = /^(journey( in Chrome: .+)?|frames|rule)$/;

/** @returns {{ id: string, promise: string, proofs: string[], chromeOnly: boolean }[]} */
export function promises(text = readFileSync(join(ROOT, CONTRACT), 'utf8')) {
  return [...text.matchAll(/^\| *(C-[A-Z]+-\d{2}) *\| *(.+?) *\| *([^|]+?) *\|$/gm)].map(([, id, promise, proof]) => {
    const chromeOnly = proof.includes(' in Chrome: ');
    return { id, promise, proofs: chromeOnly ? [proof] : proof.split(/, */), chromeOnly };
  });
}

/**
 * The IDs in the tests. A journey carries its promise as the tag @C-AREA-NN, in its tags or at the end of its title as
 * @smoke is, and @frames beside it when it watches the motion itself. A property test ends its name with (C-AREA-NN).
 * @returns {{ journey: Set<string>, frames: Set<string>, rule: Set<string> }}
 */
export function provenIn(files = testSources()) {
  const proven = { journey: new Set(), frames: new Set(), rule: new Set() };
  for (const { path, text } of files) {
    if (path.startsWith('tests/properties/'))
      for (const [list] of text.matchAll(/\(C-[A-Z]+-\d{2}(, C-[A-Z]+-\d{2})*\)/g))
        for (const [id] of list.matchAll(ID)) proven.rule.add(id);
    else
      for (const [tags] of text.matchAll(/@[\w-]+(?:['", ]+@[\w-]+)*/g))
        for (const [id] of tags.matchAll(ID)) {
          proven.journey.add(id);
          if (tags.includes('@frames')) proven.frames.add(id);
        }
  }
  return proven;
}

function testSources() {
  return ['tests/browser', 'tests/properties'].flatMap((dir) =>
    readdirSync(join(ROOT, dir))
      .filter((name) => /\.(spec|test)\.ts$/.test(name))
      .map((name) => ({ path: `${dir}/${name}`, text: readFileSync(join(ROOT, dir, name), 'utf8') }))
  );
}

export function linkProblems(list = promises(), proven = provenIn()) {
  const problems = [];
  const ids = list.map(({ id }) => id);
  for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i)))
    problems.push(`${id} is in the contract twice`);
  for (const { id, proofs } of list)
    for (const proof of proofs) {
      if (!PROOF.test(proof)) problems.push(`${id}: "${proof}" is not a proof (journey, frames or rule)`);
      else if (!proven[proof.split(' ')[0]].has(id)) problems.push(`${id} has no ${proof.split(' ')[0]} test`);
    }
  for (const id of new Set(Object.values(proven).flatMap((found) => [...found])))
    if (!ids.includes(id)) problems.push(`a test points to ${id}, which the contract does not have`);
  return problems;
}

/** The journeys that passed, from Playwright's JSON reports: "chrome C-STUDY-01" */
export function passedIn(reports) {
  const passed = new Set();
  const walk = (suite) => {
    for (const spec of suite.specs ?? [])
      for (const test of spec.tests)
        // Expected and run: a skipped test is not a proof
        if (test.status === 'expected' && test.results.some((result) => result.status === 'passed'))
          for (const [id] of spec.tags.join(' ').matchAll(ID)) passed.add(`${test.projectName} ${id}`);
    for (const inner of suite.suites ?? []) walk(inner);
  };
  for (const report of reports) for (const suite of report.suites) walk(suite);
  return passed;
}

export function ranProblems(list, reports) {
  const passed = passedIn(reports);
  return list
    .filter(({ proofs }) => proofs.some((proof) => proof !== 'rule'))
    .flatMap(({ id, promise, chromeOnly }) =>
      (chromeOnly ? ['chrome'] : ['chrome', 'safari'])
        .filter((browser) => !passed.has(`${browser} ${id}`))
        .map((browser) => `${id} was not proved in ${browser}: ${promise}`)
    );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = readdirSync(process.argv[2], { recursive: true }).filter((path) => basename(path) === 'journeys.json');
  const list = promises();
  const problems = [
    ...linkProblems(list),
    ...ranProblems(
      list,
      files.map((path) => JSON.parse(readFileSync(join(process.argv[2], path), 'utf8')))
    )
  ];
  const text = problems.length
    ? `## The contract\n\n${problems.map((problem) => `- ${problem}`).join('\n')}`
    : `## The contract\n\nAll ${list.length} promises proved, from ${files.length} reports.`;
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text + '\n');
  process.exitCode = problems.length ? 1 : 0;
}
