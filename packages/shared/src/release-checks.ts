/**
 * What GitHub must say about a commit before production takes it (decisions 0061, 0063, 0081 and 0108). The deploy
 * tool (tools/release/release-gate.mjs) and the staging admin's Publish to production panel (worker/src/release/promotion.ts)
 * read a commit's check runs the same way, with this one function.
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

/** The workflow that checks the security of the release staging serves (verify-staging.yml, 0513) */
export const VERIFY_STAGING_WORKFLOW = 'verify-staging.yml';

/** One run of that workflow, as GitHub's REST API lists them */
export interface StagingRun {
  id: number;
  display_title: string;
  head_branch: string | null;
  event: string;
  run_attempt: number;
  created_at: string;
  status: string;
  conclusion: string | null;
}

/**
 * The run that verified what staging serves now. The workflow names each run after the generation it checked, but a
 * deploy that changes only the Worker, which sends the headers, keeps the generation. So the run must also have started
 * after staging's last deploy passed its outside check (`passedAt`, epoch milliseconds); without a pass, none counts.
 */
export const stagingVerified = <T extends StagingRun>(
  runs: readonly T[],
  generation: number,
  passedAt: number | undefined
): T | undefined =>
  runs.find(
    (run) =>
      run.display_title === `Verify staging generation ${generation}` &&
      run.head_branch === 'main' &&
      run.event === 'workflow_dispatch' &&
      run.run_attempt === 1 &&
      passedAt !== undefined &&
      Date.parse(run.created_at) > passedAt &&
      run.status === 'completed' &&
      run.conclusion === 'success'
  );

const BROWSERS = ['chrome', 'safari'] as const;
/** The full browser run's jobs, as ci.yml and browser.yml name them */
const JOURNEY = /^Every journey \/ (chrome|safari), part \d+$/;
/** The update rehearsal's jobs, one per browser and production generation still on phones (rehearsal.yml, 0108) */
const REHEARSAL = /^Update rehearsal \/ (chrome|safari) from generation (\d+)$/;

/** The name of the update rehearsal's job for one browser and one production generation */
export const rehearsalJob = (browser: (typeof BROWSERS)[number], generation: number) =>
  `Update rehearsal / ${browser} from generation ${generation}`;
const FULL_SUMMARY = 'Full release summary';
/**
 * Checks of the release staging serves, which GitHub lists under whichever commit main was at. They say nothing about
 * that commit; production asks for them by generation instead (0513).
 */
const OF_STAGING = /^(Staging security|Public staging release) \/ |^(Staging verified|Weekly security summary)$/;
const GREEN = new Set(['success', 'skipped', 'neutral']);

/**
 * Problems with the checks GitHub ran on one commit. A check run again counts by its latest attempt. Journeys and the
 * update rehearsal must have passed, not been skipped, in both browsers. A publish to production of the commit is not
 * a check of it, so it never counts: otherwise a running or failed publish would hold up the next one. Neither does a
 * check of what staging serves (OF_STAGING).
 *
 * `generations`, when known (the deploy reads them from tools/release/upgrade-bases.json), are the production
 * generations the rehearsal must have started from, each in both browsers.
 */
export function checkProblems(checkRuns: CheckRun[], generations: number[] = []): string[] {
  const latest = new Map<string, CheckRun>();
  for (const run of checkRuns) {
    if (run.name === PROMOTE_JOB || OF_STAGING.test(run.name)) continue;
    const seen = latest.get(run.name);
    if (!seen || run.id > seen.id) latest.set(run.name, run);
  }
  const runs = [...latest.values()];
  const problems: string[] = [];
  for (const run of runs) {
    const mustPass = run.name === FULL_SUMMARY || JOURNEY.test(run.name) || REHEARSAL.test(run.name);
    if (run.status !== 'completed') problems.push(`${run.name} has not finished`);
    else if (mustPass ? run.conclusion !== 'success' : !GREEN.has(run.conclusion ?? ''))
      problems.push(`${run.name}: ${run.conclusion}`);
  }
  if (!latest.has(FULL_SUMMARY)) problems.push(FULL_SUMMARY + ' is missing');
  const named = (browser: string) => (browser === 'chrome' ? 'Chrome' : 'Safari');
  for (const browser of BROWSERS) {
    if (!runs.some((run) => JOURNEY.exec(run.name)?.[1] === browser))
      problems.push(`every journey has not run in ${named(browser)} on this commit`);
    else
      for (const part of [1, 2, 3, 4]) {
        const name = `Every journey / ${browser}, part ${part}`;
        if (!latest.has(name)) problems.push(`${name} is missing`);
      }
    if (!runs.some((run) => REHEARSAL.exec(run.name)?.[1] === browser))
      problems.push(`the update rehearsal has not run in ${named(browser)} on this commit`);
    else
      for (const generation of generations)
        if (!runs.some((run) => run.name === rehearsalJob(browser, generation)))
          problems.push(`the update rehearsal has not started from generation ${generation} in ${named(browser)}`);
  }
  return problems;
}

/** A commit as git and GitHub write it in full */
export const COMMIT = /^[0-9a-f]{40}$/;
