/**
 * `npm run test:full`: dispatches Full on GitHub for clean main and follows it (decisions 0206 and 0207).
 */
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { repository } from '../release/release-gate.mjs';

export function full(command) {
  const git = (...args) => command('git', args);
  const sha = git('rev-parse', 'HEAD');
  if (
    git('branch', '--show-current') !== 'main' ||
    git('status', '--porcelain') ||
    git('ls-remote', 'origin', 'refs/heads/main').split(/\s/)[0] !== sha
  )
    throw Error('Full needs a clean checkout at the current origin/main.');
  const repo = repository(git('remote', 'get-url', 'origin'));
  const gh = (...args) => command('gh', [...args, '--repo', repo]);
  const url = gh('workflow', 'run', 'ci.yml', '--ref', 'main');
  const id = url.match(/\/actions\/runs\/(\d+)\/?$/)?.[1];
  if (!id) throw Error('The dispatch did not return a run URL. Check Actions before dispatching again.');
  const info = JSON.parse(gh('run', 'view', id, '--json', 'headSha,headBranch,event'));
  if (info.headSha !== sha || info.headBranch !== 'main' || info.event !== 'workflow_dispatch')
    throw Error('The dispatched run does not match this main commit. See ' + url);
  console.log('Full', sha, url);
  command('gh', ['run', 'watch', id, '--repo', repo, '--exit-status', '--interval', '20'], true);
  return url;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const url = full((program, args, inherit) =>
    execFileSync(program, args, {
      encoding: 'utf8',
      stdio: inherit ? 'inherit' : ['ignore', 'pipe', 'inherit']
    })?.trim()
  );
  console.log('Full passed.', url);
}
