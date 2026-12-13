#!/usr/bin/env node
/** Routine release: build, deploy the Worker (stable /sw.js and /admin), then publish the learner release. */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { newVapidKeys, REMINDER_CRON } from './vapid.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const config = join(root, '.fluent/wrangler.production.jsonc');
const deploymentFile = join(root, '.fluent/deployment.json');
if (!existsSync(config)) throw new Error('Run npm run setup:cloudflare first.');
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { cwd: root, stdio: 'inherit', ...opts });

// Study reminders (decision 0024) on a deployment set up before they existed: create the Web Push keys once,
// and add the public key and the cron trigger to the production configuration.
const deployment = existsSync(deploymentFile) ? JSON.parse(readFileSync(deploymentFile, 'utf8')) : {};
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

run('npm', ['run', 'build']);
run('npx', ['wrangler', 'd1', 'migrations', 'apply', 'DB', '--remote', '--config', config]);
run('npx', ['wrangler', 'deploy', '--config', config]);
run('node', ['tools/release/publish.mjs', ...process.argv.slice(2)]);
