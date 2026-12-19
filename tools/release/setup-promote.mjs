#!/usr/bin/env node
/**
 * Sets up Publish to production (decision 0081), once, on the Mac that holds both sites' files:
 *
 *   npm run setup:promote              makes the two tokens below with you and puts each where it belongs
 *   npm run setup:promote -- --approval   only makes GitHub ask you to approve every publish (no tokens needed)
 *   npm run setup:promote -- --share      only gives GitHub the current site files again
 *
 * Lists the steps, opens each token page on macOS, and asks for an explicit hidden paste (0222).
 * 1. A Cloudflare API token that may deploy Workers and use D1 ("Edit Cloudflare Workers" template, plus Account ›
 *    D1 › Edit). It goes to GitHub, as a secret of the "production" environment, which only main may use. It never
 *    touches staging.
 * 2. A fine-grained GitHub token for jfbaro/fluent alone, with Actions: Read and write (the page opens with the name,
 *    owner, a year's expiry and that permission filled in). It goes to staging's Worker as the secret
 *    GITHUB_PROMOTE_TOKEN, so staging's admin can start .github/workflows/promote.yml and follow it. It can do
 *    nothing else.
 *
 * It also makes the "production" environment ask the owner to approve every run, from main only (decision 0261): the
 * button in staging's admin only asks, and nothing changes in production until the owner approves on GitHub.
 *
 * Then GitHub gets the site files (tools/release/site-files.mjs), and staging's admin shows the button. Tokens are
 * never shown or written to disk. Needs the GitHub CLI signed in as the repository's owner (gh auth login).
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { PROMOTE_WORKFLOW } from '../../packages/shared/src/release-checks.ts';
import { REPOSITORY } from '../../packages/shared/src/repository.ts';
import {
  CLOUDFLARE_TOKEN_PAGE,
  ENVIRONMENT,
  GITHUB_TOKEN_PAGE,
  OWNER,
  environmentProblems,
  environmentSettings,
  putGitHubSecret,
  shareSiteFiles
} from './promotion.mjs';
import { readSiteFiles } from './site-files.mjs';
import { siteOf } from './sites.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const { values } = parseArgs({ options: { share: { type: 'boolean' }, approval: { type: 'boolean' } } });
if (values.share && values.approval) throw new Error('Use --share or --approval, not both.');
const staging = siteOf({ staging: true });

try {
  execFileSync('gh', ['auth', 'status'], { stdio: 'ignore' });
} catch {
  throw new Error('Sign the GitHub CLI in first: gh auth login');
}

if (values.approval) {
  await requireApproval();
  console.log(`GitHub now asks ${OWNER} to approve every publish to production, from main only.`);
  process.exit(0);
}
readSiteFiles(root); // stops here unless both sites are set up on this computer

if (!values.share) {
  if (!process.stdin.isTTY) throw new Error('Run npm run setup:promote in a terminal.');
  const cloudflare = await token(CLOUDFLARE_TOKEN_PAGE, 'Cloudflare', [
    'Create Token, then "Edit Cloudflare Workers": Use template.',
    'Permissions: + Add more, then Account › D1 › Edit.',
    'Limit Account Resources to the account that runs Fluent.',
    'Continue to summary, Create Token, then Copy.'
  ]);
  const account = await cloudflareAccount(cloudflare);
  const githubToken = await token(GITHUB_TOKEN_PAGE, 'GitHub', [
    'Check the name, expiry and Actions: Read and write.',
    'Repository access: Only select repositories, then choose fluent.',
    'Generate token, confirm, then copy the token (the copy button beside it).'
  ]);
  await checkGitHubToken(githubToken);
  console.log('Workflow found. Only a publish request can confirm Actions write access.');

  // The environment only main may use, and that asks the owner before anything runs or any secret is released
  await requireApproval();
  putGitHubSecret('CLOUDFLARE_API_TOKEN', cloudflare);
  putGitHubSecret('CLOUDFLARE_ACCOUNT_ID', account);

  execFileSync('npx', ['wrangler', 'secret', 'put', 'GITHUB_PROMOTE_TOKEN', '--config', staging.config(root)], {
    cwd: root,
    input: githubToken,
    stdio: ['pipe', 'inherit', 'inherit']
  });
  const file = staging.deploymentFile(root);
  const deployment = JSON.parse(readFileSync(file, 'utf8'));
  deployment.publishToProduction = true;
  writeFileSync(file, JSON.stringify(deployment, null, 2));
}

await shareSiteFiles(root);
console.log(
  values.share
    ? 'GitHub has the current site files.'
    : `Publish to production is set up. GitHub asks ${OWNER} to approve every publish (a notification in the GitHub app). ` +
        `Staging's admin › Releases shows the button: ${readUrl()}/admin/#releases`
);

/**
 * Makes the "production" environment ask the owner to approve every run, and only main may use it (decision 0261),
 * then reads it back from GitHub: setup stops unless the environment now says so. Safe to run again.
 */
