/**
 * What a commit needs before production gets it (decisions 0061, 0063, 0081 and 0108). `deploy` asks before it builds
 * anything, on the Mac or on GitHub, and stops with every reason that is missing:
 *
 *   1. this checkout is a commit on main as GitHub has it, with no change to a tracked file;
 *   2. every check GitHub ran on that commit is green, every journey ran in Chrome and Safari, and the update
 *      rehearsal took a phone from every production generation in upgrade-bases.json to it, in both browsers;
 *   3. the generation production serves now is one of those bases;
 *   4. staging passed its check on the same commit, and still serves the release that passed;
 *   5. Verify staging passed on the generation staging serves, in a run started after that check
 *      (npm run verify:staging, 0513).
 *
 * The staging admin's Publish to production panel shows the same conditions (worker/src/release/promotion.ts) and reads the
 * checks with the same function, checkProblems.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { VERIFY_STAGING_WORKFLOW, checkProblems, stagingVerified } from '../../packages/shared/src/release-checks.ts';

const short = (commit) => commit.slice(0, 7);

/**
 * Problems with staging for this commit, from the pass `deploy --staging` records there after its check, and the
 * release staging serves now
 * @param {{ commit: string, releaseId: string, manifestKey: string } | null} pass
 * @param {{ releaseId: string | null, manifestKey: string | null }} served
 */
export function stagingProblems(pass, served, commit) {
  if (!pass) return ['staging has not passed a check since it last changed: run npm run deploy -- --staging first'];
  if (pass.commit !== commit)
    return [
      `staging last passed its check on ${short(pass.commit)}, not ${short(commit)}: deploy this commit to staging first`
    ];
  if (served.manifestKey !== pass.manifestKey)
    return [
      `staging serves release ${served.releaseId ?? 'none'}, not ${pass.releaseId}, which passed: deploy to staging again`
    ];
  return [];
}

/**
 * Problems with the release a publish was asked for, when it was asked for one (Publish to production on GitHub,
 * decision 0261): the owner may approve hours later, and staging may have a newer release by then. The release in the
 * request must still be the one that passed.
 * @param {{ releaseId: string } | null} pass
 * @param {string | undefined} requested
 */
export function requestedReleaseProblems(pass, requested) {
  if (!requested || !pass || pass.releaseId === requested) return [];
  return [
    `the publish was asked for release ${requested}, but the release that passed on staging is ${pass.releaseId}: ask again from staging`
  ];
}

/**
 * The production generations phones may still run, which the update rehearsal starts from (decision 0108)
 * @returns {{ generation: number, commit: string }[]}
 */
export function upgradeBases(root) {
  return JSON.parse(readFileSync(join(root, 'tools/release/upgrade-bases.json'), 'utf8')).production;
}

/**
 * Problems with the bases for the generation production serves now: the rehearsal must have started from it, or
 * the phones that run it were never shown to take this commit
 * @param {{ generation: number }[]} bases
 * @param {{ generation: number } | null} live
 */
export function basesProblems(bases, live) {
  if (!live?.generation || bases.some((base) => base.generation === live.generation)) return [];
  return [
    `production serves generation ${live.generation}, which the update rehearsal does not start from: add it to ` +
      'tools/release/upgrade-bases.json with the commit it came from, merge, and let the rehearsal run on main'
  ];
}

/** The commit this checkout is at, with "+changes" when a tracked file differs from it */
export function checkoutCommit(root) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const head = git('rev-parse', 'HEAD');
  return git('status', '--porcelain', '--untracked-files=no') ? `${head}+changes` : head;
}

/**
 * The commit, staging's pass and the problems that keep the commit from production
 * @param {string} root
 * @param {ReturnType<import('./publisher.mjs').publisher>} staging
 * @param {ReturnType<import('./publisher.mjs').publisher>} production
 */
export async function productionProblems(root, staging, production) {
  const { commit, problems } = await releaseProblems(root);
  const bases = upgradeBases(root);
  problems.push(...basesProblems(bases, await production.status()));
  const [pass, served] = await Promise.all([staging.record('staging-pass'), staging.status()]);
  problems.push(
    ...stagingProblems(pass, served, commit),
    ...(await stagingReviewProblems(originRepository(root), served.generation, pass))
  );
  return { commit, pass, problems };
}

export function fullRunPassed(run, commit) {
  return (
    run?.head_sha === commit &&
    Number.isSafeInteger(run.id) &&
    run.run_attempt === 1 &&
    run.head_branch === 'main' &&
    run.event === 'workflow_dispatch' &&
    run.status === 'completed' &&
    run.conclusion === 'success'
  );
}

/** What the code must have proved before setup or deploy can change anything on either site (0178, 0513) */
export async function releaseProblems(root) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  git('fetch', '--quiet', 'origin', 'main');
  const commit = checkoutCommit(root);
  const problems = [];
  const bases = upgradeBases(root);
  if (commit.endsWith('+changes')) problems.push('a tracked file has changes that are not committed');
  else if (!onMain(root, commit))
    problems.push(`${short(commit)} is not on main as GitHub has it: both sites require a commit from main`);
  else {
    const repo = originRepository(root);
    const latest = await github(
      repo,
      'actions/workflows/ci.yml/runs?branch=main&event=workflow_dispatch&head_sha=' + commit + '&per_page=1'
    );
    const run = latest.workflow_runs?.[0];
    const generations = bases.map((base) => base.generation);
    if (!fullRunPassed(run, commit))
      problems.push('Run npm run test:full on clean main and wait for this commit to pass on its first attempt.');
    else {
      const jobs = await pages(repo, `actions/runs/${run.id}/attempts/1/jobs`, 'jobs');
      problems.push(...fullJobProblems(jobs, generations));
    }
    const runs = await pages(repo, `commits/${commit}/check-runs`, 'check_runs');
    problems.push(...checkProblems(runs, generations));
  }
  return { commit, problems };
}

