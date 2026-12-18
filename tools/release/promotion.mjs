/**
 * The Mac's side of Publish to production (decision 0081). The button in staging's admin starts
 * .github/workflows/promote.yml, which runs `npm run deploy` for production on GitHub. That run needs the site files
 * (site-files.mjs), which GitHub keeps as a secret of its "production" environment. Whenever a command changes them
 * here, this records their digest on staging and gives GitHub the new copy, so the run on GitHub never deploys
 * settings older than the Mac's.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { REPOSITORY } from '../../packages/shared/src/repository.ts';
import { sitePublisher } from './publisher.mjs';
import { packSiteFiles, readSiteFiles, siteFilesDigest } from './site-files.mjs';
import { siteOf } from './sites.mjs';

/** The GitHub environment that holds the Cloudflare token and the site files; only main may use it */
export const ENVIRONMENT = 'production';
/** The secret that holds the site files there */
export const SITE_FILES_SECRET = 'FLUENT_SITE_FILES';

/** The repository's owner, who approves every publish to production on GitHub (decision 0261) */
export const OWNER = REPOSITORY.split('/')[0];

/**
 * How the "production" environment is set: only main may use it, and the owner must approve every run before any step
 * runs or any secret is released. The owner is the only maintainer and starts runs with their own token, so approving
 * one's own run stays allowed; administrators cannot skip the rules.
 * @param {number} ownerId GitHub's id for the owner
 */
export function environmentSettings(ownerId) {
  return {
    wait_timer: 0,
    prevent_self_review: false,
    can_admins_bypass: false,
    reviewers: [{ type: 'User', id: ownerId }],
    deployment_branch_policy: { protected_branches: false, custom_branch_policies: true }
  };
}

/**
 * What the environment GitHub returns still lacks, in words: empty once the owner must approve and only main may use it
 * @param {{ protection_rules?: { type: string, reviewers?: { reviewer?: { id: number } }[] }[],
 *   deployment_branch_policy?: { custom_branch_policies?: boolean } | null, can_admins_bypass?: boolean }} environment
 * @param {number} ownerId
 */
export function environmentProblems(environment, ownerId) {
  const rule = environment.protection_rules?.find((r) => r.type === 'required_reviewers');
  const problems = [];
  if (!rule?.reviewers?.some((r) => r.reviewer?.id === ownerId))
    problems.push(`GitHub does not ask ${OWNER} to approve a run of the ${ENVIRONMENT} environment`);
  if (environment.deployment_branch_policy?.custom_branch_policies !== true)
    problems.push(`the ${ENVIRONMENT} environment can be used from any branch, not only main`);
  if (environment.can_admins_bypass === true)
    problems.push(`administrators can skip the ${ENVIRONMENT} environment's rules`);
  return problems;
}

/** Where the Cloudflare token is made (npm run setup:promote opens it) */
export const CLOUDFLARE_TOKEN_PAGE = 'https://dash.cloudflare.com/profile/api-tokens';

/**
 * Where the GitHub token is made, its name, owner, expiry and permission filled in (GitHub's template URLs). Which
 * repository it reaches cannot be filled in: the person picks fluent there.
 */
export const GITHUB_TOKEN_PAGE = `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({
  name: 'Fluent staging: publish button',
  description: `Lets staging's admin start Publish to production (${REPOSITORY}, decision 0081). Actions only.`,
  target_name: REPOSITORY.split('/')[0],
  expires_in: '366',
  actions: 'write'
})}`;

/** Whether npm run setup:promote has been run on this computer: staging's deployment record says so */
export function promotionSetUp(root) {
  const file = siteOf({ staging: true }).deploymentFile(root);
  return existsSync(file) && JSON.parse(readFileSync(file, 'utf8')).publishToProduction === true;
}

/** Puts a secret into GitHub's production environment through the GitHub CLI, the value on standard input */
export function putGitHubSecret(name, value) {
  execFileSync('gh', ['secret', 'set', name, '--env', ENVIRONMENT, '--repo', REPOSITORY], {
    input: value,
    stdio: ['pipe', 'inherit', 'inherit']
  });
}

/**
 * Records the digest of the site files on staging and, once Publish to production is set up, gives GitHub their new
 * copy. Run after any command that may have changed them. Does nothing until both sites are set up.
 */
export async function shareSiteFiles(root) {
  const sites = [siteOf({}), siteOf({ staging: true })];
  if (sites.some((site) => !existsSync(site.deploymentFile(root)))) return;
  const files = readSiteFiles(root);
  await sitePublisher(root, sites[1]).keep('site-files', { digest: siteFilesDigest(files) });
  if (!promotionSetUp(root)) return;
  try {
    putGitHubSecret(SITE_FILES_SECRET, packSiteFiles(files));
  } catch {
    throw new Error(
      'GitHub still holds the old site files, so Publish to production will refuse to run until it has the new ' +
        'ones. Sign the GitHub CLI in (gh auth login), then run: npm run setup:promote -- --share'
    );
  }
}
