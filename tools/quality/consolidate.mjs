/**
 * After a batch of changes, says whether the repository is whole and what the batch left behind (0516):
 *
 *   npm run consolidate          the checks every change passes, then the leads of leftovers.mjs
 *
 * It changes nothing. A failed check stops the batch; a lead is for a person to judge. The report is also kept in
 * build/consolidate.md. The journeys, security and rehearsals are Full's: npm run test:full, after this is clean.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../local-files.mjs';
import { leftovers } from './leftovers.mjs';

const REPORT = 'build/consolidate.md';
/** What every pull request passes, together, then the build, which writes files the others read */
const CHECKS = [
  ['Formatting', 'npm run format:check'],
  ['Types and components', 'npm run check'],
  ['Forgotten promises', 'npm run check:promises'],
  ['Unused code and dependencies', 'npm run check:unused'],
  ['Unit, contract and property tests', 'npm test']
];
const BUILD = ['Build and size budgets', 'npm run build && npm run check:size'];
/** Used by the tests that compare new totals with the old way, and by the builds: not leftovers */
const KEPT = /^tools\/(quality\/support\/|release\/component-scope\.ts)/;

function run(command) {
  return new Promise((done) => {
    const child = spawn('sh', ['-c', command], { cwd: ROOT, env: { ...process.env, NO_COLOR: '1' } });
    let output = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (part) => (output += part));
    child.on('close', (code) => done({ ok: code === 0, output }));
  });
}

const check = async ([name, command]) => ({ name, ...(await run(command)) });

/** Code of the apps, the Worker and the tools that only tests use, from knip's own list */
export function onlyForTests(report) {
  return JSON.parse(report)
    .issues.filter(({ file }) => !KEPT.test(file))
    .flatMap(({ file, files = [], exports = [] }) => [
      ...files.map(() => file),
      ...exports.map(({ name, line }) => `${file}:${line}: ${name}`)
    ]);
}

/** The report: the checks first, then only the searches that found something */
export function reportOf(checks, found) {
  const failed = checks.filter(({ ok }) => !ok);
  const leads = Object.entries(found).filter(([, lines]) => lines.length);
  return [
    '# Consolidation',
    failed.length ? `${failed.length} of ${checks.length} checks failed. Fix them first.` : 'Every check passed.',
    ...checks.map(({ name, ok }) => `- ${ok ? 'Passed' : 'FAILED'}: ${name}`),
    ...failed.map(
      ({ name, output }) => `## ${name}\n\n\`\`\`\n${output.trim().split('\n').slice(-40).join('\n')}\n\`\`\``
    ),
    leads.length ? '# To look at' : '# Nothing left behind',
    ...leads.map(([title, lines]) => `## ${title}\n\n${lines.map((line) => `- ${line}`).join('\n')}`)
  ]
    .join('\n\n')
    .replace(/^(- .+)\n\n(?=- )/gm, '$1\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log('Running the checks. This takes a few minutes.');
  const [production, ...checks] = await Promise.all([
    run('npx knip --production --include files,exports --reporter json'),
    ...CHECKS.map(check)
  ]);
  checks.push(await check(BUILD));
  const report = reportOf(checks, { 'Code only tests use': onlyForTests(production.output), ...leftovers() });
  mkdirSync(join(ROOT, 'build'), { recursive: true });
  writeFileSync(join(ROOT, REPORT), report + '\n');
  console.log(report + `\n\nKept in ${REPORT}.`);
  process.exitCode = checks.every(({ ok }) => ok) ? 0 : 1;
}
