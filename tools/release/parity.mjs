#!/usr/bin/env node
/**
 * Staging is as close to production as it can be (decision 0077), so a release that passes there behaves the same
 * for learners. The two sites may differ only in what two copies must keep apart: the names and ids of the Worker,
 * database, bucket and limiter counters, the address, the keys each site makes for itself, each site's own red button
 * for sign-ups and break glass, and staging's token for Publish to production (decision 0081). Compared:
 *
 *   1. the Wrangler configuration each site deploys with (settings, bindings, variables, cron, limits); a deploy
 *      replaces anything changed by hand in the Cloudflare dashboard, so this is what runs after it;
 *   2. the names of the secrets each Worker holds (never their values);
 *   3. the admin's switches both sites share (SHARED_SWITCHES in app_settings).
 *
 * `deploy` runs it first. A staging deploy stops while staging lacks something production has; any other
 * difference (a setting tried on staging first) only warns there. A production deploy stops at any difference. A
 * shared switch the deploying site lacks only because one of its own migrations, not applied yet, adds it waits for
 * that migration: the deploy compares again after its migrations, before the new Worker, and stops there (R601).
 *
 *   npm run check:parity        lists every difference, and exits 1 when there is one
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { d1Rows } from './d1.mjs';
import { shareWorkerSettings, siteOf } from './sites.mjs';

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
  // Off once the site's own domain has answered; each site's next deploy writes it (decision 0500)
  /^workers_dev$/
];

/**
 * One difference between the sites. `stagingLacks` marks what production has and staging does not: staging then
 * tests less than learners get, so even a staging deploy stops. Anything else (a value tried on staging first, a
 * secret only staging has) stops only production. `waitsFor` names a migration the site has not applied yet that adds
 * the missing row (R601).
 * @typedef {{ text: string, stagingLacks: boolean, waitsFor?: { site: 'production' | 'staging', migration: string } }} Gap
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
  'alertSamples'
];

/**
 * @param {{ key: string, value: string }[]} production
 * @param {{ key: string, value: string }[]} staging
 * @param {{ production: Map<string, Seed>, staging: Map<string, Seed> }} pending the shared switches each site's
 *   migrations not applied yet add, with the migration and the value (`pendingSwitches`)
 * @returns {Gap[]} how the switches both sites share differ, set in each site's /admin. A row a site lacks waits for
 *   its migration only when that migration adds the other site's value: any other would stop the deploy after
 *   migrations no older Worker can take back, so it stops before them (R601).
 */
export function settingGaps(production, staging, pending = { production: new Map(), staging: new Map() }) {
  const value = (rows, key) => rows.find((row) => row.key === key)?.value;
  const gaps = [];
  for (const key of SHARED_SWITCHES) {
    const [a, b] = [value(production, key), value(staging, key)];
    if (a === b) continue;
    const site = a === undefined ? 'production' : b === undefined ? 'staging' : null;
    const seed = site ? pending[site].get(key) : undefined;
    const other = site === 'production' ? 'staging' : 'production';
    const waits = seed && seed.value === (site === 'production' ? b : a);
    const settles = !seed
      ? 'set it in /admin'
      : waits
        ? `migration ${seed.migration} adds it`
        : `migration ${seed.migration} adds ${seed.value}: give ${other} that value in /admin first`;
    gaps.push({
      text: `setting ${key}: production has ${a ?? 'nothing'}, staging has ${b ?? 'nothing'} (${settles})`,
      stagingLacks: b === undefined,
      ...(waits ? { waitsFor: { site, migration: seed.migration } } : {})
    });
  }
  return gaps;
}

/** A shared switch a migration adds: the migration's name and the value it writes */
/** @typedef {{ migration: string, value: string }} Seed */

/**
 * The shared switches that the migrations a site has not applied add to app_settings, each with the first migration
 * that adds it and the value it writes. A site set up before a switch existed gets its row from that migration, which
 * its next deploy applies.
 * @param {string[]} applied the names of the migrations the site has applied
 * @param {[string, string][]} migrations every migration, name and SQL, in the order they apply
 * @returns {Map<string, Seed>}
 */
export function pendingSwitches(applied, migrations) {
  const adds = new Map();
  for (const [name, sql] of migrations) {
    if (applied.includes(name)) continue;
    for (const [insert] of sql.matchAll(/INSERT\s+(?:OR\s+\w+\s+)?INTO\s+app_settings\b[^;]*/gi))
      for (const [, key, value] of insert.matchAll(/(?:VALUES|\),)\s*\(\s*'(\w+)'\s*,\s*'((?:[^']|'')*)'/gi))
        if (SHARED_SWITCHES.includes(key) && !adds.has(key))
          adds.set(key, { migration: name, value: value.replaceAll("''", "'") });
  }
  return adds;
}

/**
 * A site's Wrangler configuration as its next deploy writes it: every deploy gives both sites the settings they always
 * share (`shareWorkerSettings`) before it compares them, so an older site file is not a difference (R601).
 */
export function deployedConfig(config, site) {
  const deployed = structuredClone(config);
  shareWorkerSettings(deployed, site);
  return deployed;
}

/**
 * The gaps that stop a deploy of `site` (0077): staging's while staging lacks something, production's at any. Before
 * the site's migrations, a switch one of them adds waits for it; after them, it stops like any other gap (R601).
 * @param {'production' | 'staging'} site
 * @param {Gap[]} gaps
 * @param {boolean} afterMigrations
 */
export function deployStops(site, gaps, afterMigrations) {
  return gaps.filter(
    (gap) => (site === 'production' || gap.stagingLacks) && (afterMigrations || gap.waitsFor?.site !== site)
  );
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
      config: deployedConfig(JSON.parse(readFileSync(config, 'utf8')), site),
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
    ...settingGaps(production.settings, staging.settings, {
      production: missingSwitchesComing(root, sites[0], production),
      staging: missingSwitchesComing(root, sites[1], staging)
    })
  ];
}

/** The shared switches a site lacks that its migrations not applied yet add; asks D1 only when one is missing */
function missingSwitchesComing(root, site, { config, settings }) {
  if (SHARED_SWITCHES.every((key) => settings.some((row) => row.key === key))) return new Map();
  const table = config.d1_databases?.[0]?.migrations_table ?? 'd1_migrations';
  const applied = d1Rows({ root, config: site.config(root) }, `SELECT name FROM ${table}`).map((row) => row.name);
  const folder = join(root, 'worker/migrations');
  const migrations = readdirSync(folder)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .map((name) => [name, readFileSync(join(folder, name), 'utf8')]);
  return pendingSwitches(applied, migrations);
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
