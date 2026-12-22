/**
 * Reads a pull request against the rule in docs/done.md and says, one plain sentence each, what is missing (0510).
 * CI runs it as the job Done, with the description GitHub sends in the event; before opening a pull request:
 *
 *   npm run check:done -- description.md
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../local-files.mjs';
import { MAP, NEUTRAL, areasOf, changedHere, changedInMerge } from './areas.mjs';

const KINDS = ['fix', 'behaviour', 'upkeep'];
const REGISTER = 'docs/quality/regressions.md';
const PROMISES = 'docs/product/';
const DIAGRAMS = 'docs/architecture/';
const APP = /^(apps|worker|packages)\//;
const TEST = /\.(test|spec)\.(ts|mjs)$|^tests\/|\/test_[^/]+\.py$/;
const ARCHITECTURE =
  /^worker\/(migrations\/|wrangler\.jsonc$|src\/release\/publication\.ts$|src\/learner-store\/)|^apps\/learner\/src\/sw\//;

/** Answers that fill a field without saying anything */
const EMPTY = /^(none|n\/?a|no|not affected|-|\.*)$/i;

/** The description without its comments, so the template's own hints never count as an answer */
const written = (body) => body.replace(/<!--[\s\S]*?(-->|$)/g, '');

/** What follows `- Name:` on the first line that has it */
function field(body, name) {
  const start = `- ${name}:`.toLowerCase();
  const line = written(body)
    .split(/\r?\n/)
    .find((one) => one.toLowerCase().startsWith(start));
  return line?.slice(start.length).trim() ?? '';
}

/** The text under a heading, up to the next one */
function section(body, title) {
  const lines = written(body).split(/\r?\n/);
  const start = lines.findIndex((line) => line.trimEnd().toLowerCase() === `## ${title}`.toLowerCase());
  if (start < 0) return '';
  const end = lines.findIndex((line, index) => index > start && line.startsWith('## '));
  return lines
    .slice(start + 1, end < 0 ? undefined : end)
    .join('\n')
    .trim();
}

/** What is missing for this pull request to be done; `register` is the diff of the regression register */
export function missing({ body, files, register = '' }) {
  const out = [];
  if (!section(body, 'What changes and why')) out.push('Say what changes and why (docs/done.md).');

  const kind = field(body, 'Kind').toLowerCase();
  if (!KINDS.includes(kind)) out.push(`Write "- Kind:" with one of: ${KINDS.join(', ')}.`);

  const areas = field(body, 'Areas')
    .toLowerCase()
    .split(/[\s,]+/)
    .filter(Boolean);
  const unknown = areas.filter((area) => !(area in MAP.areas));
  if (!areas.length) out.push('Write "- Areas:" with the areas this change is about (item 1).');
  if (unknown.length)
    out.push(`No such area: ${unknown.join(', ')}. The names are in tools/quality/areas.json (item 1).`);
  const outside = files.filter((path) => !areasOf(path).some((area) => NEUTRAL.includes(area) || areas.includes(area)));
  if (areas.length && !unknown.length && outside.length && EMPTY.test(field(body, 'Outside the areas')))
    out.push(
      `These files are outside the areas named: ${outside.join(', ')}. Name their area, take them out, or say why after "- Outside the areas:" (item 1).`
    );

  const app = files.some((path) => APP.test(path) && !TEST.test(path));
  const tested = files.some((path) => TEST.test(path));
  if (kind === 'fix' && !tested) out.push('A fix needs a test that fails without it, and no test changed (item 2).');
  if (kind === 'fix' && app && !/^\+\|\s*R\d+\s*\|/m.test(register))
    out.push(`A fix to the app needs a new R number in ${REGISTER} (item 2).`);
  if (kind === 'behaviour' && !tested) out.push('Changed behaviour needs its test, and no test changed (item 3).');
  if (kind === 'behaviour' && !files.some((path) => path.startsWith(PROMISES)))
    out.push(`Changed behaviour needs its promise changed in ${PROMISES} (item 3).`);

  const architecture = files.filter((path) => ARCHITECTURE.test(path) && !TEST.test(path));
  if (architecture.length && !files.some((path) => path.startsWith(DIAGRAMS)) && EMPTY.test(field(body, 'Diagrams')))
    out.push(
      `${architecture.join(', ')} can change the diagrams in ${DIAGRAMS}. Update them, or say why they still hold after "- Diagrams:" (item 9).`
    );

  if (!section(body, 'What ran')) out.push('Say what ran and what it showed under "What ran" (item 10).');
  if (!section(body, 'What did not run'))
    out.push('Say what did not run under "What did not run", or write "nothing" (item 10).');
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const diff = (...range) => execFileSync('git', ['diff', ...range, '--', REGISTER], { cwd: ROOT, encoding: 'utf8' });
  let problems;
  if (process.env.GITHUB_EVENT_PATH) {
    const { pull_request: pull } = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
    problems = missing({ body: pull.body ?? '', files: changedInMerge(), register: diff('HEAD^1', 'HEAD') });
  } else {
    if (!process.argv[2]) throw Error('Name the file with the description: npm run check:done -- description.md');
    problems = missing({
      body: readFileSync(process.argv[2], 'utf8'),
      files: changedHere(),
      register: diff('origin/main')
    });
  }
  for (const problem of problems) console.error(`- ${problem}`);
  console.log(problems.length ? `Not done yet: ${problems.length} to go.` : 'Done, as far as a machine can tell.');
  process.exitCode = problems.length ? 1 : 0;
}
