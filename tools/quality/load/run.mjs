/**
 * `npm run load-test`: builds the fixture for the chosen population, runs the scenario and writes the report with the
 * machine it ran on (decision 0244).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { cpus, platform, release, arch } from 'node:os';
import { buildFixture } from '../support/cost-worker.mjs';
import { population } from './profile.mjs';
import { withEnvironment, studyDays } from './environment.mjs';
import { markdown, summarize } from './report.mjs';

const learners = population(process.argv.slice(2));
const file = process.env.FLUENT_LOAD_USAGE;
const sample = file ? studyDays(readFileSync(file, 'utf8')) : undefined;
const exec = (file, ...args) => execFileSync(file, args, { encoding: 'utf8' }).trim();
const machine = {
  cpu: cpus()[0].model,
  os: [platform(), release(), arch()].join(' '),
  node: process.version,
  workerd: createRequire(import.meta.url)('workerd/package.json').version,
  k6: exec('k6', 'version')
};
buildFixture();
const controller = new AbortController();
for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(name, () => controller.abort());
const at = new Date().toISOString();
const commit = exec('git', 'rev-parse', 'HEAD');
const data = await withEnvironment(learners, controller.signal, sample);
const result = { at, commit, machine, clipKeys: data.clipKeys, ...summarize(data, learners, sample) };
const dir = 'docs/quality/load-tests';
mkdirSync(dir, { recursive: true });
const size = process.argv[2];
const last = readdirSync(dir)
  .filter((f) => f.startsWith(size + '-') && f.endsWith('.json'))
  .sort()
  .at(-1);
const previous = last ? JSON.parse(readFileSync(join(dir, last), 'utf8')) : null;
const raw = size + '-' + at.replaceAll(':', '-') + '.json';
const report = markdown(result, previous, raw);
writeFileSync(join(dir, raw), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
writeFileSync(join(dir, size + '.md'), report);
console.log(report);
if (!result.complete) process.exitCode = 1;
