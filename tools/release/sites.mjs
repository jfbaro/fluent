/**
 * The two copies of Fluent on Cloudflare (decision 0063): production, which learners use, and staging, where every
 * release is deployed and checked first. Each has its own Worker, D1 database, R2 bucket, secrets and rate limiter
 * counters, so nothing done on staging reaches a learner. Production keeps the names its resources were created
 * with. What a site keeps on this computer (its Wrangler configuration, deployment record and publish token) lives
 * in .fluent/, which never leaves the Mac. Staging also has an invited test learner, so its check after a deploy can
 * sign in and study (tools/release/check-site.mjs); production has none, so nothing tests there as a learner.
 */
import { join } from 'node:path';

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
 * What both Workers always have, however their site was set up: the cache the learner page and immutable files are
 * kept in (decisions 0238 and 0306) and a minified bundle (decision 0531). Setup and every deploy write it, so an older
 * site file gets it too.
 */
export function shareWorkerSettings(config) {
  config.cache = { enabled: true };
  config.minify = true;
}
