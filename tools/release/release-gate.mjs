/**
 * What a commit needs before production gets it (decisions 0061, 0063 and 0081). `deploy` asks before it builds
 * anything, on the Mac or on GitHub, and stops with every reason that is missing:
 *
 *   1. this checkout is a commit on main as GitHub has it, with no change to a tracked file;
 *   2. every check GitHub ran on that commit is green, and every journey ran in Chrome and Safari;
 *   3. staging passed its check on the same commit, and still serves the release that passed.
 *
 * The staging admin's Publish to production panel shows the same conditions (worker/src/promotion.ts) and reads the
 * checks with the same function, checkProblems.
 */
import { execFileSync } from 'node:child_process';
import { checkProblems } from '../../packages/shared/src/release-checks.ts';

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
 */
export async function productionProblems(root, staging) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  git('fetch', '--quiet', 'origin', 'main');
  const commit = checkoutCommit(root);
  const problems = [];
  if (commit.endsWith('+changes')) problems.push('a tracked file has changes that are not committed');
  else if (!onMain(root, commit))
    problems.push(`${short(commit)} is not on main as GitHub has it: production takes only commits from main`);
  else problems.push(...checkProblems(await checkRuns(repository(git('remote', 'get-url', 'origin')), commit)));
  const [pass, served] = await Promise.all([staging.record('staging-pass'), staging.status()]);
  problems.push(...stagingProblems(pass, served, commit));
  return { commit, pass, problems };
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

async function checkRuns(repo, commit) {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'fluent-deploy' };
  const token = process.env.GITHUB_TOKEN ?? ghToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const runs = [];
  for (let page = 1; ; page++) {
    const url = `https://api.github.com/repos/${repo}/commits/${commit}/check-runs?per_page=100&page=${page}`;
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(`GitHub answered ${res.status} when asked for the checks of ${short(commit)}`);
    const body = await res.json();
    runs.push(...body.check_runs);
    if (!body.check_runs.length || runs.length >= body.total_count) return runs;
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
