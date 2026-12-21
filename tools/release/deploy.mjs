#!/usr/bin/env node
/**
 * A release, to staging first and then to production (decisions 0061, 0063 and 0081):
 *
 *   npm run deploy -- --staging --note "what changed"
 *   npm run deploy -- --note "what changed"        (or Publish to production in staging's admin)
 *
 * Each first compares staging with production (tools/release/parity.mjs, decision 0077): staging refuses while it
 * lacks a setting, secret or admin switch production has, production at any difference.
 *
 * Staging builds here, applies new migrations, deploys the Worker (stable /sw.js and /admin), publishes the learner
 * release built here with every recording, checks the site from outside (tools/release/check-site.mjs) and records its
 * pass on staging with the commit.
 *
 * Production refuses before building anything unless this checkout is a commit on main as GitHub has it, every check
 * GitHub ran on it is green with every journey in Chrome and Safari, and staging passed on the same commit and still
 * serves the release that passed (release-gate.mjs). Then it builds and deploys the Worker from the commit, copies the
 * release staging serves byte for byte (copy-release.mjs), checks production from outside and tells staging what
 * production now serves. Staging's Publish to production button runs this same command on GitHub
 * (.github/workflows/promote.yml), with the site files GitHub keeps (site-files.mjs).
 */
import { execFileSync } from 'node:child_process';
import { optionalText, replaceText, ROOT } from '../local-files.mjs';
import { parseArgs } from 'node:util';
import { releaseClips } from './clips.mjs';
import { readPublication, requirePublication } from './checked-publication.mjs';
import { copyRelease } from './copy-release.mjs';
import { oldAddressCommand, oldAddressConfig, oldAddressProblem, servesFluent } from './domain.mjs';
import { oldAddressOf } from '../../packages/shared/src/old-address.ts';
import { listed, MATCHES, parityGaps } from './parity.mjs';
import { shareSiteFiles } from './promotion.mjs';
import { publishBuild } from './publish.mjs';
import { sitePublisher } from './publisher.mjs';
import { checkoutCommit, productionProblems, requestedReleaseProblems, requireFullRun } from './release-gate.mjs';
import { readSiteFiles, siteFilesDigest } from './site-files.mjs';
import { bindLearnerStore } from './learner-config.mjs';
import { bindAdminAnalytics, siteOf } from './sites.mjs';
import { newVapidKeys, REMINDER_CRON } from './vapid.mjs';

const { values } = parseArgs({ options: { staging: { type: 'boolean' }, note: { type: 'string' } } });
const site = siteOf(values);
const config = site.config(ROOT);
const deploymentFile = site.deploymentFile(ROOT);
const configText = optionalText(config);
const deploymentText = optionalText(deploymentFile);
if (configText === undefined || deploymentText === undefined)
  throw new Error(`Missing ${site.name} site files. Recover the original files before deploying.`);
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { cwd: ROOT, stdio: 'inherit', ...opts });
const deployment = JSON.parse(deploymentText);
/** On GitHub (promote.yml) the site files come from a secret, and nothing here may change them */
const onGitHub = process.env.GITHUB_ACTIONS === 'true';
const staging = sitePublisher(ROOT, siteOf({ staging: true }));

const commit = checkoutCommit(ROOT);
let pass = null;
if (site.name === 'production') {
  const gate = await productionProblems(ROOT, staging, sitePublisher(ROOT, site));
  gate.problems.push(...requestedReleaseProblems(gate.pass, process.env.PROMOTE_RELEASE));
  if (onGitHub) gate.problems.push(...(await siteFilesProblems()));
  if (gate.problems.length) {
    console.error(
      `Production refused for ${gate.commit.slice(0, 7)}:\n${gate.problems.map((p) => `  - ${p}`).join('\n')}`
    );
    process.exit(1);
  }
  pass = gate.pass;
} else await requireFullRun(ROOT);

// Study reminders (decision 0024) on a deployment set up before they existed: create the Web Push keys once,
// and add the public key and the cron trigger to the site's configuration.
if (!deployment.vapidPublicKey) {
  if (onGitHub) throw new Error(`${site.name} has no Web Push keys: deploy it from the Mac once first.`);
  const keys = newVapidKeys();
  run('npx', ['wrangler', 'secret', 'put', 'VAPID_PRIVATE_KEY', '--config', config], {
    input: keys.privateKey,
    stdio: ['pipe', 'inherit', 'inherit']
  });
  deployment.vapidPublicKey = keys.publicKey;
  replaceText(deploymentFile, JSON.stringify(deployment, null, 2));
}
const wranglerConfig = JSON.parse(configText);
// Phones installed from the workers.dev address stay there (decision 0123): a deploy keeps it on, or off only as
// setup:cloudflare --old-address off left it, and never undoes a return made in the dashboard (decision 0500)
const oldAddress = oldAddressOf(wranglerConfig.vars?.PUBLIC_ORIGIN);
const lost =
  oldAddressProblem(wranglerConfig, deployment) ??
  (wranglerConfig.workers_dev === false && oldAddress && (await servesFluent(oldAddress.old))
    ? `${oldAddress.old} answers again, though the site's record says it is off (turned back on in the dashboard?). ` +
      `Keep it with ${oldAddressCommand(site.name, 'on')}, or turn it off again with ` +
      `${oldAddressCommand(site.name, 'off')}.`
    : null);
