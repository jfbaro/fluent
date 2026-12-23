/**
 * Which part of Fluent a file belongs to, and which journeys a change must pass before it merges (0511). The map is
 * areas.json: folders (the longest matching path wins) to areas, areas to the files in tests/browser, and each file's
 * minutes in Safari, which decide how many parts CI splits them into.
 *
 *   npm run test:area                 the journeys of what this branch changed, in both browsers
 *   npm run test:area -- --list       only say which ones
 *   npm run test:area -- --project=chrome
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../local-files.mjs';

export const MAP = JSON.parse(readFileSync(join(ROOT, 'tools/quality/areas.json'), 'utf8'));

/** Files that belong to every change: a pull request never has to explain a document, a test or a tool */
export const NEUTRAL = ['docs', 'tools'];

/** A part of a pull request stays near this many minutes, and no browser gets more parts than this */
const PART_MINUTES = 9;
const MOST_PARTS = 6;

const everyJourney = Object.keys(MAP.journeys);
const SPEC = /^tests\/browser\/(.+)\.spec\.ts$/;
/** A unit test: nobody's phone receives it, and `npm test` runs every one on every pull request (0581) */
const UNIT_TEST = /\.test\.(ts|mjs)$|\/test_\w+\.py$/;

/** The areas of one file, by its longest entry in the map */
export function areasOf(path) {
  if (UNIT_TEST.test(path)) return ['tools'];
  let best = '';
  for (const entry of Object.keys(MAP.folders)) if (path.startsWith(entry) && entry.length > best.length) best = entry;
  return MAP.folders[best];
}

/**
 * What a change to these files must pass: its areas, their journeys, the parts, whether old phones update to it and
 * whether the published catalog is read again (0512)
 */
export function planFor(paths, exists = () => true) {
  const areas = new Set(paths.flatMap(areasOf));
  const journeys = new Set();
  for (const area of areas)
    for (const journey of MAP.areas[area])
      for (const one of journey === '*' ? everyJourney : [journey]) journeys.add(one);
  for (const path of paths) {
    const journey = SPEC.exec(path)?.[1];
    if (journey && exists(path)) journeys.add(journey);
  }
  const minutes = [...journeys].reduce((sum, journey) => sum + (MAP.journeys[journey] ?? 1), 0);
  const parts = Math.min(MOST_PARTS, Math.ceil(minutes / PART_MINUTES));
  return {
    areas: [...areas].sort(),
    journeys: [...journeys].sort(),
    parts: Array.from({ length: parts }, (_, index) => index + 1),
    rehearse: MAP.rehearse.some((area) => areas.has(area)),
    catalog: areas.has('catalog') || areas.has('everything')
  };
}

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);

/** The files a pull request changes, from GitHub's merge of it into main; a rename counts as both names */
export const changedInMerge = () => git('diff', '--name-only', '--no-renames', 'HEAD^1', 'HEAD');

/** The files this branch changes against main, committed or not */
export function changedHere() {
  const [base] = git('merge-base', 'origin/main', 'HEAD');
  return [
    ...new Set([...git('diff', '--name-only', '--no-renames', base), ...git('ls-files', '-o', '--exclude-standard')])
  ];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const ci = args.includes('--ci');
  const tracked = new Set(git('ls-files', '-co', '--exclude-standard'));
  const plan = planFor(ci ? changedInMerge() : changedHere(), (path) => tracked.has(path));
  console.log(`Areas: ${plan.areas.join(', ') || 'none'}`);
  console.log(`Journeys: ${plan.journeys.join(', ') || 'none beyond smoke'}`);
  console.log(`Update rehearsal: ${plan.rehearse ? 'yes' : 'no'}`);
  console.log(`Published catalog (npm run test:catalog): ${plan.catalog ? 'yes' : 'no'}`);
  if (ci) {
    const files = plan.journeys.map((journey) => `tests/browser/${journey}.spec.ts`).join(' ');
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `files=${files}\nparts=${JSON.stringify(plan.parts)}\nrehearse=${plan.rehearse}\ncatalog=${plan.catalog}\n`
    );
  } else if (!args.includes('--list') && plan.journeys.length) {
    const files = plan.journeys.map((journey) => `tests/browser/${journey}.spec.ts`);
    const run = spawnSync(
      'npx',
      ['playwright', 'test', '-c', 'tests/browser/playwright.config.ts', ...files, ...args],
      {
        cwd: ROOT,
        stdio: 'inherit'
      }
    );
    process.exitCode = run.status ?? 1;
  }
}
