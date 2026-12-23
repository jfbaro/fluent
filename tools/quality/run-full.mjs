/**
 * Starts one clean main run on GitHub and follows it (0206, 0513):
 *
 *   npm run test:full         everything the code can prove, with no site and no account
 *   npm run verify:staging    the security of the release staging serves, before production takes it
 *   npm run test:weekly       the weekly security review, now
 *
 * The last two first check the two staging accounts in their Chrome profiles on the trusted Mac (0488).
 */
import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { repository } from '../release/release-gate.mjs';
import { REPOSITORY } from '../../packages/shared/src/repository.ts';
import { prepare } from './staging/prepare.mjs';

const RUNS = {
  full: { label: 'Full', file: 'ci.yml' },
  staging: { label: 'Verify staging', file: 'verify-staging.yml', accounts: true, generation: true },
  weekly: { label: 'Weekly security', file: 'weekly-security.yml', accounts: true }
};

/** How often to ask for a run GitHub has just started: for some seconds it answers that there is none */
const LOOKS = 6;
const LOOK_EVERY_MS = 2000;

export async function start(kind, command, preflight = prepare, wait = sleep) {
  const { label, file, accounts, generation } = RUNS[kind];
  const git = (...args) => command('git', args);
  function cleanMain() {
    const sha = git('rev-parse', 'HEAD');
    if (
      git('branch', '--show-current') !== 'main' ||
      git('status', '--porcelain') ||
      git('ls-remote', 'origin', 'refs/heads/main').split(/\s/)[0] !== sha ||
      repository(git('remote', 'get-url', 'origin')) !== REPOSITORY
    )
      throw Error(label + ' needs a clean checkout at the current Fluent origin/main.');
    return sha;
  }
  const sha = cleanMain();
  const inputs = [];
  if (accounts) {
    const sample = await preflight(sha, label);
    if (!/^[a-f0-9]{64}$/.test(sample?.id) || !/^[1-9]\d*$/.test(sample.generation))
      throw Error('Missing staging evidence. No workflow started.');
    if (cleanMain() !== sha) throw Error('The checkout changed during staging sign-in.');
    inputs.push('--raw-field', 'staging_sample=' + sample.id);
    if (generation) inputs.push('--raw-field', 'generation=' + sample.generation);
  }
  const gh = (...args) => command('gh', [...args, '--repo', REPOSITORY]);
  const url = gh('workflow', 'run', file, '--ref', 'main', ...inputs);
  const id = url.match(/\/actions\/runs\/(\d+)\/?$/)?.[1];
  if (!id) throw Error('The dispatch did not return a run URL. Check Actions before dispatching again.');
  let info;
  for (let look = 1; !info; look++) {
    try {
      info = JSON.parse(gh('run', 'view', id, '--json', 'headSha,headBranch,event'));
    } catch (error) {
      if (look === LOOKS) throw error;
      await wait(LOOK_EVERY_MS);
    }
  }
  if (info.headSha !== sha || info.headBranch !== 'main' || info.event !== 'workflow_dispatch')
    throw Error('The dispatched run does not match this main commit. See ' + url);
  console.log(label, sha, url);
  command('gh', ['run', 'watch', id, '--repo', REPOSITORY, '--exit-status', '--interval', '20'], true);
  return url;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const kind = process.argv[2]?.replace(/^--/, '') ?? 'full';
  if (!Object.hasOwn(RUNS, kind)) throw Error('Usage: run-full.mjs [--staging | --weekly]');
  const url = await start(kind, (program, args, inherit) =>
    execFileSync(program, args, {
      encoding: 'utf8',
      stdio: inherit ? 'inherit' : ['ignore', 'pipe', 'inherit']
    })?.trim()
  );
  console.log('Passed:', RUNS[kind].label, url);
}
