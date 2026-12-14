/**
 * What GitHub must say about a commit before production takes it (decisions 0061, 0063 and 0081). The deploy tool
 * (tools/release/release-gate.mjs) and the staging admin's Publish to production panel (worker/src/promotion.ts) read
 * a commit's check runs the same way, with this one function.
 */

/** The workflow that publishes to production (.github/workflows/promote.yml) and the name of its one job */
export const PROMOTE_WORKFLOW = 'promote.yml';
export const PROMOTE_JOB = 'Publish to production';

/** One check run, as GitHub's REST API lists them for a commit */
export interface CheckRun {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
}

const BROWSERS = ['chrome', 'safari'] as const;
/** The full browser run's jobs, as ci.yml and browser.yml name them */
const JOURNEY = /^Every journey \/ (chrome|safari), part \d+$/;
const GREEN = new Set(['success', 'skipped', 'neutral']);

/**
 * Problems with the checks GitHub ran on one commit. A check run again counts by its latest attempt. Journeys must
 * have passed, not been skipped. A publish to production of the commit is not a check of it, so it never counts:
 * otherwise a running or failed publish would hold up the next one.
 */
export function checkProblems(checkRuns: CheckRun[]): string[] {
  const latest = new Map<string, CheckRun>();
  for (const run of checkRuns) {
    if (run.name === PROMOTE_JOB) continue;
    const seen = latest.get(run.name);
    if (!seen || run.id > seen.id) latest.set(run.name, run);
  }
  const runs = [...latest.values()];
  const problems: string[] = [];
  for (const run of runs) {
    const journey = JOURNEY.test(run.name);
    if (run.status !== 'completed') problems.push(`${run.name} has not finished`);
    else if (journey ? run.conclusion !== 'success' : !GREEN.has(run.conclusion ?? ''))
      problems.push(`${run.name}: ${run.conclusion}`);
  }
  for (const browser of BROWSERS)
    if (!runs.some((run) => JOURNEY.exec(run.name)?.[1] === browser))
      problems.push(`every journey has not run in ${browser === 'chrome' ? 'Chrome' : 'Safari'} on this commit`);
  return problems;
}

/** A commit as git and GitHub write it in full */
export const COMMIT = /^[0-9a-f]{40}$/;