export async function requireFullRun(root) {
  const { commit, problems } = await releaseProblems(root);
  if (problems.length)
    throw new Error(`Release refused for ${short(commit)}:
${problems.join('\n')}`);
}

/**
 * Whether main as GitHub has it (just fetched) contains the commit. Production may take a commit that main has since
 * moved past: staging passed it, and Jean tested it there.
 */
function onMain(root, commit) {
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', commit, 'FETCH_HEAD'], { cwd: root, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/** owner/name of a GitHub remote, from its https or ssh address */
export function repository(remote) {
  const match = /github\.com[:/]([^/]+\/[^/]+?)(\.git)?$/.exec(remote.trim());
  if (!match) throw new Error(`origin is not a GitHub repository: ${remote}`);
  return match[1];
}

const originRepository = (root) =>
  repository(execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: root, encoding: 'utf8' }));

async function github(repo, path) {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'fluent-deploy' };
  const token = process.env.GITHUB_TOKEN ?? ghToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch('https://api.github.com/repos/' + repo + '/' + path, { headers });
  if (!res.ok) throw new Error('GitHub could not verify the release checks (HTTP ' + res.status + ').');
  return res.json();
}

// The job used to pass with both tools and the upload skipped. Verify the steps on the same attempt (0486).
const STAGING_STEPS = [
  'Require both staging sessions and one generation',
  'Check both roles with ZAP offline',
  'Check both cache policies with Nuclei offline',
  'Upload staging security reports',
  'Require the capture, both offline checks and the reports'
];

function stagingStepProblems(steps) {
  const problems = [];
  for (const name of STAGING_STEPS) {
    const found = Array.isArray(steps) ? steps.filter((step) => step?.name === name) : [];
    if (found.length !== 1 || found[0].status !== 'completed' || found[0].conclusion !== 'success')
      problems.push(`Staging step "${name}" must pass once in Verify staging`);
  }
  return problems;
}

// In addition to the mandatory browser parts, rehearsals and summary in checkProblems.
export function fullJobProblems(jobs, generations) {
  const problems = checkProblems(jobs, generations);
  for (const name of [
    'Format, types, unused code, unit tests, build',
    'Quality / Lighthouse, installability, security headers, bundle size',
    'Every promise proved',
    'Dependency licences',
    'Action cost budgets',
    'Full security / Dependency advisories and signatures',
    'Full security / Secrets in the whole history',
    'Full security / Code and workflow scan',
    'Full security / CodeQL',
    'Full security / OSV dependencies'
  ]) {
    const found = jobs.filter((job) => job.name === name);
    if (found.length !== 1 || found[0].conclusion !== 'success') problems.push(name + ' must pass once in Full');
  }
  return problems;
}

/**
 * Problems with the security check of what staging serves, from the run that names its generation and started after
 * staging's last pass (0513)
 * @param {string} repo
 * @param {number} generation
 * @param {{ at: number } | null} pass
 */
export async function stagingReviewProblems(repo, generation, pass) {
  const list = await github(
    repo,
    `actions/workflows/${VERIFY_STAGING_WORKFLOW}/runs?branch=main&event=workflow_dispatch&status=success&per_page=50`
  );
  const run = stagingVerified(list.workflow_runs ?? [], generation, pass?.at);
  if (!run)
    return [
      `staging generation ${generation} has not passed its security check since the last deploy to staging: run npm run verify:staging first`
    ];
  return stagingJobProblems(await pages(repo, `actions/runs/${run.id}/attempts/1/jobs`, 'jobs'));
}

/** Every job of Verify staging must have passed once, and so must each step of the check with both accounts (0486) */
export function stagingJobProblems(jobs) {
  const problems = [];
  for (const name of [
    'Public staging release / Release and headers',
    'Staging security / Authenticated headers',
    'Staging verified'
  ]) {
    const found = jobs.filter((job) => job.name === name);
    if (found.length !== 1 || found[0].conclusion !== 'success')
      problems.push(name + ' must pass once in Verify staging');
    else if (name.startsWith('Staging security / ')) problems.push(...stagingStepProblems(found[0].steps));
  }
  return problems;
}

async function pages(repo, path, key) {
  const runs = [];
  for (let page = 1; ; page++) {
    const body = await github(repo, `${path}?per_page=100&page=${page}`);
    runs.push(...body[key]);
    if (runs.length === body.total_count) return runs;
    if (!body[key].length || runs.length > body.total_count) throw new Error('Incomplete GitHub result. Check again.');
  }
}

/** The GitHub CLI's token when it is signed in, which lifts the 60 requests an hour GitHub allows without one */
function ghToken() {
  try {
    return execFileSync('gh', ['auth', 'token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return undefined;
  }
}
