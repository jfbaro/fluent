/**
 * The week in one page (0517): are changes landing without breaking others? Four numbers with a target, then the tests
 * that failed, sizes near their limit, updates waiting and leftovers.
 *
 *   npm run report:weekly        reads GitHub through gh, and the sizes of the last build when there is one
 *
 * It only reads, and it never fails a run: what it finds is work to choose, not a gate. The workflow "Weekly report"
 * writes it on its page every Monday.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPOSITORY } from '../../packages/shared/src/repository.ts';
import { ROOT, optionalText } from '../local-files.mjs';
import { leftovers } from './leftovers.mjs';

const DAY_MS = 86_400_000;
/** Runs of Full looked at: a week can have none */
const FULLS = 10;
const TARGET = { green: 0.9, minutes: 30 };
/** A budget this full needs a decision before the next change needs it */
const NEARLY_FULL = 0.97;
const APP = /^(apps|worker|packages|content)\//;
const TEST = /\.(test|spec)\.(ts|mjs)$/;

/** Reads one answer of GitHub's API; `gh` signs in, on the Mac and in Actions alike */
function github(path, ...options) {
  return execFileSync('gh', ['api', `repos/${REPOSITORY}/${path}`, ...options], {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024
  });
}

/** The finished runs of Full on main, newest first. A cancelled one says nothing. */
export function finishedFulls(runs) {
  return runs
    .filter(({ conclusion }) => conclusion === 'success' || conclusion === 'failure')
    .slice(0, FULLS)
    .map(({ id, conclusion, run_attempt: attempt, head_sha: commit, created_at: at }) => ({
      id,
      commit,
      at: Date.parse(at),
      green: conclusion === 'success' && attempt === 1
    }));
}

/** What merged between a red Full and the next green one: the repairs a batch should not need */
export function repairs(fulls, pulls) {
  const oldestFirst = [...fulls].reverse();
  const spans = [];
  let red;
  for (const { at, green } of oldestFirst) {
    if (!green) red ??= at;
    else if (red) {
      spans.push([red, at]);
      red = undefined;
    }
  }
  if (red) spans.push([red, Infinity]);
  return pulls.filter(({ mergedAt }) => spans.some(([from, to]) => mergedAt > from && mergedAt < to));
}

/** True when a pull request changed only tests, tools or documents: the red was not a fault of the app */
export const onlyMachinery = (files) => !files.some((path) => APP.test(path) && !TEST.test(path));

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : sorted.length ? (sorted[middle - 1] + sorted[middle]) / 2 : null;
}

/** The titles of the tests that failed, from a job's log */
export function failedTests(log) {
  const found = [...log.matchAll(/✘ +\d+ \[(\w+)\] › (tests\/\S+?):\d+:\d+ › (.+?)(?: \([\d.]+(?:ms|s|m)\))?\r?$/gm)];
  return [...new Set(found.map(([, browser, file, title]) => `${title.trim()} (${file}, ${browser})`))];
}

/**
 * Failing tests by how many runs they failed, and whether the same commit also passed: nothing changed and the answer did,
 * so the test, or the app under it, depends on luck
 */
export function troubled(fulls, failures) {
  const passed = new Set(fulls.filter(({ green }) => green).map(({ commit }) => commit));
  const tests = new Map();
  for (const { run, commit, test } of failures) {
    const seen = tests.get(test) ?? { test, runs: new Set(), flaky: false };
    seen.runs.add(run);
    seen.flaky ||= passed.has(commit);
    tests.set(test, seen);
  }
  return [...tests.values()]
    .map(({ runs, ...seen }) => ({ ...seen, runs: runs.size }))
    .sort((a, b) => Number(b.flaky) - Number(a.flaky) || b.runs - a.runs);
}

const mark = (met) => (met === null ? 'No data' : met ? 'Met' : 'Missed');
const list = (lines, none) => (lines.length ? lines.map((line) => `- ${line}`).join('\n') : none);

