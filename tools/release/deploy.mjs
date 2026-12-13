#!/usr/bin/env node
/**
 * A release, to staging first and then to production (decisions 0061 and 0063):
 *
 *   npm run deploy -- --staging --note "what changed"
 *   npm run deploy -- --note "what changed"
 *
 * Each first compares staging with production (tools/release/parity.mjs, decision 0077): staging refuses while it
 * lacks a setting, secret or admin switch production has, production at any difference. Then it builds, applies
 * new migrations, deploys the Worker (stable /sw.js and /admin), publishes the learner release and checks the site
 * from outside (tools/release/check-site.mjs). Staging remembers the commit that passed. Production refuses before
 * building anything unless this checkout is main as GitHub has it, every check GitHub ran on that commit is green
 * with every journey in Chrome and Safari, and staging passed on the same commit; and it publishes only the release
 * staging serves.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { listed, MATCHES, parityGaps } from './parity.mjs';
import { checkoutCommit, productionProblems } from './release-gate.mjs';
import { siteOf } from './sites.mjs';
import { newVapidKeys, REMINDER_CRON } from './vapid.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const { values } = parseArgs({ options: { staging: { type: 'boolean' }, note: { type: 'string' } } });
const site = siteOf(values);
const config = site.config(root);
const deploymentFile = site.deploymentFile(root);
if (!existsSync(config))
  throw new Error(`Set ${site.name} up first: npm run setup:cloudflare${values.staging ? ' -- --staging' : ''}`);
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { cwd: root, stdio: 'inherit', ...opts });
const read = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {});
const deployment = read(deploymentFile);
const staging = values.staging ? deployment : read(siteOf({ staging: true }).deploymentFile(root));

const commit = checkoutCommit(root);
if (site.name === 'production') {
  const gate = await productionProblems(root, staging);
  if (gate.problems.length) {
    console.error(
      `Production refused for ${gate.commit.slice(0, 7)}:\n${gate.problems.map((p) => `  - ${p}`).join('\n')}`
    );
    process.exit(1);
  }
}

// Study reminders (decision 0024) on a deployment set up before they existed: create the Web Push keys once,
// and add the public key and the cron trigger to the site's configuration.
if (!deployment.vapidPublicKey) {
  const keys = newVapidKeys();
  run('npx', ['wrangler', 'secret', 'put', 'VAPID_PRIVATE_KEY', '--config', config], {
    input: keys.privateKey,
    stdio: ['pipe', 'inherit', 'inherit']
  });
  deployment.vapidPublicKey = keys.publicKey;
  writeFileSync(deploymentFile, JSON.stringify(deployment, null, 2));
}
const wranglerConfig = JSON.parse(readFileSync(config, 'utf8'));
wranglerConfig.vars = { ...wranglerConfig.vars, VAPID_PUBLIC_KEY: deployment.vapidPublicKey };
wranglerConfig.triggers = { crons: [REMINDER_CRON] };
writeFileSync(config, JSON.stringify(wranglerConfig, null, 2));

// Staging tests a release only if it runs like production (decision 0077). Staging stops while it lacks something
// production has; production stops at any difference, so a setting tried on staging first reaches both or neither.
const gaps = parityGaps(root);
const stopping = site.name === 'staging' ? gaps.filter((gap) => gap.stagingLacks) : gaps;
if (stopping.length) {
  const fix =
    site.name === 'staging'
      ? 'Give staging the same: npm run setup:cloudflare -- --staging, with the option production was set up with.'
      : 'Give production the same with npm run setup:cloudflare (it asks what a production deploy asks), or undo ' +
        'the change on staging.';
  const who = site.name === 'staging' ? 'Staging' : 'Production';
  console.error(`${who} refused: staging differs from production.\n${listed(stopping)}\n${fix}`);
  process.exit(1);
}
if (gaps.length) console.warn(`Staging differs from production, which production will refuse:\n${listed(gaps)}`);
else console.log(MATCHES);
if (site.name === 'staging') {
  // A failed check must not leave an earlier pass of the same commit standing
  delete deployment.checked;
  writeFileSync(deploymentFile, JSON.stringify(deployment, null, 2));
}

run('npm', ['run', 'build']);
const release = JSON.parse(readFileSync(join(root, 'build/release/release.json'), 'utf8'));
if (site.name === 'production') {
  // The same commit builds the same release; make sure it is the one staging serves.
  const html = await (await fetch(`${staging.url}/`, { headers: { Accept: 'text/html' }, cache: 'no-store' })).text();
  if (!html.includes(release.manifestKey)) {
    console.error(`Production refused: staging does not serve release ${release.releaseId}. Deploy to staging again.`);
    process.exit(1);
  }
}
run('npx', ['wrangler', 'd1', 'migrations', 'apply', 'DB', '--remote', '--config', config]);
const message = values.note ? ['--message', values.note] : [];
run('npx', ['wrangler', 'deploy', '--config', config, '--tag', commit.slice(0, 12), ...message]);
const siteFlag = values.staging ? ['--staging'] : [];
run('node', ['tools/release/publish.mjs', ...siteFlag, ...(values.note ? ['--note', values.note] : [])]);
run('node', ['tools/release/check-site.mjs', ...siteFlag]);

if (site.name === 'staging') {
  deployment.checked = { commit, releaseId: release.releaseId, at: new Date().toISOString() };
  writeFileSync(deploymentFile, JSON.stringify(deployment, null, 2));
  console.log(
    commit.endsWith('+changes')
      ? 'Staging passed, but with uncommitted changes: production will not take it. Commit, then deploy to staging again.'
      : `Staging passed on ${commit.slice(0, 7)}. Production can take this commit once every check on GitHub is green.`
  );
}
