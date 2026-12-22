/**
 * Installs Playwright's browsers and the system packages they need on a GitHub runner, with a time limit and two more
 * tries: `node tools/quality/install-browsers.mjs chromium webkit`. On 22 December 2026 the runner's Ubuntu mirror
 * served one job at about 18 kB/s and the job spent its whole hour here, without running a test. A new try goes on
 * from the packages already downloaded, from the next mirror in the runner's list.
 */
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../local-files.mjs';

const TRIES = 3;
/** Most installs take under a minute; three tries of this still leave a 20-minute job time to run */
const LIMIT = '3m';
const PLAYWRIGHT = [process.execPath, join(ROOT, 'node_modules/playwright/cli.js')];

/** Runs a command, its output in the job's log; true when it succeeded */
const runs = (command) => spawnSync(command[0], command.slice(1), { stdio: 'inherit' }).status === 0;

/** Stops a command and everything it started after the limit, so nothing keeps apt's lock for the next try */
const limited = (command) => ['timeout', '--kill-after=10s', LIMIT, ...command];

/** The runner lists its mirrors by priority: without the first, apt asks the next one */
const leaveMirror = ['sudo', 'sed', '-i', '/priority:1$/d', '/etc/apt/apt-mirrors.txt'];
/** Finishes a package a stopped try left half installed, which apt would refuse to go on from */
const finishPackages = ['sudo', 'dpkg', '--configure', '-a'];

/**
 * @param {string[]} browsers Playwright's names of the browsers
 * @param {{ run?: (command: string[]) => boolean, log?: (line: string) => void }} [options]
 */
export function installBrowsers(browsers, { run = runs, log = console.log } = {}) {
  const attempt = (what, command, recover = []) => {
    for (let n = 1; n <= TRIES; n++) {
      if (run(command)) return;
      log(`${what}: try ${n} of ${TRIES} failed or took more than ${LIMIT}`);
      if (n < TRIES) for (const step of recover) run(step);
    }
    throw new Error(`${what} did not install in ${TRIES} tries`);
  };
  // Run as root from outside: a limit without its rights could not stop the apt-get that Playwright starts with sudo
  attempt(
    `System packages for ${browsers.join(' and ')}`,
    ['sudo', ...limited([...PLAYWRIGHT, 'install-deps', ...browsers])],
    [leaveMirror, finishPackages]
  );
  attempt(`Playwright's ${browsers.join(' and ')}`, limited([...PLAYWRIGHT, 'install', ...browsers]));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const browsers = process.argv.slice(2);
  if (!browsers.length) throw new Error('Name the browsers to install: chromium, webkit');
  installBrowsers(browsers);
}
