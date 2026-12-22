#!/usr/bin/env node
/**
 * Local development: one command for a working Fluent on http://127.0.0.1:8787
 *   npm run dev -- --owner you@example.com
 * Builds everything, creates local secrets, applies D1 migrations to the local database, allowlists the
 * owner as administrator, starts the Worker with local D1 and R2, and publishes the release to it.
 * Sign-in codes are printed in this terminal (OTP_DELIVERY=dev-log).
 *
 * --audio-fixtures publishes the short test recordings in tests/fixtures/audio instead of content/audio (the browser
 * tests use them). Without it, clips this computer does not have are left out, and phones read those cards with the
 * device voice. --catalog-fixture builds from the fixed catalog of the browser tests (0512).
 */
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { optionalText, ROOT } from '../local-files.mjs';
import { appendFileSync, constants, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { fixtureEnv } from '../audio/audio-folders.mjs';
import { fixtureCatalogEnv } from '../catalog/catalog-file.mjs';
import { newVapidKeys } from './vapid.mjs';

const { values } = parseArgs({
  options: {
    owner: { type: 'string', default: 'owner@example.com' },
    port: { type: 'string', default: '8787' },
    'audio-fixtures': { type: 'boolean' },
    'catalog-fixture': { type: 'boolean' }
  }
});
const env = {
  ...process.env,
  WRANGLER_SEND_METRICS: 'false',
  ...(values['audio-fixtures'] ? fixtureEnv(ROOT) : {}),
  ...(values['catalog-fixture'] ? fixtureCatalogEnv(ROOT) : {})
};
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { cwd: ROOT, stdio: 'inherit', env, ...opts });

// The rehearsal links Wrangler to the base checkout. Open the original key file directly (0252).
const vars = join(env.REHEARSAL_BASE || ROOT, 'worker/.dev.vars');
const previous = optionalText(vars);
const secret = () => randomBytes(32).toString('hex');
const initial = previous ?? `OTP_PEPPER=${secret()}\nSESSION_PEPPER=${secret()}\nPUBLISH_TOKEN=${secret()}\n`;
let extra = '';
// Local Ko-fi and Turnstile test keys. Preserve every existing secret.
if (!initial.includes('KOFI_VERIFICATION_TOKEN='))
  extra += 'KOFI_VERIFICATION_TOKEN=' + randomBytes(16).toString('hex') + '\n';
if (!initial.includes('TURNSTILE_SECRET_KEY=')) extra += 'TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA\n';
if (!initial.includes('VAPID_PRIVATE_KEY=')) {
  const keys = newVapidKeys();
  extra += `VAPID_PUBLIC_KEY=${keys.publicKey}\nVAPID_PRIVATE_KEY=${keys.privateKey}\nVAPID_SUBJECT=mailto:owner@example.com\n`;
}
if (previous === undefined) writeFileSync(vars, initial + extra, { flag: 'wx', mode: 0o600 });
else if (extra)
  appendFileSync(vars, (initial.endsWith('\n') ? '' : '\n') + extra, {
    flag: constants.O_WRONLY | constants.O_APPEND | constants.O_NOFOLLOW
  });
const token = /PUBLISH_TOKEN=(\S+)/.exec(initial)[1];

run('npm', ['run', 'build']);
run('npx', ['wrangler', 'd1', 'migrations', 'apply', 'DB', '--local', '--config', 'worker/wrangler.jsonc']);
const email = values.owner.toLowerCase().replace(/'/g, '');
run('npx', [
  'wrangler',
  'd1',
  'execute',
  'DB',
  '--local',
  '--config',
  'worker/wrangler.jsonc',
  '--command',
  `INSERT INTO users (id, email, role, status, created_at, updated_at) SELECT lower(hex(randomblob(16))), '${email}', 'admin', 'invited', 0, 0 WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = '${email}')`
]);

// Local work and the browser tests create many accounts a day; production keeps the migration's default of 200.
run('npx', [
  'wrangler',
  'd1',
  'execute',
  'DB',
  '--local',
  '--config',
  'worker/wrangler.jsonc',
  '--command',
  `UPDATE app_settings SET value = '100000' WHERE key = 'signUpDailyCap'`
]);

const worker = spawn(
  'npx',
  [
    'wrangler',
    'dev',
    '--local',
    '--ip',
    '127.0.0.1',
    '--port',
    values.port,
    '--var',
    `OWNER_EMAIL:${email}`,
    '--config',
    'worker/wrangler.jsonc'
  ],
  { cwd: ROOT, env, stdio: ['inherit', 'pipe', 'inherit'] }
);
let published = false;
worker.stdout.on('data', (chunk) => {
  process.stdout.write(chunk);
  if (!published && String(chunk).includes('Ready on')) {
    published = true;
    const url = `http://127.0.0.1:${values.port}`;
    run('node', ['tools/release/publish.mjs', '--url', url, '--note', 'local', '--allow-missing-clips'], {
      env: { ...env, FLUENT_PUBLISH_TOKEN: token }
    });
    console.log(
      `\nFluent: http://127.0.0.1:${values.port}/   Admin: http://127.0.0.1:${values.port}/admin/   Owner: ${email}`
    );
  }
});
process.on('SIGINT', () => worker.kill('SIGINT'));