async function requireApproval() {
  const owner = JSON.parse(gh(['api', 'user']));
  if (owner.login.toLowerCase() !== OWNER.toLowerCase())
    throw new Error(`The GitHub CLI is signed in as ${owner.login}, not ${OWNER}: gh auth login`);
  const environment = `repos/${REPOSITORY}/environments/${ENVIRONMENT}`;
  gh(['api', '-X', 'PUT', environment, '--input', '-'], { input: JSON.stringify(environmentSettings(owner.id)) });
  const policies = JSON.parse(gh(['api', `${environment}/deployment-branch-policies`])).branch_policies;
  if (!policies.some((policy) => policy.name === 'main'))
    gh(['api', '-X', 'POST', `${environment}/deployment-branch-policies`, '-f', 'name=main', '-f', 'type=branch']);
  const problems = environmentProblems(JSON.parse(gh(['api', environment])), owner.id);
  if (problems.length)
    throw new Error(`The ${ENVIRONMENT} environment is not set as it should be:\n  - ${problems.join('\n  - ')}`);
}

function gh(args, { input } = {}) {
  return execFileSync('gh', args, {
    encoding: 'utf8',
    input,
    stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'inherit']
  });
}

function readUrl() {
  return JSON.parse(readFileSync(staging.deploymentFile(root), 'utf8')).url;
}

async function token(page, site, steps) {
  console.log(`\n${site} token. Open ${page}`);
  steps.forEach((step, i) => console.log(`  ${i + 1}. ${step}`));
  if (process.platform === 'darwin') {
    try {
      execFileSync('open', [page]);
    } catch {
      console.log('Open the link above in your browser.');
    }
  }
  const value = await askHidden(`Paste the ${site} token here (hidden): `);
  if (!value) throw new Error('No token supplied. Run npm run setup:promote to try again.');
  return value;
}

/** Reads a line from the terminal without showing it */
function askHidden(question) {
  return new Promise((done, stop) => {
    const input = process.stdin;
    process.stdout.write(question);
    input.setRawMode(true);
    input.setEncoding('utf8');
    input.resume();
    let value = '';
    const finish = (error) => {
      input.setRawMode(false);
      input.pause();
      input.off('data', read);
      process.stdout.write('\n');
      if (error) stop(error);
      else done(value.trim());
    };
    function read(chunk) {
      for (const char of chunk) {
        if (char === '\r' || char === '\n') return finish();
        if (char === '\u0003') return finish(new Error('Stopped.'));
        value = char === '\u007f' ? value.slice(0, -1) : value + char;
      }
    }
    input.on('data', read);
  });
}

/** The account the Cloudflare token works in, once it is shown to deploy Workers and read D1 there */
async function cloudflareAccount(token) {
  const api = async (path) => {
    const res = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    return { ok: res.ok, body: await res.json().catch(() => ({})) };
  };
  if ((await api('/user/tokens/verify')).body.result?.status !== 'active')
    throw new Error('Cloudflare does not take that token. Copy it again from Cloudflare › My Profile › API Tokens.');
  const accounts = (await api('/accounts')).body.result ?? [];
  if (accounts.length !== 1)
    throw new Error(`The token reaches ${accounts.length} accounts. Limit it to the one Fluent runs in.`);
  const id = accounts[0].id;
  if (!(await api(`/accounts/${id}/workers/scripts`)).ok)
    throw new Error('The token may not manage Workers. Make it from the "Edit Cloudflare Workers" template.');
  if (!(await api(`/accounts/${id}/d1/database?per_page=1`)).ok)
    throw new Error('The token may not use D1. Add Account › D1 › Edit to it.');
  return id;
}

/** A public read cannot prove Actions write access. Never enable or start a workflow to test a token. */
async function checkGitHubToken(token) {
  const res = await fetch(`https://api.github.com/repos/${REPOSITORY}/actions/workflows/${PROMOTE_WORKFLOW}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'fluent-setup' }
  });
  if (res.status === 404) throw new Error(`GitHub has no ${PROMOTE_WORKFLOW} on main, or the token cannot see it.`);
  if (!res.ok)
    throw new Error(`GitHub refused the token (${res.status}). Give it ${REPOSITORY}, Actions: Read and write.`);
}
