#!/usr/bin/env node
/**
 * Sets up Publish to production (decision 0081), once, on the Mac that holds both sites' files:
 *
 *   npm run setup:promote              asks for the two tokens below and puts each where it belongs
 *   npm run setup:promote -- --share   only gives GitHub the current site files again
 *
 * 1. A Cloudflare API token that may deploy Workers and use D1 (Cloudflare › My Profile › API Tokens › Create Token ›
 *    "Edit Cloudflare Workers", with Account › D1 › Edit added). It goes to GitHub, as a secret of the "production"
 *    environment, which only main may use. It never touches staging.
 * 2. A fine-grained GitHub token for jfbaro/fluent alone, with Actions: Read and write (GitHub › Settings › Developer
 *    settings › Fine-grained tokens). It goes to staging's Worker as the secret GITHUB_PROMOTE_TOKEN, so staging's
 *    admin can start .github/workflows/promote.yml and follow it. It can do nothing else.
 *
 * Then GitHub gets the site files (tools/release/site-files.mjs), and staging's admin shows the button. Tokens are
 * read without echo and never written to disk. Needs the GitHub CLI signed in as the repository's owner (gh auth login).
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { PROMOTE_WORKFLOW } from '../../packages/shared/src/release-checks.ts';
import { REPOSITORY } from '../../packages/shared/src/repository.ts';
import { ENVIRONMENT, putGitHubSecret, shareSiteFiles } from './promotion.mjs';
import { readSiteFiles } from './site-files.mjs';
import { siteOf } from './sites.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const { values } = parseArgs({ options: { share: { type: 'boolean' } } });
const staging = siteOf({ staging: true });

try {
  execFileSync('gh', ['auth', 'status'], { stdio: 'ignore' });
} catch {
  throw new Error('Sign the GitHub CLI in first: gh auth login');
}
readSiteFiles(root); // stops here unless both sites are set up on this computer

if (!values.share) {
  const cloudflare = await askHidden('Cloudflare API token (Edit Cloudflare Workers, plus D1 Edit): ');
  const account = await cloudflareAccount(cloudflare);
  const githubToken = await askHidden(`GitHub fine-grained token (${REPOSITORY}, Actions: Read and write): `);
  await checkGitHubToken(githubToken);

  // The environment only main may use, so a branch or a pull request can never reach its secrets
  gh(['api', '-X', 'PUT', `repos/${REPOSITORY}/environments/${ENVIRONMENT}`, '--input', '-'], {
    input: JSON.stringify({ deployment_branch_policy: { protected_branches: false, custom_branch_policies: true } })
  });
  const policies = JSON.parse(
    gh(['api', `repos/${REPOSITORY}/environments/${ENVIRONMENT}/deployment-branch-policies`])
  ).branch_policies;
  if (!policies.some((policy) => policy.name === 'main'))
    gh([
      'api',
      '-X',
      'POST',
      `repos/${REPOSITORY}/environments/${ENVIRONMENT}/deployment-branch-policies`,
      '-f',
      'name=main',
      '-f',
      'type=branch'
    ]);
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
    : `Publish to production is set up. Staging's admin › Releases shows the button: ${readUrl()}/admin/#releases`
);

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

/** Reads a line from the terminal without showing it */
function askHidden(question) {
  return new Promise((done, stop) => {
    const input = process.stdin;
    if (!input.isTTY) stop(new Error('Run npm run setup:promote in a terminal: it asks for the tokens.'));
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

/** The GitHub token must read this repository's Actions; it is refused here rather than on staging later */
async function checkGitHubToken(token) {
  const res = await fetch(`https://api.github.com/repos/${REPOSITORY}/actions/workflows/${PROMOTE_WORKFLOW}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'fluent-setup' }
  });
  if (res.status === 404) throw new Error(`GitHub has no ${PROMOTE_WORKFLOW} on main, or the token cannot see it.`);
  if (!res.ok)
    throw new Error(`GitHub refused the token (${res.status}). Give it ${REPOSITORY}, Actions: Read and write.`);
}
