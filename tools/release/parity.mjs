#!/usr/bin/env node
/**
 * Staging is as close to production as it can be (decision 0077), so a release that passes there behaves the same
 * for learners. The two sites may differ only in what two copies must keep apart: the names and ids of the Worker,
 * database, bucket and limiter counters, the address and whether its old one is still on (decision 0500), the keys
 * each site makes for itself, each site's own red button for sign-ups and break glass, and staging's token for
 * Publish to production (decision 0081). Compared:
 *
 *   1. the Wrangler configuration each site deploys with (settings, bindings, variables, cron, limits); a deploy
 *      replaces anything changed by hand in the Cloudflare dashboard, so this is what runs after it;
 *   2. the names of the secrets each Worker holds (never their values);
 *   3. the admin's switches both sites share (SHARED_SWITCHES in app_settings).
 *
 * `deploy` runs it first. A staging deploy stops while staging lacks something production has; any other
 * difference (a setting tried on staging first) only warns there. A production deploy stops at any difference.
 *
 *   npm run check:parity        lists every difference, and exits 1 when there is one
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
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
  /^vars\.VAPID_PUBLIC_KEY$/,
  // The address each site is known by (decision 0123)
  /^vars\.PUBLIC_ORIGIN$/,
  // Each site's old workers.dev address goes off on its own day, staging first (decision 0500)
  /^workers_dev$/,
  /^vars\.OLD_ADDRESS$/
];

/**
 * One difference between the sites. `stagingLacks` marks what production has and staging does not: staging then
 * tests less than learners get, so even a staging deploy stops. Anything else (a value tried on staging first, a
 * secret only staging has) stops only production.
 * @typedef {{ text: string, stagingLacks: boolean }} Gap
 */

/** A value as it reads in a difference, with email addresses shortened (the owner's is a variable) */
const show = (value) => value.replace(/([\w.%+-])[\w.%+-]*@/g, '$1…@');

/** Every value in a configuration by its dotted path: vars.OTP_DELIVERY, triggers.crons.0, ... */
function leaves(value, path = '', out = new Map()) {
  if (value !== null && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) leaves(item, path ? `${path}.${key}` : key, out);
    if (!Object.keys(value).length && path) out.set(path, JSON.stringify(value));
  } else if (path) out.set(path, JSON.stringify(value));
  return out;
}

/** @returns {Gap[]} how staging's Wrangler configuration differs from production's, beyond each site's own names */
export function configGaps(production, staging) {
  const [ours, theirs] = [leaves(production), leaves(staging)];
  const gaps = [];
  for (const path of [...new Set([...ours.keys(), ...theirs.keys()])].sort()) {
    if (path === '$schema') continue;
    const [a, b] = [ours.get(path), theirs.get(path)];
    if (path === 'vars.MAIL_SLOTS') {
      if (a !== '7' || b !== '1')
        gaps.push({ text: 'Share eight mail permits between sites', stagingLacks: b !== '1' || a !== undefined });
      continue;
    }
    if (path === 'vars.ADMIN_DATASET' || /^analytics_engine_datasets\.\d+\.dataset$/.test(path)) {
      if (a === '"fluent_admin"' && b === '"fluent_staging_admin"') continue;
      if (a !== undefined && b !== undefined) {
        gaps.push({ text: `${path}: use a separate Admin dataset per site`, stagingLacks: true });
        continue;
      }
    }
    if (a === undefined)
      gaps.push({ text: `${path}: staging has ${show(b)}, production has nothing`, stagingLacks: false });
    else if (b === undefined)
      gaps.push({ text: `${path}: production has ${show(a)}, staging has nothing`, stagingLacks: true });
    else if (a !== b && !OWN_VALUES.some((own) => own.test(path)))
      gaps.push({ text: `${path}: production has ${show(a)}, staging has ${show(b)}`, stagingLacks: false });
  }
  return gaps;
}

/**
 * Secrets only staging holds, by design: the GitHub token its admin starts Publish to production with (decision
 * 0081). Production's admin has no such button, so production must not hold them.
 */
export const STAGING_ONLY_SECRETS = ['GITHUB_PROMOTE_TOKEN'];

/** @returns {Gap[]} secrets one Worker holds and the other does not, by name */
export function secretGaps(production, staging) {
  const own = (name) => STAGING_ONLY_SECRETS.includes(name);
  return [
    ...production
      .filter((name) => own(name))
      .map((name) => ({ text: `secret ${name}: only staging may hold it`, stagingLacks: false })),
    ...production
      .filter((name) => !own(name) && !staging.includes(name))
      .map((name) => ({ text: `secret ${name}: only production has it`, stagingLacks: true })),
    ...staging
      .filter((name) => !own(name) && !production.includes(name))
      .map((name) => ({ text: `secret ${name}: only staging has it`, stagingLacks: false }))
  ].sort((a, b) => a.text.localeCompare(b.text));
}

/**
 * The admin's switches (app_settings keys). Both sites must share the first list. Each site keeps its own red button
 * for sign-ups (`signUp`: both are open, and either may pause in a hurry without blocking a deploy), its
 * own break-glass window (`adminCodesUntil`) and its own switch for fault details on phones (`diagnostics`, decision
 * 0116, for the same reason as sign-ups). A new key goes in one of the two lists; a test fails until it does.
 */
export const SHARED_SWITCHES = ['signUpDailyCap', 'invitationRules'];
export const OWN_SWITCHES = [
  'adminCodesUntil',
  'diagnostics',
  'signUp',
  'highLoad',
  'signUpPace',
  'alertDevices',
  'alertState',
  'alertSamples',
  // The last day a browser used the site's old workers.dev address (decision 0500)
  'oldAddressLastUse'
];

/** @returns {Gap[]} how the switches both sites share differ, set in each site's /admin */
export function settingGaps(production, staging) {
  const value = (rows, key) => rows.find((row) => row.key === key)?.value;
  const gaps = [];
  for (const key of SHARED_SWITCHES) {
    const [a, b] = [value(production, key), value(staging, key)];
    if (a === b) continue;
    gaps.push({
      text: `setting ${key}: production has ${a ?? 'nothing'}, staging has ${b ?? 'nothing'} (set it in /admin)`,
      stagingLacks: b === undefined
    });
  }
  return gaps;
}

/** @returns {Gap[]} every difference between the two sites, read through Wrangler from this computer */
export function parityGaps(root) {
  const sites = [siteOf({}), siteOf({ staging: true })];
  const missing = sites.filter((site) => !existsSync(site.config(root)));
  if (missing.length)
    return missing.map((site) => ({ text: `${site.name} is not set up on this computer`, stagingLacks: true }));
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
      settings: d1Rows(
        { root, config },
        `SELECT key, value FROM app_settings WHERE key IN (${SHARED_SWITCHES.map((key) => `'${key}'`).join(', ')})`
      )
    };
  });
  return [
    ...configGaps(production.config, staging.config),
    ...secretGaps(production.secrets, staging.secrets),
    ...settingGaps(production.settings, staging.settings)
  ];
}

/** The differences as a list to print */
/** What a comparison that found no difference prints */
export const MATCHES = 'Staging matches production in every setting, secret and switch it can.';

export const listed = (gaps) => gaps.map((gap) => `  - ${gap.text}`).join('\n');

const self = fileURLToPath(import.meta.url);
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(self)) {
  const gaps = parityGaps(resolve(dirname(self), '../..'));
  if (gaps.length) {
    console.error(`Staging differs from production:\n${listed(gaps)}`);
    process.exit(1);
  }
  console.log(MATCHES);
}
