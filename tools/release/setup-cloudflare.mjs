#!/usr/bin/env node
/**
 * One-time provisioning in the owner's Cloudflare account (run on your Mac):
 *   npx wrangler login
 *   npm run setup:cloudflare -- --owner you@example.com
 *
 * Creates the D1 database and R2 bucket, writes .fluent/wrangler.production.jsonc, applies migrations,
 * deploys the Worker, stores generated secrets, and allowlists the owner as the first administrator.
 * Safe to re-run: existing resources and secrets are reused.
 *
 * Own domain (the domain must already be in this Cloudflare account, for example bought in Registrar):
 *   npm run setup:cloudflare -- --owner you@example.com --domain fluentenglish.app
 * Email codes (domain onboarded in Email Service; sending to any address needs Workers Paid):
 *   npm run setup:cloudflare -- --otp-delivery email --sender fluent@fluentenglish.app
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
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { googleClient } from './google-client.mjs';
import { newVapidKeys, REMINDER_CRON } from './vapid.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const { values } = parseArgs({
  options: {
    owner: { type: 'string' },
    domain: { type: 'string' },
    'otp-delivery': { type: 'string' },
    sender: { type: 'string' },
    'kofi-token': { type: 'string' },
    'turnstile-site-key': { type: 'string' },
    'turnstile-secret': { type: 'string' },
    'google-client-id': { type: 'string' },
    'google-secret': { type: 'string' },
    'google-json': { type: 'string' }
  }
});
const dir = join(root, '.fluent');
mkdirSync(dir, { recursive: true });
const config = join(dir, 'wrangler.production.jsonc');
const deploymentFile = join(dir, 'deployment.json');
const deployment = existsSync(deploymentFile) ? JSON.parse(readFileSync(deploymentFile, 'utf8')) : {};

const wrangler = (args, opts = {}) =>
  execFileSync('npx', ['wrangler', ...args], {
    cwd: root,
    encoding: 'utf8',
    stdio: opts.input ? ['pipe', 'pipe', 'inherit'] : ['inherit', 'pipe', 'inherit'],
    input: opts.input
  });

console.log(wrangler(['whoami']).trim());

// D1
if (!deployment.d1Id) {
  const list = JSON.parse(wrangler(['d1', 'list', '--json']));
  const existing = list.find((d) => d.name === 'fluent-core');
  if (existing) deployment.d1Id = existing.uuid;
  else {
    const out = wrangler(['d1', 'create', 'fluent-core']);
    deployment.d1Id = /"?database_id"?\s*[:=]\s*"([0-9a-f-]{36})"/.exec(out)?.[1];
  }
  if (!deployment.d1Id) throw new Error('Could not determine the D1 database id.');
}

// R2
try {
  wrangler(['r2', 'bucket', 'create', 'fluent-objects']);
} catch {
  console.log('R2 bucket fluent-objects already exists (or creation was refused; check the output above).');
}

const domain = (values.domain ?? deployment.domain ?? '').trim().toLowerCase() || null;
const delivery = values['otp-delivery'] ?? deployment.otpDelivery ?? (values.sender ? 'email' : 'admin-relay');
const sender = values.sender ?? deployment.sender ?? '';
const turnstileSiteKey = values['turnstile-site-key']?.trim() ?? deployment.turnstileSiteKey ?? '';
const google = googleClient(values);
const googleClientId = google.id || deployment.googleClientId || '';
const owner = values.owner?.trim().toLowerCase() ?? deployment.owner ?? '';
if (delivery === 'dev-log') throw new Error('dev-log prints codes and is for local development only.');
// Web Push keys for study reminders (decision 0024): the public key is a plain variable, the private key a secret.
const vapid = deployment.vapidPublicKey ? null : newVapidKeys();
if (vapid) deployment.vapidPublicKey = vapid.publicKey;
const wranglerConfig = {
  $schema: '../node_modules/wrangler/config-schema.json',
  name: 'fluent',
  main: '../worker/src/index.ts',
  compatibility_date: '2026-12-10',
  workers_dev: true,
  assets: { directory: '../build/worker-assets', binding: 'ASSETS', run_worker_first: true },
  ...(domain ? { routes: [{ pattern: domain, custom_domain: true }] } : {}),
  d1_databases: [
    {
      binding: 'DB',
      database_name: 'fluent-core',
      database_id: deployment.d1Id,
      migrations_dir: '../worker/migrations'
    }
  ],
  r2_buckets: [{ binding: 'OBJECTS', bucket_name: 'fluent-objects' }],
  vars: {
    OTP_DELIVERY: delivery,
    SENDER_EMAIL: sender,
    OWNER_EMAIL: owner,
    ...(turnstileSiteKey ? { TURNSTILE_SITE_KEY: turnstileSiteKey } : {}),
    ...(googleClientId ? { GOOGLE_CLIENT_ID: googleClientId } : {}),
    VAPID_PUBLIC_KEY: deployment.vapidPublicKey
  },
  // Study reminders that are due go out every 10 minutes (decision 0024).
  triggers: { crons: [REMINDER_CRON] },
  // In-memory limits per network, in front of the limits kept in D1 (decision 0014)
  ratelimits: [
    { name: 'AUTH_LIMITER', namespace_id: '1401', simple: { limit: 20, period: 60 } },
    { name: 'REQUEST_LIMITER', namespace_id: '1402', simple: { limit: 600, period: 60 } }
  ],
  ...(delivery === 'email' ? { send_email: [{ name: 'EMAIL' }] } : {}),
  observability: { enabled: true, head_sampling_rate: 0.1 }
};
writeFileSync(config, JSON.stringify(wranglerConfig, null, 2));

wrangler(['d1', 'migrations', 'apply', 'DB', '--remote', '--config', config]);

// Build and deploy so the Worker exists before secrets are attached.
execFileSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit' });
const deployOut = wrangler(['deploy', '--config', config]);
console.log(deployOut);
const url = domain
  ? `https://${domain}`
  : (/https:\/\/[a-z0-9.-]+\.workers\.dev/.exec(deployOut)?.[0] ?? deployment.url);
if (!url) throw new Error('Could not read the workers.dev URL from the deploy output.');
deployment.url = url;

const tokenFile = join(dir, 'publish-token');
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

if (values.owner) {
  const email = values.owner.trim().toLowerCase().replace(/'/g, '');
  const now = Date.now();
  wrangler([
    'd1',
    'execute',
    'DB',
    '--remote',
    '--config',
    config,
    '--command',
    `INSERT INTO users (id, email, role, status, created_at, updated_at) SELECT lower(hex(randomblob(16))), '${email}', 'admin', 'invited', ${now}, ${now} WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = '${email}')`
  ]);
  deployment.owner = email;
}

deployment.domain = domain;
deployment.otpDelivery = delivery;
deployment.sender = sender;
deployment.turnstileSiteKey = turnstileSiteKey;
deployment.googleClientId = googleClientId;
writeFileSync(deploymentFile, JSON.stringify(deployment, null, 2));
execFileSync('node', ['tools/release/publish.mjs', '--url', url, '--note', 'Initial release'], {
  cwd: root,
  stdio: 'inherit'
});
console.log(
  `\nFluent is live at ${url}\nAdmin: ${url}/admin\nSign-in codes: ${delivery === 'email' ? `emailed from ${sender}` : 'shown to administrators in /admin (no email domain yet)'}`
);
