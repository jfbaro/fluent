/**
 * What a commit needs before production gets it (decisions 0061 and 0063). `deploy` asks before it builds anything
 * and stops with every reason that is missing:
 *
 *   1. this checkout is main as GitHub has it, with no change to a tracked file;
 *   2. every check GitHub ran on that commit is green, and every journey ran in Chrome and Safari;
 *   3. the same commit was deployed to staging and passed its check there.
 */
import { execFileSync } from 'node:child_process';

const BROWSERS = ['chrome', 'safari'];
/** The full browser run's jobs, as ci.yml and browser.yml name them */
const JOURNEY = /^Every journey \/ (chrome|safari), part \d+$/;
const GREEN = new Set(['success', 'skipped', 'neutral']);

const short = (commit) => commit.slice(0, 7);

/**
 * Problems with the checks GitHub ran on one commit (its check runs, as the REST API lists them). A check run again
 * counts by its latest attempt. Journeys must have passed, not been skipped.
 */
export function checkProblems(checkRuns) {
  const latest = new Map();
  for (const run of checkRuns) {
    const seen = latest.get(run.name);
    if (!seen || run.id > seen.id) latest.set(run.name, run);
  }
  const runs = [...latest.values()];
  const problems = [];
  for (const run of runs) {
    const journey = JOURNEY.test(run.name);
    if (run.status !== 'completed') problems.push(`${run.name} has not finished`);
    else if (journey ? run.conclusion !== 'success' : !GREEN.has(run.conclusion))
      problems.push(`${run.name}: ${run.conclusion}`);
  }
  for (const browser of BROWSERS)
    if (!runs.some((run) => JOURNEY.exec(run.name)?.[1] === browser))
      problems.push(`every journey has not run in ${browser === 'chrome' ? 'Chrome' : 'Safari'} on this commit`);
  return problems;
}

/** Problems with staging for this commit, from the record `deploy --staging` keeps after a passing check */
export function stagingProblems(staging, commit) {
  const checked = staging?.checked;
  if (!checked) return ['staging has not passed a check yet: run npm run deploy -- --staging first'];
  if (checked.commit !== commit)
    return [
      `staging last passed its check on ${short(checked.commit)}, not ${short(commit)}: deploy this commit to staging first`
    ];
  return [];
}

/** The commit this checkout is at, with "+changes" when a tracked file differs from it */
export function checkoutCommit(root) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const head = git('rev-parse', 'HEAD');
  return git('status', '--porcelain', '--untracked-files=no') ? `${head}+changes` : head;
}

/** The commit and the problems that keep it from production */
export async function productionProblems(root, staging) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  git('fetch', '--quiet', 'origin', 'main');
  const commit = checkoutCommit(root);
  const main = git('rev-parse', 'FETCH_HEAD');
  const problems = [];
  if (commit.endsWith('+changes')) problems.push('a tracked file has changes that are not committed');
  else if (commit !== main)
    problems.push(`this checkout is at ${short(commit)}, but main on GitHub is at ${short(main)}: git pull --ff-only`);
  else problems.push(...checkProblems(await checkRuns(repository(git('remote', 'get-url', 'origin')), commit)));
  problems.push(...stagingProblems(staging, commit));
  return { commit, problems };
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
