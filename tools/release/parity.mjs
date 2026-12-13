#!/usr/bin/env node
/**
 * Staging is as close to production as it can be (decision 0077), so a release that passes there behaves the same
 * for learners. A deploy to either site stops while staging differs from production in anything but what two
 * copies must keep apart: the names and ids of the Worker, database, bucket and limiter counters, the address, the
 * keys each site makes for itself, and the paused sign-ups that keep strangers out of staging. Compared:
 *
 *   1. the Wrangler configuration each site deploys with (settings, bindings, variables, cron, limits);
 *   2. the names of the secrets each Worker holds (never their values);
 *   3. the admin's switches in app_settings.
 *
 *   npm run check:parity        lists every difference, and exits 1 when there is one
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { d1Rows } from './d1.mjs';
import { siteOf } from './sites.mjs';

/** Configuration entries that name a site's own resources or keys: they must exist on both, with their own values */
const OWN_VALUES = [
  /^name$/,
  /^routes\.\d+\.pattern$/,
  /^d1_databases\.\d+\.(database_name|database_id)$/,
  /^r2_buckets\.\d+\.bucket_name$/,
  /^ratelimits\.\d+\.namespace_id$/,
  /^vars\.VAPID_PUBLIC_KEY$/
];

/** Every value in a configuration by its dotted path: vars.OTP_DELIVERY, triggers.crons.0, ... */
function leaves(value, path = '', out = new Map()) {
  if (value !== null && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) leaves(item, path ? `${path}.${key}` : key, out);
    if (!Object.keys(value).length && path) out.set(path, JSON.stringify(value));
  } else if (path) out.set(path, JSON.stringify(value));
  return out;
}

/** How staging's Wrangler configuration differs from production's, beyond each site's own names and keys */
export function configGaps(production, staging) {
  const [ours, theirs] = [leaves(production), leaves(staging)];
  const gaps = [];
  for (const path of [...new Set([...ours.keys(), ...theirs.keys()])].sort()) {
    if (path === '$schema') continue;
    const [a, b] = [ours.get(path), theirs.get(path)];
    if (a === undefined) gaps.push(`${path}: staging has ${b}, production has nothing`);
    else if (b === undefined) gaps.push(`${path}: production has ${a}, staging has nothing`);
    else if (a !== b && !OWN_VALUES.some((own) => own.test(path)))
      gaps.push(`${path}: production has ${a}, staging has ${b}`);
  }
  return gaps;
}

/** Secrets one Worker holds and the other does not, by name */
export function secretGaps(production, staging) {
  return [
    ...production.filter((name) => !staging.includes(name)).map((name) => `secret ${name}: only production has it`),
    ...staging.filter((name) => !production.includes(name)).map((name) => `secret ${name}: only staging has it`)
  ].sort();
}

/**
 * How the admin's switches differ. Sign-ups are the one switch kept apart, and only one way: staging takes no
 * sign-ups from strangers, so a release is never tested by someone who wandered in.
 */
export function settingGaps(production, staging) {
  const byKey = (rows) => new Map(rows.map((row) => [String(row.key), String(row.value)]));
  const [ours, theirs] = [byKey(production), byKey(staging)];
  const gaps = [];
  for (const key of [...new Set([...ours.keys(), ...theirs.keys()])].sort()) {
    if (key === 'signUp') {
      if (theirs.get(key) !== 'paused') gaps.push(`setting signUp: staging must stay paused, it is ${theirs.get(key)}`);
    } else if (ours.get(key) !== theirs.get(key))
      gaps.push(
        `setting ${key}: production has ${ours.get(key) ?? 'nothing'}, staging has ${theirs.get(key) ?? 'nothing'}`
      );
  }
  return gaps;
}

/** Every difference between the two sites as they stand on Cloudflare, read through Wrangler from this computer */
export function parityGaps(root) {
  const sites = [siteOf({}), siteOf({ staging: true })];
  const missing = sites.filter((site) => !existsSync(site.config(root)));
  if (missing.length) return missing.map((site) => `${site.name} is not set up on this computer`);
  const [production, staging] = sites.map((site) => {
    const config = site.config(root);
    const wrangler = (...args) =>
      execFileSync('npx', ['wrangler', ...args, '--config', config], {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'inherit'],
        env: { ...process.env, WRANGLER_SEND_METRICS: 'false' }
      });
    return {
      config: JSON.parse(readFileSync(config, 'utf8')),
      secrets: JSON.parse(wrangler('secret', 'list', '--format', 'json')).map((secret) => secret.name),
      settings: d1Rows({ root, config }, 'SELECT key, value FROM app_settings')
    };
  });
  return [
    ...configGaps(production.config, staging.config),
    ...secretGaps(production.secrets, staging.secrets),
    ...settingGaps(production.settings, staging.settings)
  ];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const gaps = parityGaps(resolve(dirname(fileURLToPath(import.meta.url)), '../..'));
  if (gaps.length) {
    console.error(`Staging differs from production:\n${gaps.map((gap) => `  - ${gap}`).join('\n')}`);
    process.exit(1);
  }
  console.log('Staging matches production in every setting, secret and switch it can.');
}