export function reportOf({ day, fulls, pulls, repaired, tests, sizes, updates, found }) {
  const green = fulls.filter((full) => full.green).length;
  const machinery = repaired.filter(({ files }) => onlyMachinery(files)).length;
  const minutes = median(pulls.map(({ openedAt, mergedAt }) => (mergedAt - openedAt) / 60_000));
  const slow = pulls.filter(({ openedAt, mergedAt }) => mergedAt - openedAt > TARGET.minutes * 60_000).length;
  const near = sizes.filter(({ used }) => used >= NEARLY_FULL);
  const leads = Object.entries(found).filter(([, lines]) => lines.length);
  return `# Weekly report, ${day}

| Is it getting steadier? | Target | Now | |
| --- | --- | --- | --- |
| Full passes on the first try | 9 of 10 | ${green} of ${fulls.length} | ${mark(fulls.length ? green / fulls.length >= TARGET.green : null)} |
| Repairs merged after a red Full | 0 | ${repaired.length} | ${mark(repaired.length === 0)} |
| Of them, only tests, tools or documents | 0 | ${machinery} | ${mark(machinery === 0)} |
| From opening a pull request to main | under ${TARGET.minutes} min | ${minutes === null ? 'none merged' : `${Math.round(minutes)} min, ${slow} of ${pulls.length} slower`} | ${mark(minutes === null ? null : minutes < TARGET.minutes)} |

Full counts the last ${fulls.length} finished runs. The other rows count the last seven days.

## Tests that failed in Full

${list(
  tests.map(
    ({ test, runs, flaky }) =>
      `${flaky ? '**Passed and failed on the same commit.** ' : ''}${runs} of ${fulls.length} runs: ${test}`
  ),
  'None.'
)}

## Sizes near their limit

${
  sizes.length
    ? list(
        near.map(({ budget, size, limit, used }) => `${budget}: ${size} of ${limit} (${Math.round(used * 100)}%)`),
        'None.'
      )
    : 'Not measured: there is no build here.'
}

## Updates waiting

${list(updates, 'None.')}

## Left behind

${leads.length ? leads.map(([title, lines]) => `### ${title}\n\n${list(lines)}`).join('\n\n') : 'Nothing.'}
`;
}

function read(now) {
  const since = now - 7 * DAY_MS;
  const answer = (path) => JSON.parse(github(path));
  const fulls = finishedFulls(
    answer('actions/workflows/ci.yml/runs?event=workflow_dispatch&branch=main&per_page=50').workflow_runs
  );
  const pulls = [];
  for (let page = 1; page <= 5; page++) {
    const batch = answer(`pulls?state=closed&base=main&sort=updated&direction=desc&per_page=100&page=${page}`);
    pulls.push(...batch.filter((pull) => Date.parse(pull.merged_at) > since));
    if (batch.length < 100 || Date.parse(batch.at(-1).updated_at) < since) break;
  }
  const merged = pulls.map((pull) => ({
    number: pull.number,
    openedAt: Date.parse(pull.created_at),
    mergedAt: Date.parse(pull.merged_at)
  }));
  const failures = fulls
    .filter(({ green }) => !green)
    .flatMap(({ id, commit }) =>
      answer(`actions/runs/${id}/jobs?per_page=100`)
        .jobs.filter(({ conclusion }) => conclusion === 'failure')
        .flatMap((job) => failedTests(github(`actions/jobs/${job.id}/logs`)).map((test) => ({ run: id, commit, test })))
    );
  return {
    day: new Date(now).toISOString().slice(0, 10),
    fulls,
    pulls: merged,
    repaired: repairs(fulls, merged).map((pull) => ({
      ...pull,
      files: answer(`pulls/${pull.number}/files?per_page=100`).map(({ filename }) => filename)
    })),
    tests: troubled(fulls, failures),
    sizes: JSON.parse(optionalText(join(ROOT, 'build/bundle-size.json')) ?? '[]'),
    updates: answer('pulls?state=open&per_page=100')
      .filter(({ user }) => user.login === 'dependabot[bot]')
      .map(({ title, html_url: link }) => `[${title}](${link})`),
    found: leftovers(now)
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = reportOf(read(Date.now()));
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
}
