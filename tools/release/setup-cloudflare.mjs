#!/usr/bin/env node
/**
 * One-time provisioning in the owner's Cloudflare account (run on your Mac):
 *   npx wrangler login
 *   npm run setup:cloudflare -- --owner you@example.com
 *
 * Creates the D1 database and R2 bucket, writes .fluent/wrangler.production.jsonc, applies migrations,
 * deploys the Worker, stores generated secrets, allowlists the owner as the first administrator, publishes and
 * checks the site from outside. Safe to re-run: existing resources and secrets are reused. Staging runs like
 * production (decision 0077): give a new setting to staging first, then to production; once production exists, a
 * run there asks what a production deploy asks (main, green on GitHub, passed on staging) and takes the release staging
 * serves, and a run on staging makes production wait for the next staging deploy.
 *
 * Staging (decision 0063), a second Worker with its own database, bucket and secrets, where every release is
 * deployed and checked before production. Sign-ups are open there as in production, and an invited test learner lets
 * `deploy -- --staging` sign in and study (tools/release/check-site.mjs). Every option below takes --staging too:
 *   npm run setup:cloudflare -- --staging
 *
 * Own domain (the domain must already be in this Cloudflare account, for example bought in Registrar). Give each site
 * its own address, staging first. The Worker answers on the new address and on its workers.dev address, which stays on
 * for the phones installed from it (decision 0123, docs/operations/deploy.md):
 *   npm run setup:cloudflare -- --staging --domain staging.fluent.example.dev
 *   npm run setup:cloudflare -- --domain fluent.example.dev
 * The old workers.dev address, once no browser has used it for the site's quiet days (decision 0500; staging first,
 * and production only after staging's has been turned back on once). `on` brings the same address back at any time:
 *   npm run setup:cloudflare -- --staging --old-address off
 *   npm run setup:cloudflare -- --staging --old-address on
 * Email codes through Resend (decision 0107; free up to 100 emails a day): verify a domain at resend.com/domains,
 * save an API key with sending access to ~/.config/fluent/resend-key (tools/release/resend-setup.mjs), then
 *   npm run setup:cloudflare -- --sender auth@fluent.example.com
 * (--resend-key-file <path> reads the key from elsewhere; --otp-delivery admin-relay goes back to relayed codes)
 * Ko-fi tips in the admin (token from Ko-fi › More › API › Webhooks):
 *   npm run setup:cloudflare -- --kofi-token <verification token>
 * Human check on sign-in (a Turnstile widget for your domain, Managed mode; docs/operations/deploy.md):
 *   npm run setup:cloudflare -- --turnstile-site-key <site key> --turnstile-secret <secret key>
 * Sign in with Google (a free OAuth client from Google Cloud; docs/operations/google-sign-in.md), from the JSON file
 * Google Cloud downloads, so the secret is never on the command line (npm echoes it):
 *   npm run setup:cloudflare -- --google-json ~/Downloads/client_secret_<...>.json
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { releaseClips } from './clips.mjs';
import { copyRelease } from './copy-release.mjs';
import { d1Rows } from './d1.mjs';
import {
  cleanDomain,
  domainConfig,
  oldAddressConfig,
  oldAddressFor,
  oldAddressOffProblems,
  waitUntilDomainAnswers,
  waitUntilOldAddressIs
} from './domain.mjs';
import { googleClient } from './google-client.mjs';
import { listed, parityGaps } from './parity.mjs';
import { shareSiteFiles } from './promotion.mjs';
import { publishBuild } from './publish.mjs';
import { sitePublisher } from './publisher.mjs';
import { checkoutCommit, productionProblems, requireFullRun } from './release-gate.mjs';
import { RESEND_KEY_FILE, resendKey, senderProblem } from './resend-setup.mjs';
import { bindLearnerStore } from './learner-config.mjs';
import { bindAdminAnalytics, siteOf } from './sites.mjs';
import { newVapidKeys, REMINDER_CRON } from './vapid.mjs';
import { ROOT } from '../local-files.mjs';
import { utcDay } from '../../packages/shared/src/time.ts';

const { values } = parseArgs({
  options: {
    owner: { type: 'string' },
    domain: { type: 'string' },
    'otp-delivery': { type: 'string' },
    sender: { type: 'string' },
    'resend-key-file': { type: 'string' },
    'kofi-token': { type: 'string' },
    'turnstile-site-key': { type: 'string' },
    'turnstile-secret': { type: 'string' },
    'google-client-id': { type: 'string' },
    'google-secret': { type: 'string' },
    'google-json': { type: 'string' },
    'old-address': { type: 'string' },
    staging: { type: 'boolean' }
  }
});
const site = siteOf(values);
mkdirSync(join(ROOT, '.fluent'), { recursive: true });
const config = site.config(ROOT);
const deploymentFile = site.deploymentFile(ROOT);
const read = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {});
const deployment = read(deploymentFile);
// Staging is set up after production, for the same owner
deployment.owner ??= site.name === 'staging' ? read(siteOf({}).deploymentFile(ROOT)).owner : undefined;

const wrangler = (args, opts = {}) =>
  execFileSync('npx', ['wrangler', ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: opts.input ? ['pipe', 'pipe', 'inherit'] : ['inherit', 'pipe', 'inherit'],
    input: opts.input
  });

console.log(wrangler(['whoami']).trim());

// The old workers.dev address (decision 0500): turned off only after its quiet days, staging first; on at any time.
const oldAddressChoice = values['old-address'];
if (oldAddressChoice !== undefined && !['off', 'on'].includes(oldAddressChoice))
  throw new Error('--old-address is off or on.');
const today = utcDay();
if (oldAddressChoice === 'off' && !deployment.oldAddressOff) {
  if (!deployment.url) throw new Error(`Set up ${site.name} first; --old-address comes after its own address.`);
  const domain = cleanDomain(values.domain ?? deployment.domain);
  const lastUse = d1Rows({ root: ROOT, config }, `SELECT value FROM app_settings WHERE key = 'oldAddressLastUse'`)[0]
    ?.value;
  const problems = oldAddressOffProblems({
    site: site.name,
    domain,
    lastUse: typeof lastUse === 'string' ? lastUse : null,
    today,
    stagingRecord: read(siteOf({ staging: true }).deploymentFile(ROOT))
  });
  if (problems.length) {
    console.error(`The old address stays on:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    process.exit(1);
  }
}

// Once production exists, setup deploys and publishes there like a release, so it asks what a release asks
// (decisions 0063 and 0077): main as GitHub has it, green with every journey, and passed on staging.
let pass = null;
if (site.name === 'production' && deployment.url) {
  const gate = await productionProblems(
    ROOT,
    sitePublisher(ROOT, siteOf({ staging: true })),
    sitePublisher(ROOT, site)
  );
  pass = gate.pass;
  if (gate.problems.length) {
    console.error(
      `Production setup refused for ${gate.commit.slice(0, 7)}:\n${gate.problems.map((p) => `  - ${p}`).join('\n')}`
    );
    process.exit(1);
  }
} else await requireFullRun(ROOT);

// A setting changed on staging was not there when staging last passed, so that pass no longer counts: production
// waits until a staging deploy has checked the new setting (decision 0077).
const firstSetup = !deployment.url;
if (site.name === 'staging' && !firstSetup)
  await sitePublisher(ROOT, site)
    .keep('staging-pass', null)
    .catch((error) => {
      // A staging Worker older than its records (before decision 0081) has no pass to clear
      if (error.status !== 404) throw error;
    });
// Before decision 0081 the Mac kept staging's pass here
delete deployment.checked;

// D1
if (!deployment.d1Id) {
  const list = JSON.parse(wrangler(['d1', 'list', '--json']));
  const existing = list.find((d) => d.name === site.database);
  if (existing) deployment.d1Id = existing.uuid;
  else {
    const out = wrangler(['d1', 'create', site.database]);
    deployment.d1Id = /"?database_id"?\s*[:=]\s*"([0-9a-f-]{36})"/.exec(out)?.[1];
  }
  if (!deployment.d1Id) throw new Error('Could not determine the D1 database id.');
}

// R2
try {
  wrangler(['r2', 'bucket', 'create', site.bucket]);
} catch {
  console.log(`R2 bucket ${site.bucket} already exists (or creation was refused; check the output above).`);
}

const domain = cleanDomain(values.domain ?? deployment.domain);
const { routes, vars: domainVars } = domainConfig(domain);
const oldAddress = oldAddressFor(domain);
if (oldAddressChoice && !oldAddress)
  throw new Error(`${site.name} has no known old address to turn ${oldAddressChoice} (decision 0500).`);
// What the record says from now on: the day it went off, and the last day it came back and answered
const oldAddressOff = oldAddressChoice
  ? oldAddressChoice === 'off'
    ? (deployment.oldAddressOff ?? today)
    : undefined
  : deployment.oldAddressOff;
const { workers_dev: workersDev, OLD_ADDRESS } = oldAddressConfig(Boolean(oldAddressOff));
const delivery = values['otp-delivery'] ?? (values.sender ? 'email' : (deployment.otpDelivery ?? 'admin-relay'));
const sender = (values.sender ?? deployment.sender ?? '').trim().toLowerCase();
const turnstileSiteKey = values['turnstile-site-key']?.trim() ?? deployment.turnstileSiteKey ?? '';
const google = googleClient(values);
const googleClientId = google.id || deployment.googleClientId || '';
const owner = values.owner?.trim().toLowerCase() ?? deployment.owner ?? '';
if (delivery === 'dev-log') throw new Error('dev-log prints codes and is for local development only.');
if (!['email', 'admin-relay'].includes(delivery)) throw new Error(`--otp-delivery is email or admin-relay.`);
// Emailed codes go through Resend (decision 0107): a sender on a verified domain, and the API key the first time
const resend =
  delivery === 'email' && (values['resend-key-file'] || !deployment.resend)
    ? resendKey(values['resend-key-file'] ?? RESEND_KEY_FILE)
    : null;
if (delivery === 'email') {
  const problem = senderProblem(sender);
  if (problem) throw new Error(sender ? problem : 'Emailed codes need --sender, an address on your Resend domain.');
}
// Web Push keys for study reminders (decision 0024): the public key is a plain variable, the private key a secret.
const vapid = deployment.vapidPublicKey ? null : newVapidKeys();
if (vapid) deployment.vapidPublicKey = vapid.publicKey;
const wranglerConfig = {
  $schema: '../node_modules/wrangler/config-schema.json',
  name: site.worker,
  main: '../worker/src/index.ts',
  compatibility_date: '2026-12-10',
  // Phones installed from the workers.dev address stay there and keep updating (decision 0123), so it is off only
  // after --old-address off found no browser on it for the site's quiet days (decision 0500)
  workers_dev: workersDev,
  assets: { directory: '../build/worker-assets', binding: 'ASSETS', run_worker_first: true },
  ...(routes ? { routes } : {}),
  d1_databases: [
    {
      binding: 'DB',
      database_name: site.database,
      database_id: deployment.d1Id,
      migrations_dir: '../worker/migrations'
    }
  ],
  r2_buckets: [{ binding: 'OBJECTS', bucket_name: site.bucket }],
  vars: {
    OTP_DELIVERY: delivery,
    SENDER_EMAIL: sender,
    OWNER_EMAIL: owner,
    ...(turnstileSiteKey ? { TURNSTILE_SITE_KEY: turnstileSiteKey } : {}),
    ...(googleClientId ? { GOOGLE_CLIENT_ID: googleClientId } : {}),
    VAPID_PUBLIC_KEY: deployment.vapidPublicKey,
    ...domainVars,
    ...(oldAddress ? { OLD_ADDRESS } : {})
  },
  // Study reminders that are due go out every 10 minutes (decision 0024).
  triggers: { crons: [REMINDER_CRON, '* * * * *'] },
  // In-memory limits per network, in front of the limits kept in D1 (decision 0014); each site counts its own
  ratelimits: [
    { name: 'AUTH_LIMITER', namespace_id: site.limiters.auth, simple: { limit: 20, period: 60 } },
    { name: 'REQUEST_LIMITER', namespace_id: site.limiters.requests, simple: { limit: 600, period: 60 } }
  ],
  observability: { enabled: true, head_sampling_rate: 0.1 }
};
wranglerConfig.vars.MAIL_SLOTS = site.name === 'staging' ? 1 : 7;
wranglerConfig.cache = { enabled: true };
bindLearnerStore(wranglerConfig);
bindAdminAnalytics(wranglerConfig, site);
writeFileSync(config, JSON.stringify(wranglerConfig, null, 2));

wrangler(['d1', 'migrations', 'apply', 'DB', '--remote', '--config', config]);

// The Resend key, never written to disk by setup. A Worker that exists gets it before the deploy that turns email on, so
// no code request meets email delivery without its key; a new Worker gets it once the deploy has made it.
const putResendKey = () => {
  wrangler(['secret', 'put', 'RESEND_API_KEY', '--config', config], { input: resend });
  deployment.resend = true;
};
if (resend && !firstSetup) putResendKey();

// Build and deploy so the Worker exists before secrets are attached. The version carries the commit, as a release's
// does, so a Worker set up from another commit than the other site's shows in `wrangler deployments list`.
execFileSync('npm', ['run', 'build'], { cwd: ROOT, stdio: 'inherit' });
const commit = checkoutCommit(ROOT);
const deployOut = wrangler([
  'deploy',
  '--config',
  config,
  '--tag',
  commit.slice(0, 12),
  '--message',
  `setup:cloudflare${commit.endsWith('+changes') ? ' with uncommitted changes' : ''}`
]);
console.log(deployOut);
const url = domain
  ? `https://${domain}`
  : (/https:\/\/[a-z0-9.-]+\.workers\.dev/.exec(deployOut)?.[0] ?? deployment.url);
if (!url) throw new Error('Could not read the workers.dev URL from the deploy output.');
// A new address can take minutes to answer (DNS, certificate). Nothing is published or saved until it does; the
// workers.dev address is untouched meanwhile, and running the same command again picks up where this stopped.
if (domain && url !== deployment.url) await waitUntilDomainAnswers(url, { log: console.log });
deployment.url = url;
// The record follows the configuration just deployed, so the next deploy keeps it. The address itself follows within
// a minute or two; a return counts as proven only once Fluent answers there again.
if (oldAddressChoice) {
  if (oldAddressOff) deployment.oldAddressOff = oldAddressOff;
  else delete deployment.oldAddressOff;
  writeFileSync(deploymentFile, JSON.stringify(deployment, null, 2));
  await waitUntilOldAddressIs(oldAddress.old, oldAddressChoice, { log: console.log });
  if (!oldAddressOff) {
    deployment.oldAddressBackOn = today;
    writeFileSync(deploymentFile, JSON.stringify(deployment, null, 2));
  }
  console.log(`${oldAddress.old} is ${oldAddressChoice} (decision 0500).`);
}

const tokenFile = site.tokenFile(ROOT);
if (!deployment.secretsSet) {
  const secrets = {
    OTP_PEPPER: randomBytes(32).toString('hex'),
    SESSION_PEPPER: randomBytes(32).toString('hex'),
    PUBLISH_TOKEN: randomBytes(32).toString('hex')
  };
  wrangler(['secret', 'bulk', '--config', config], { input: JSON.stringify(secrets) });
  writeFileSync(tokenFile, secrets.PUBLISH_TOKEN, { mode: 0o600 });
  deployment.secretsSet = true;
}

if (vapid) wrangler(['secret', 'put', 'VAPID_PRIVATE_KEY', '--config', config], { input: vapid.privateKey });
if (resend && firstSetup) putResendKey();

// Ko-fi webhook verification token (Ko-fi › More › API › Webhooks › Advanced). Never written to disk.
if (values['kofi-token']) {
  wrangler(['secret', 'put', 'KOFI_VERIFICATION_TOKEN', '--config', config], { input: values['kofi-token'].trim() });
  deployment.kofi = true;
}

// Turnstile secret key for the human check. Never written to disk.
if (values['turnstile-secret']) {
  wrangler(['secret', 'put', 'TURNSTILE_SECRET_KEY', '--config', config], { input: values['turnstile-secret'].trim() });
  deployment.turnstile = true;
}

// Google OAuth client secret for Sign in with Google (decision 0022). Never written to disk.
if (google.secret) {
  wrangler(['secret', 'put', 'GOOGLE_CLIENT_SECRET', '--config', config], { input: google.secret });
  deployment.google = true;
}

const d1 = (sql) => d1Rows({ ROOT, config }, sql);
/** Adds an account as People › Invite does, unless the address already has one */
const invite = (email, role) => {
  const now = Date.now();
  d1(
    `INSERT INTO users (id, email, role, status, created_at, updated_at) SELECT lower(hex(randomblob(16))), '${email}', '${role}', 'invited', ${now}, ${now} WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = '${email}')`
  );
};

