/** Check both accounts on this Mac before dispatch. Only filtered evidence goes to GitHub (0488). */
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { REPOSITORY } from '../../../packages/shared/src/repository.ts';
import { readPublication } from '../../release/checked-publication.mjs';
import { setEnvironmentSecret } from '../../release/github-secret.mjs';
import { browserPolicies, signIn } from './browser-profiles.mjs';
import { STAGING_ORIGIN } from './policies.mjs';
import { encodeSample } from './sample.mjs';

export const ENVIRONMENT = 'staging-security';

function configuration(path) {
  return JSON.parse(
    execFileSync('gh', ['api', 'repos/' + REPOSITORY + '/environments/' + ENVIRONMENT + path], { encoding: 'utf8' })
  );
}

export function requireMainOnly(get = configuration) {
  const branch = get('').deployment_branch_policy;
  const { branch_policies: rules, total_count: count } = get('/deployment-branch-policies');
  if (
    branch?.custom_branch_policies !== true ||
    branch.protected_branches !== false ||
    count !== 1 ||
    rules?.length !== 1 ||
    rules[0].name !== 'main' ||
    rules[0].type !== 'branch'
  ) {
    throw Error('Restrict the staging-security environment to the main branch before dispatch.');
  }
}

async function checkStaging({
  check = requireMainOnly,
  collect = browserPolicies,
  publication = readPublication
} = {}) {
  check();
  const sample = await collect();
  const release = await publication(STAGING_ORIGIN);
  if (String(release.generation) !== sample.generation) throw Error('Staging changed during the check.');
  return { sample, release };
}

// GitHub assigns a unique increasing number per workflow. A concurrent dispatch must fail closed.
function nextRun(workflow) {
  const file = workflow === 'Verify staging' ? 'verify-staging.yml' : 'weekly-security.yml';
  const runs = JSON.parse(
    execFileSync('gh', ['run', 'list', '--repo', REPOSITORY, '--workflow', file, '--limit', '10', '--json', 'number'], {
      encoding: 'utf8'
    })
  );
  return 1 + Math.max(0, ...runs.map((run) => run.number));
}

export async function prepare(sha, workflow, { send = setEnvironmentSecret, next = nextRun, ...checks } = {}) {
  const { sample, release } = await checkStaging(checks);
  const { id, value } = encodeSample(sample, release, sha, workflow, next(workflow));
  send(ENVIRONMENT, 'STAGING_BROWSER_SAMPLE', value);
  return { id, generation: sample.generation };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.env.CI || process.platform !== 'darwin') throw Error('Run this check on the trusted Mac.');
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 2 || args[0] !== '--login'))
    throw Error('Usage: npm run check:staging [-- --login admin|learner]');
  const { sample } = await checkStaging({
    check: () => {
      requireMainOnly();
      if (args.length) signIn(args[1]);
    }
  });
  console.log('Both accounts verified on staging generation ' + sample.generation + '. No workflow started.');
}
