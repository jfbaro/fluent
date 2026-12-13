#!/usr/bin/env node
/**
 * Break glass: lets the admin take an email code for the next hour, for when Sign in with Google fails
 * (decision 0022). Run on the Mac, in the Fluent folder, after `npx wrangler login`:
 *
 *   npm run admin:break-glass
 *
 * Then open /admin, use "Break-glass sign-in" with the owner's address, and type the code this script prints
 * (in admin-relay mode it reads the relayed code from D1; with email delivery the code arrives by email).
 * Close the window early with `npm run admin:break-glass -- --close`.
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const config = join(root, '.fluent/wrangler.production.jsonc');
if (!existsSync(config))
  throw new Error('No .fluent/wrangler.production.jsonc: run this in the folder you deploy from.');
const { values } = parseArgs({ options: { close: { type: 'boolean' }, minutes: { type: 'string', default: '60' } } });

const d1 = (sql) =>
  JSON.parse(
    execFileSync(
      'npx',
      ['wrangler', 'd1', 'execute', 'DB', '--remote', '--json', '--config', config, '--command', sql],
      {
        cwd: root,
        encoding: 'utf8',
        stdio: ['inherit', 'pipe', 'inherit']
      }
    )
  )[0]?.results ?? [];

const now = Date.now();
const until = values.close ? 0 : now + Math.min(Math.max(Number(values.minutes) || 60, 1), 240) * 60_000;
d1(
  `INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES ('adminCodesUntil', '${until}', ${now}, 'break-glass')
   ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`
);
if (values.close) {
  console.log('Break-glass window closed. The admin takes Google sign-in only.');
  process.exit(0);
}
console.log(`The admin takes email codes until ${new Date(until).toLocaleTimeString()}.`);
console.log('Open /admin, use "Break-glass sign-in" with your address, and send the code. Waiting for it here…');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 60; i++) {
  await sleep(5000);
  const [row] = d1(
    `SELECT relay_code FROM otp_challenges WHERE relay_code IS NOT NULL AND consumed_at IS NULL AND expires_at > ${Date.now()}
       AND user_id IN (SELECT id FROM users WHERE role = 'admin') ORDER BY created_at DESC LIMIT 1`
  );
  if (row?.relay_code) {
    console.log(`Your code: ${row.relay_code}`);
    process.exit(0);
  }
}
console.log('No relayed code yet. With email delivery the code arrives by email; otherwise run this again.');
