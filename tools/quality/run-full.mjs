/** Check the two local Chrome profiles before starting one clean main run (0206, 0488). */
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { repository } from '../release/release-gate.mjs';
import { REPOSITORY } from '../../packages/shared/src/repository.ts';
import { prepare } from './staging/prepare.mjs';

export async function full(command, preflight = prepare, weekly = false) {
  const label = weekly ? 'Weekly security' : 'Full';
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
  const sample = await preflight(sha, weekly ? 'Weekly security' : 'CI');
  if (!/^[a-f0-9]{64}$/.test(sample)) throw Error('Missing staging evidence. No workflow started.');
  if (cleanMain() !== sha) throw Error('The checkout changed during staging sign-in.');
  const repo = REPOSITORY;
  const gh = (...args) => command('gh', [...args, '--repo', repo]);
  const url = gh(
    'workflow',
    'run',
    weekly ? 'weekly-security.yml' : 'ci.yml',
    '--ref',
    'main',
    '--raw-field',
    'staging_sample=' + sample
  );
  const id = url.match(/\/actions\/runs\/(\d+)\/?$/)?.[1];
  if (!id) throw Error('The dispatch did not return a run URL. Check Actions before dispatching again.');
  const info = JSON.parse(gh('run', 'view', id, '--json', 'headSha,headBranch,event'));
  if (info.headSha !== sha || info.headBranch !== 'main' || info.event !== 'workflow_dispatch')
    throw Error('The dispatched run does not match this main commit. See ' + url);
  console.log(label, sha, url);
  command('gh', ['run', 'watch', id, '--repo', repo, '--exit-status', '--interval', '20'], true);
  return url;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const weekly = process.argv[2] === '--weekly';
  const url = await full(
    (program, args, inherit) =>
      execFileSync(program, args, {
        encoding: 'utf8',
        stdio: inherit ? 'inherit' : ['ignore', 'pipe', 'inherit']
      })?.trim(),
    prepare,
    weekly
  );
  console.log(weekly ? 'Weekly security passed.' : 'Full passed.', url);
}