if (values.owner || (site.name === 'staging' && deployment.owner)) {
  const email = (values.owner ?? deployment.owner).trim().toLowerCase().replace(/'/g, '');
  invite(email, 'admin');
  deployment.owner = email;
}

// Staging's outside check signs in as an invited test learner. Its sign-ups stay as the migration opens them, like
// production's (decision 0077).
if (site.checkAccount) invite(site.checkAccount, 'learner');

deployment.domain = domain;
deployment.otpDelivery = delivery;
deployment.sender = sender;
deployment.turnstileSiteKey = turnstileSiteKey;
deployment.googleClientId = googleClientId;
writeFileSync(deploymentFile, JSON.stringify(deployment, null, 2));
const siteFlag = site.name === 'staging' ? ['--staging'] : [];
const note = firstSetup ? 'Initial release' : `Setup on ${commit.slice(0, 7)}`;
// Production takes the release staging passed with, byte for byte (decision 0081); a site's first release, and
// staging's, are built here.
if (pass)
  await copyRelease({
    from: sitePublisher(ROOT, siteOf({ staging: true })),
    to: sitePublisher(ROOT, site),
    clips: releaseClips(ROOT),
    expect: pass.manifestKey,
    note
  });
else await publishBuild(ROOT, sitePublisher(ROOT, site), note);
// The same outside check a deploy runs (decision 0063); on staging it does not record a pass, a deploy does.
execFileSync('node', ['tools/release/check-site.mjs', ...siteFlag], { cwd: ROOT, stdio: 'inherit' });
console.log(
  `\nFluent ${site.name} is live at ${url}\nAdmin: ${url}/admin\nSign-in codes: ${delivery === 'email' ? `emailed through Resend from Fluent <${sender}>` : 'shown to administrators in /admin (no email domain yet)'}`
);

// Publish to production on GitHub deploys with a copy of these files: give it the new ones (decision 0081)
await shareSiteFiles(ROOT);

// What the other site still needs, so the two stay alike (decision 0077)
const gaps = parityGaps(ROOT);
if (gaps.length) console.log(`\nStaging differs from production; set up the other site the same way:\n${listed(gaps)}`);