if (lost) {
  console.error(`${site.name} refused: ${lost}`);
  process.exit(1);
}
wranglerConfig.vars = { ...wranglerConfig.vars, VAPID_PUBLIC_KEY: deployment.vapidPublicKey };
if (oldAddress) wranglerConfig.vars.OLD_ADDRESS = oldAddressConfig(wranglerConfig.workers_dev === false).OLD_ADDRESS;
wranglerConfig.triggers = { crons: [REMINDER_CRON, '* * * * *'] };
wranglerConfig.vars.MAIL_SLOTS = site.name === 'staging' ? 1 : 7;
wranglerConfig.cache = { enabled: true };
bindLearnerStore(wranglerConfig);
bindAdminAnalytics(wranglerConfig, site);
replaceText(config, JSON.stringify(wranglerConfig, null, 2));

// Staging tests a release only if it runs like production (decision 0077). Staging stops while it lacks something
// production has; production stops at any difference, so a setting tried on staging first reaches both or neither.
const gaps = parityGaps(ROOT);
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
// A failed check must not leave an earlier pass standing. A staging Worker older than its records (before decision
// 0081) answers 404 and has no pass to clear.
if (site.name === 'staging') await staging.keep('staging-pass', null).catch(unlessOlderWorker);

run('npm', ['run', 'build']);
run('npx', ['wrangler', 'd1', 'migrations', 'apply', 'DB', '--remote', '--config', config]);
const message = values.note ? ['--message', values.note] : [];
run('npx', ['wrangler', 'deploy', '--config', config, '--tag', commit.slice(0, 12), ...message]);
const siteFlag = values.staging ? ['--staging'] : [];

// Reporting can never change a gate result or conceal the original failure.
async function outsideCheck(expected) {
  const target = sitePublisher(ROOT, site);
  let passed = false;
  try {
    run('node', ['tools/release/check-site.mjs', ...siteFlag]);
    if (expected) {
      requirePublication(expected, await readPublication(target.base));
      if (checkoutCommit(ROOT) !== commit) throw Error('The checkout changed during the staging check.');
    }
    passed = true;
  } finally {
    await target.reportCheck(passed).catch(() => console.warn('Could not record the outside check in Health.'));
  }
}

if (site.name === 'staging') {
  const release = await publishBuild(ROOT, staging, values.note);
  await outsideCheck(release);
  if (commit.endsWith('+changes'))
    console.log(
      'Staging passed, but with uncommitted changes: production will not take it. Commit, then deploy again.'
    );
  else {
    await staging.keep('staging-pass', {
      commit,
      releaseId: release.releaseId,
      manifestKey: release.manifestKey,
      productionGaps: gaps.map((gap) => gap.text)
    });
    console.log(`Staging passed on ${commit.slice(0, 7)}. Production can take it once every check on GitHub is green.`);
  }
  await shareSiteFiles(ROOT);
} else {
  const copied = await copyRelease({
    from: staging,
    to: sitePublisher(ROOT, site),
    clips: releaseClips(ROOT),
    expect: pass.manifestKey,
    note: values.note
  });
  await outsideCheck();
  await staging.keep('production-release', { commit, ...copied });
  console.log(
    `Production serves release ${copied.releaseId} from ${commit.slice(0, 7)}, generation ${copied.generation}.`
  );
  // A deploy from the Mac may have changed production's files (the Web Push keys above): GitHub gets them too
  if (!onGitHub) await shareSiteFiles(ROOT);
}

/** On GitHub: the copy of the site files must be the one the Mac has now, or the deploy would put back old settings */
async function siteFilesProblems() {
  const recorded = await staging.record('site-files');
  const digest = siteFilesDigest(readSiteFiles(ROOT));
  if (recorded?.digest === digest) return [];
  return [
    'GitHub holds older site files than the Mac: run npm run setup:promote -- --share on the Mac, then press again'
  ];
}

function unlessOlderWorker(error) {
  if (error.status !== 404) throw error;
}
