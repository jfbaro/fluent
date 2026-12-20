// The soak's book-keeping (decision 0380): its options, the seed of each round, and what the rounds found. Pure, so
// run.mjs only starts rounds and writes files.

export const DEFAULT_HOURS = 48;
/** Minutes each property runs in a round; a round lasts about as long as the file with the most properties */
export const DEFAULT_MINUTES = 2;

const USAGE = `npm run test:soak -- [--hours ${DEFAULT_HOURS}] [--minutes ${DEFAULT_MINUTES}] [--workers N] [--only "text"] [--fresh]

  --hours N     how long to run, counted over finished rounds only (default ${DEFAULT_HOURS})
  --minutes N   how long each property runs in a round (default ${DEFAULT_MINUTES})
  --workers N   test files at once (default: half this machine's cores)
  --only TEXT   only the properties whose name contains TEXT
  --fresh       forget the saved run in build/soak and start a new one`;

/** The options a command line asks for. Leaves out what it does not set, so a resumed run keeps its own */
export function parseArgs(argv) {
  const options = {};
  const number = (flag, value, whole) => {
    const n = Number(value);
    if (value === undefined || !Number.isFinite(n) || n <= 0 || (whole && !Number.isInteger(n)))
      throw new Error(`${flag} needs a ${whole ? 'whole ' : ''}number above 0\n\n${USAGE}`);
    return n;
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--hours') options.hours = number(flag, argv[++i], false);
    else if (flag === '--minutes') options.minutes = number(flag, argv[++i], false);
    else if (flag === '--workers') options.workers = number(flag, argv[++i], true);
    else if (flag === '--only') {
      options.only = argv[++i];
      if (!options.only) throw new Error(`--only needs some text\n\n${USAGE}`);
    } else if (flag === '--fresh') options.fresh = true;
    else if (flag === '--help' || flag === '-h') options.help = USAGE;
    else throw new Error(`Unknown option ${flag}\n\n${USAGE}`);
  }
  return options;
}

/** The seed of a round: fixed by the run's base seed and the round number, so a round can be replayed */
export function roundSeed(base, round) {
  let h = (base ^ Math.imul(round, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) % 0x7fff_ffff;
}

export function newState({ hours = DEFAULT_HOURS, minutes = DEFAULT_MINUTES, only = null }, now, base) {
  return {
    version: 1,
    startedAt: now,
    base,
    hours,
    minutes,
    only,
    round: 0,
    elapsedMs: 0,
    cases: 0,
    properties: {},
    failures: []
  };
}

const firstLine = (text) =>
  String(text ?? '')
    .split('\n')
    .find((line) => line.trim()) ?? '';

/** One failure however often it comes back: its property and its message without the numbers that change */
export function failureKey(line) {
  return `${line.file} › ${line.name} › ${firstLine(line.error).replace(/\d+(\.\d+)?/g, '#')}`;
}

const shellQuote = (text) => `'${String(text).replace(/'/g, `'\\''`)}'`;
const regexQuote = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The command that runs a logged failure again, on any machine, in a second */
export function replayCommand(line) {
  const test = String(line.name ?? '')
    .split(' > ')
    .at(-1);
  return [
    `FLUENT_PROPERTY_SEED=${line.seed}`,
    line.path ? `FLUENT_PROPERTY_PATH=${shellQuote(line.path)}` : '',
    `npx vitest run ${line.file}`,
    `-t ${shellQuote(regexQuote(test))}`
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * Adds a finished round to the run: the cases each property checked and any failure, once per kind with a count.
 * A round that ended badly without a property saying why (a test that timed out or a file that did not load) counts
 * as a failure of the round, with its log. Returns the failures not seen before.
 */
export function addRound(state, round, lines, { seed, ms, exitCode, log }) {
  const fresh = [];
  const note = (key, entry) => {
    const known = state.failures.find((f) => f.key === key);
    if (known) {
      known.count++;
      known.lastRound = round;
    } else {
      const added = { key, firstRound: round, lastRound: round, count: 1, ...entry };
      state.failures.push(added);
      fresh.push(added);
    }
  };
  for (const line of lines) {
    const id = `${line.file} › ${line.name}`;
    const p = (state.properties[id] ??= { cases: 0, rounds: 0, failures: 0 });
    p.cases += line.cases;
    p.rounds++;
    state.cases += line.cases;
    if (!line.failed) continue;
    p.failures++;
    note(failureKey(line), {
      file: line.file,
      name: line.name,
      seed: line.seed,
      path: line.path,
      counterexample: line.counterexample,
      error: line.error,
      replay: replayCommand(line)
    });
  }
  if (exitCode !== 0 && !lines.some((line) => line.failed))
    note(`round › exit ${exitCode}`, { file: null, name: `a round ended with exit code ${exitCode}`, seed, log });
  state.round = round;
  state.elapsedMs += ms;
  return fresh;
}

export function duration(ms) {
  const minutes = Math.round(ms / 60_000);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`;
}

const count = (n) => n.toLocaleString('en-US');

/** build/soak/summary.md: how far the run is, what each property checked, and every failure with its replay */
export function summary(state) {
  const left = Math.max(0, state.hours * 3_600_000 - state.elapsedMs);
  const rows = Object.entries(state.properties)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([id, p]) => `| ${id} | ${count(p.cases)} | ${p.rounds} | ${p.failures} |`);
  const failures = state.failures.map((f) =>
    [
      `### ${f.name}`,
      '',
      f.file ? `File: \`${f.file}\`` : `Log: \`${f.log}\``,
      `Seen in rounds ${f.firstRound} to ${f.lastRound}, ${f.count} time${f.count === 1 ? '' : 's'}. Seed ${f.seed}.`,
      ...(f.replay ? ['', 'Replay:', '', '```sh', f.replay, '```'] : []),
      ...(f.counterexample ? ['', 'Smallest case found:', '', '```', f.counterexample, '```'] : []),
      ...(f.error ? ['', 'What failed:', '', '```', String(f.error).slice(0, 2000), '```'] : [])
    ].join('\n')
  );
  return [
    '# Property soak',
    '',
    `Started ${new Date(state.startedAt).toISOString()}, base seed ${state.base}, ${state.minutes} min per property in a round${
      state.only ? `, only "${state.only}"` : ''
    }.`,
    `Rounds finished: ${state.round}. Ran ${duration(state.elapsedMs)} of ${state.hours} h, ${duration(left)} left.`,
    `Cases checked: ${count(state.cases)}. Failures: ${state.failures.length === 0 ? 'none' : state.failures.length}.`,
    '',
    '| Property | Cases | Rounds | Failed rounds |',
    '| --- | ---: | ---: | ---: |',
    ...rows,
    ...(failures.length ? ['', '## Failures', '', ...failures] : []),
    ''
  ].join('\n');
}
