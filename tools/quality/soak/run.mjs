// npm run test:soak: the property tests (tests/properties) round after round, each round with a new seed, for as long
// as asked (decision 0380). Only this machine: the tests run the code in memory, never a site, and a soak round
// refuses any network call. Everything lands in build/soak: summary.md (read this), state.json (the run, so the same
// command picks up after Ctrl+C or a restart) and rounds/ (each round's results; the full log of a round that failed).
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync, createWriteStream } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { addRound, duration, newState, parseArgs, roundSeed, summary } from './ledger.mjs';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const DIR = join(ROOT, 'build/soak');
const ROUNDS = join(DIR, 'rounds');
const STATE = join(DIR, 'state.json');
const SUMMARY = join(DIR, 'summary.md');
const VITEST = join(ROOT, 'node_modules/vitest/vitest.mjs');

function save(state) {
  writeFileSync(STATE + '.tmp', JSON.stringify(state, null, 2));
  renameSync(STATE + '.tmp', STATE);
  writeFileSync(SUMMARY, summary(state));
}

function readLines(file) {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

/** Keeps a Mac awake while the soak runs, on mains power, with the display allowed to sleep */
function stayAwake() {
  if (process.platform !== 'darwin') return;
  spawn('caffeinate', ['-i', '-m', '-s', '-w', String(process.pid)], { stdio: 'ignore' })
    .on('error', () => undefined)
    .unref();
}

let child = null;
let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    stopping = true;
    if (child) child.kill('SIGTERM');
    else process.exit(130);
  });

/** One round: every property for `minutes`, at lower priority so the machine stays usable */
async function round(state, number, workers) {
  const seed = roundSeed(state.base, number);
  const budgetMs = Math.round(state.minutes * 60_000);
  const results = join(ROUNDS, `${number}.jsonl`);
  const log = join(ROUNDS, `${number}.log`);
  rmSync(results, { force: true });
  const args = [
    VITEST,
    'run',
    'tests/properties',
    `--testTimeout=${budgetMs + 5 * 60_000}`,
    `--maxWorkers=${workers}`,
    ...(state.only ? ['-t', state.only] : [])
  ];
  const [command, all] =
    process.platform === 'win32' ? [process.execPath, args] : ['nice', ['-n', '10', process.execPath, ...args]];
  const env = {
    ...process.env,
    FLUENT_PROPERTY_SEED: String(seed),
    FLUENT_SOAK_MS: String(budgetMs),
    FLUENT_SOAK_LOG: results,
    FORCE_COLOR: '0'
  };
  delete env.FLUENT_PROPERTY_PATH;
  const output = createWriteStream(log);
  const started = Date.now();
  child = spawn(command, all, { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.pipe(output);
  child.stderr.pipe(output);
  const [code, signal] = await once(child, 'exit');
  child = null;
  await new Promise((done) => output.end(done));
  return { seed, ms: Date.now() - started, exitCode: code ?? (signal ? 1 : 0), log, results };
}

async function main() {
  const asked = parseArgs(process.argv.slice(2));
  if (asked.help) return console.log(asked.help);
  if (asked.fresh) rmSync(DIR, { recursive: true, force: true });
  mkdirSync(ROUNDS, { recursive: true });
  const resumed = existsSync(STATE);
  const state = resumed
    ? JSON.parse(readFileSync(STATE, 'utf8'))
    : newState(asked, Date.now(), Math.floor(Math.random() * 0x7fff_ffff));
  if (asked.hours) state.hours = asked.hours;
  if (asked.minutes) state.minutes = asked.minutes;
  if (asked.only) state.only = asked.only;
  const workers = asked.workers ?? Math.max(1, Math.floor(availableParallelism() / 2));
  const goalMs = state.hours * 3_600_000;
  save(state);
  if (state.elapsedMs >= goalMs) {
    console.log(`This soak already ran its ${state.hours} h: see ${SUMMARY}.`);
    console.log('Run it longer with --hours N, or start a new one with --fresh.');
    return;
  }
  console.log(
    `${resumed ? 'Picking up the soak' : 'Starting a soak'}: ${duration(goalMs - state.elapsedMs)} left, ` +
      `${state.minutes} min per property, ${workers} at once. Results: ${SUMMARY}`
  );
  console.log('Ctrl+C stops it; the same command picks up again. Keep the Mac plugged in with the lid open.\n');
  stayAwake();
  while (state.elapsedMs < goalMs && !stopping) {
    const number = state.round + 1;
    const r = await round(state, number, workers);
    // A round cut short by Ctrl+C does not count: the next run plays it again with the same seed
    if (stopping) break;
    const lines = readLines(r.results);
    const fresh = addRound(state, number, lines, r);
    if (r.exitCode === 0) rmSync(r.log, { force: true });
    save(state);
    const cases = lines.reduce((sum, line) => sum + line.cases, 0);
    console.log(
      `Round ${number} (seed ${r.seed}) took ${duration(r.ms)}: ${lines.length} properties, ${cases.toLocaleString('en-US')} cases, ` +
        `${fresh.length ? `${fresh.length} new failure${fresh.length === 1 ? '' : 's'}` : 'nothing new failed'}. ` +
        `${duration(Math.max(0, goalMs - state.elapsedMs))} left.`
    );
    for (const f of fresh)
      console.log(`  New failure: ${f.name}${f.replay ? `\n  Replay: ${f.replay}` : `\n  Log: ${f.log}`}`);
  }
  console.log(
    `\n${stopping ? 'Stopped' : 'Done'} after ${state.round} rounds. ${state.failures.length} kinds of failure. See ${SUMMARY}`
  );
  if (stopping) process.exitCode = 130;
}

main().catch((error) => {
  console.error(error.message ?? error);
  process.exit(1);
});
