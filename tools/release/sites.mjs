/**
 * The two copies of Fluent on Cloudflare (decision 0063): production, which learners use, and staging, where every
 * release is deployed and checked first. Each has its own Worker, D1 database, R2 bucket, secrets and rate limiter
 * counters, so nothing done on staging reaches a learner. Production keeps the names its resources were created
 * with. What a site keeps on this computer (its Wrangler configuration, deployment record and publish token) lives
 * in .fluent/, which never leaves the Mac. Staging also has an invited test learner, so its check after a deploy can
 * sign in and study (tools/release/check-site.mjs); production has none, so nothing tests there as a learner.
 */
import { join } from 'node:path';
import { bindDurableObjects } from './durable-objects.mjs';

export const SITES = {
  production: {
    worker: 'fluent',
    database: 'fluent-core',
    bucket: 'fluent-objects',
    limiters: { auth: '1401', requests: '1402' },
    prefix: '',
    checkAccount: null
  },
  staging: {
    worker: 'fluent-staging',
    database: 'fluent-staging-core',
    bucket: 'fluent-staging-objects',
    limiters: { auth: '2401', requests: '2402' },
    prefix: 'staging-',
    checkAccount: 'site-check@example.com'
  }
};

/** The site a command works on: staging with --staging, production otherwise */
export function siteOf(values) {
  const name = values.staging ? 'staging' : 'production';
  const site = SITES[name];
  const dir = (root) => join(root, '.fluent');
  return {
    name,
    ...site,
    config: (root) => join(dir(root), `wrangler.${name}.jsonc`),
    deploymentFile: (root) => join(dir(root), `${site.prefix}deployment.json`),
    tokenFile: (root) => join(dir(root), `${site.prefix}publish-token`)
  };
}

/** The SQL reader and writer must always select the same site's dataset. */
export function bindAdminAnalytics(config, site) {
  const dataset = site.name === 'staging' ? 'fluent_staging_admin' : 'fluent_admin';
  const binding = 'ADMIN_ANALYTICS';
  config.analytics_engine_datasets ??= [];
  const existing = config.analytics_engine_datasets.find((b) => b.binding === binding);
  if (existing && existing.dataset !== dataset) throw Error('Unexpected Admin dataset');
  if (!existing) config.analytics_engine_datasets.push({ binding, dataset });
  config.vars.ADMIN_DATASET = dataset;
}

/**
 * The packages SimpleWebAuthn reads certificates with, each replaced by one small file of ours in every bundle of the
 * Worker and in every test (decision 0536). `worker/wrangler.jsonc` holds the same list, and a test compares them.
 */
export const CERTIFICATES_LEFT_OUT = Object.fromEntries(
  [
    '@peculiar/asn1-android',
    '@peculiar/asn1-rsa',
    '@peculiar/asn1-x509',
    '@peculiar/asn1-x509-post-quantum',
    '@peculiar/x509',
    'reflect-metadata'
  ].map((name) => [name, '@fluent/worker/src/sign-in/no-certificates.ts'])
);

/**
 * What both Workers always have, however their site was set up: the cache the learner page and immutable files are
 * kept in (decisions 0238 and 0306), a minified bundle (decision 0531), no certificate code (decision 0536), the two
 * scheduled runs, the Durable Objects and Admin's dataset. Setup and every deploy write it, so an older site file gets
 * it too.
 */
export function shareWorkerSettings(config, site) {
  config.cache = { enabled: true };
  config.minify = true;
  config.alias = CERTIFICATES_LEFT_OUT;
  // Mail and reminders every minute, upkeep every ten (worker/src/operations/maintenance.ts)
  config.triggers = { crons: ['*/10 * * * *', '* * * * *'] };
  // The two sites share eight sends at a time (decision 0240)
  config.vars = { ...config.vars, MAIL_SLOTS: site.name === 'staging' ? 1 : 7 };
  bindDurableObjects(config);
  bindAdminAnalytics(config, site);
}
