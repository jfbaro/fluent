import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { domainConfig } from './domain.mjs';
import {
  configGaps,
  deployedConfig,
  deployStops,
  OWN_SWITCHES,
  pendingSwitches,
  SHARED_SWITCHES,
  secretGaps,
  settingGaps
} from './parity.mjs';

/** A site's Wrangler configuration as setup:cloudflare writes it, with that site's own names and keys */
const config = (own, extra = {}) => ({
  $schema: '../node_modules/wrangler/config-schema.json',
  name: own.worker,
  main: '../worker/src/index.ts',
  compatibility_date: '2026-12-10',
  workers_dev: true,
  d1_databases: [{ binding: 'DB', database_name: own.database, database_id: own.id }],
  r2_buckets: [{ binding: 'OBJECTS', bucket_name: own.bucket }],
  vars: {
    OTP_DELIVERY: 'admin-relay',
    OWNER_EMAIL: 'owner@example.com',
    GOOGLE_CLIENT_ID: 'client',
    VAPID_PUBLIC_KEY: own.vapid
  },
  triggers: { crons: ['*/10 * * * *'] },
  ratelimits: [{ name: 'AUTH_LIMITER', namespace_id: own.limiter, simple: { limit: 20, period: 60 } }],
  observability: { enabled: true, head_sampling_rate: 0.1 },
  ...extra
});
const production = {
  worker: 'fluent',
  database: 'fluent-core',
  id: 'p-id',
  bucket: 'fluent-objects',
  vapid: 'P',
  limiter: '1401'
};
const staging = {
  worker: 'fluent-staging',
  database: 'fluent-staging-core',
  id: 's-id',
  bucket: 'fluent-staging-objects',
  vapid: 'S',
  limiter: '2401'
};
const lacks = (text) => ({ text, stagingLacks: true });
const differs = (text) => ({ text, stagingLacks: false });
const siteFor = (name) => ({ name });

describe('staging is as close to production as it can be (decision 0077)', () => {
  it('lets only each site’s own names, ids, limiter counters and keys differ', () => {
    expect(configGaps(config(production), config(staging))).toEqual([]);
  });

  it('lets staging turn its workers.dev address off a release before production (0500)', () => {
    expect(configGaps(config(production), config(staging, { workers_dev: false }))).toEqual([]);
  });

  it('stops staging when it lacks a variable, a cron or a setting production has (Google on 13 Dec)', () => {
    const lacking = config(staging, { triggers: { crons: [] }, observability: { enabled: true } });
    delete lacking.vars.GOOGLE_CLIENT_ID;
    expect(configGaps(config(production), lacking)).toEqual([
      lacks('observability.head_sampling_rate: production has 0.1, staging has nothing'),
      differs('triggers.crons: staging has [], production has nothing'),
      lacks('triggers.crons.0: production has "*/10 * * * *", staging has nothing'),
      lacks('vars.GOOGLE_CLIENT_ID: production has "client", staging has nothing')
    ]);
  });

  it('lets staging try a new value or setting first: only production stops for it', () => {
    const trying = config(staging, { compatibility_date: '2026-12-20', send_email: [{ name: 'EMAIL' }] });
    trying.vars.OTP_DELIVERY = 'email';
    expect(configGaps(config(production), trying)).toEqual([
      differs('compatibility_date: production has "2026-12-10", staging has "2026-12-20"'),
      differs('send_email.0.name: staging has "EMAIL", production has nothing'),
      differs('vars.OTP_DELIVERY: production has "admin-relay", staging has "email"')
    ]);
  });

  it('needs an own name on both sites: a custom domain on production alone is missing on staging', () => {
    const withDomain = config(production, { routes: [{ pattern: 'fluent.app', custom_domain: true }] });
    expect(configGaps(withDomain, config(staging))).toEqual([
      lacks('routes.0.custom_domain: production has true, staging has nothing'),
      lacks('routes.0.pattern: production has "fluent.app", staging has nothing')
    ]);
  });

  it('lets each site have its own address (0123), and still needs both to have one', () => {
    const [own, trial] = [
      config(production, domainConfig('fluent.barolab.dev')),
      config(staging, domainConfig('staging.fluent.barolab.dev'))
    ];
    own.vars = { ...config(production).vars, ...domainConfig('fluent.barolab.dev').vars };
    trial.vars = { ...config(staging).vars, ...domainConfig('staging.fluent.barolab.dev').vars };
    expect(configGaps(own, trial)).toEqual([]);
    expect(configGaps(own, config(staging))).toEqual([
      lacks('routes.0.custom_domain: production has true, staging has nothing'),
      lacks('routes.0.pattern: production has "fluent.barolab.dev", staging has nothing'),
      lacks('vars.PUBLIC_ORIGIN: production has "https://fluent.barolab.dev", staging has nothing')
    ]);
  });

  it('shortens email addresses in what it prints', () => {
    const other = config(staging);
    other.vars.OWNER_EMAIL = 'someone@example.org';
    expect(configGaps(config(production), other)).toEqual([
      differs('vars.OWNER_EMAIL: production has "o…@example.com", staging has "s…@example.org"')
    ]);
  });

  it('compares secrets by name, both ways', () => {
    expect(secretGaps(['OTP_PEPPER', 'GOOGLE_CLIENT_SECRET'], ['GOOGLE_CLIENT_SECRET', 'OTP_PEPPER'])).toEqual([]);
    expect(secretGaps(['OTP_PEPPER', 'TURNSTILE_SECRET_KEY'], ['OTP_PEPPER', 'KOFI_VERIFICATION_TOKEN'])).toEqual([
      differs('secret KOFI_VERIFICATION_TOKEN: only staging has it'),
      lacks('secret TURNSTILE_SECRET_KEY: only production has it')
    ]);
  });

  it("lets staging alone hold the token its admin starts Publish to production with, and stops production's", () => {
    expect(secretGaps(['OTP_PEPPER'], ['GITHUB_PROMOTE_TOKEN', 'OTP_PEPPER'])).toEqual([]);
    expect(secretGaps(['GITHUB_PROMOTE_TOKEN', 'OTP_PEPPER'], ['GITHUB_PROMOTE_TOKEN', 'OTP_PEPPER'])).toEqual([
      differs('secret GITHUB_PROMOTE_TOKEN: only staging may hold it')
    ]);
  });

  it('keeps the shared admin switches the same, but each site its own sign-up button and break glass', () => {
    const settings = (signUp, cap, glass) => [
      { key: 'signUp', value: signUp },
      { key: 'signUpDailyCap', value: cap },
      ...(glass ? [{ key: 'adminCodesUntil', value: glass }] : [])
    ];
    expect(settingGaps(settings('open', '200'), settings('paused', '200'))).toEqual([]);
    expect(settingGaps(settings('paused', '200', '0'), settings('open', '200', '1797201526999'))).toEqual([]);
    expect(settingGaps(settings('open', '200', '0'), settings('paused', '200'))).toEqual([]);
    expect(settingGaps(settings('open', '200'), settings('paused', '20'))).toEqual([
      differs('setting signUpDailyCap: production has 200, staging has 20 (set it in /admin)')
    ]);
    expect(settingGaps(settings('open', '200'), [{ key: 'signUp', value: 'paused' }])).toEqual([
      lacks('setting signUpDailyCap: production has 200, staging has nothing (set it in /admin)')
    ]);
  });

  it('lets a shared switch that a site has not had yet wait for the migration that adds it, and nothing else (R601)', () => {
    const rules = { key: 'invitationRules', value: '{"initial":3}' };
    const cap = { key: 'signUpDailyCap', value: '200' };
    const seed = { migration: '0011_invitations.sql', value: '{"initial":3}' };
    const pending = { production: new Map([['invitationRules', seed]]), staging: new Map() };
    const waiting = {
      text: 'setting invitationRules: production has nothing, staging has {"initial":3} (migration 0011_invitations.sql adds it)',
      stagingLacks: false,
      waitsFor: { site: 'production', migration: '0011_invitations.sql' }
    };
    expect(settingGaps([cap], [cap, rules], pending)).toEqual([waiting]);
    // A migration that adds another value than staging's would stop after migrations no Worker before can take back:
    // it stops before them, and says what to do
    const other = {
      production: new Map([['invitationRules', { ...seed, value: '{"initial":5}' }]]),
      staging: new Map()
    };
    expect(settingGaps([cap], [cap, rules], other)).toEqual([
      differs(
        'setting invitationRules: production has nothing, staging has {"initial":3} (migration 0011_invitations.sql adds {"initial":5}: give staging that value in /admin first)'
      )
    ]);
    expect(deployStops('production', settingGaps([cap], [cap, rules], other), false)).toHaveLength(1);
    // A value that differs is no missing row: no migration settles it
    expect(settingGaps([cap, { ...rules, value: '{}' }], [cap, rules], pending)).toEqual([
      differs('setting invitationRules: production has {}, staging has {"initial":3} (set it in /admin)')
    ]);
    // Production's migrations do not add staging's rows
    expect(settingGaps([cap, rules], [cap], pending)).toEqual([
      lacks('setting invitationRules: production has {"initial":3}, staging has nothing (set it in /admin)')
    ]);

    // Production's deploy applies production's migrations: it waits for them, then compares again
    expect(deployStops('production', [waiting], false)).toEqual([]);
    expect(deployStops('production', [waiting], true)).toEqual([waiting]);
    // A staging deploy never applies production's migrations, and stops for what staging lacks, as before
    expect(deployStops('staging', [waiting], false)).toEqual([]);
    const stagingWaits = { ...lacks('setting signUpDailyCap: …'), waitsFor: { site: 'staging', migration: 'x.sql' } };
    expect(deployStops('staging', [stagingWaits], false)).toEqual([]);
    expect(deployStops('production', [stagingWaits], false)).toEqual([stagingWaits]);
    expect(deployStops('staging', [lacks('a'), differs('b')], false)).toEqual([lacks('a')]);
    expect(deployStops('production', [lacks('a'), differs('b')], false)).toEqual([lacks('a'), differs('b')]);
  });

  it('compares again after the site’s migrations and before its new Worker, when a switch waited for them', () => {
    const deploy = readFileSync(new URL('./deploy.mjs', import.meta.url), 'utf8');
    const at = (text) => {
      expect(deploy).toContain(text);
      return deploy.indexOf(text);
    };
    const before = at('refuseIf(deployStops(site.name, gaps, false))');
    const migrations = at("'d1', 'migrations', 'apply'");
    const after = at('refuseIf(deployStops(site.name, parityGaps(ROOT), true))');
    const worker = at("['wrangler', 'deploy', '--config'");
    expect(before < migrations && migrations < after && after < worker).toBe(true);
    // Staging's pass lists only what production's deploy would refuse at, which Admin's Publish to production reads
    expect(deploy).toContain("const productionRefuses = deployStops('production', gaps, false);");
    expect(deploy).toContain('productionGaps: productionRefuses.map((gap) => gap.text)');
  });

  it('compares the configuration each deploy writes, so an older site file is not a difference', () => {
    const [p, s] = [siteFor('production'), siteFor('staging')];
    const older = config(production);
    const deployedStaging = deployedConfig(config(staging), s);
    // Production's file from before the shared settings: its deploy writes them, so it differs in nothing
    expect(configGaps(older, deployedStaging).length).toBeGreaterThan(0);
    expect(configGaps(deployedConfig(older, p), deployedStaging)).toEqual([]);
    // It never changes the file it reads
    expect(older).toEqual(config(production));
  });

  it('reads which shared switches the migrations a site has not applied add', () => {
    const root = new URL('../../', import.meta.url).pathname;
    const folder = join(root, 'worker/migrations');
    const migrations = readdirSync(folder)
      .filter((name) => name.endsWith('.sql'))
      .sort()
      .map((name) => [name, readFileSync(join(folder, name), 'utf8')]);
    const names = migrations.map(([name]) => name);
    const upTo = (prefix) => names.filter((name) => name < prefix);
    // Production on 23 December 2026: generation 9, with migrations 0001 to 0009
    const rules = { migration: '0011_invitations.sql', value: '{"initial":3,"days":40,"window":60,"award":1,"cap":3}' };
    expect(pendingSwitches(upTo('0010'), migrations)).toEqual(new Map([['invitationRules', rules]]));
    expect(pendingSwitches(upTo('0004'), migrations)).toEqual(
      new Map([
        ['signUpDailyCap', { migration: '0004_open_sign_up.sql', value: '200' }],
        ['invitationRules', rules]
      ])
    );
    expect(pendingSwitches(names, migrations)).toEqual(new Map());
    // Only a row the migration inserts counts, and only a shared switch
    expect(
      pendingSwitches(
        [],
        [
          ['a.sql', "UPDATE app_settings SET value='1' WHERE key='invitationRules';"],
          ['b.sql', "INSERT INTO app_settings (key, value) VALUES ('signUp', 'open'), ('signUpDailyCap', '9');"]
        ]
      )
    ).toEqual(new Map([['signUpDailyCap', { migration: 'b.sql', value: '9' }]]));
  });

  it('knows every admin switch the Worker, its migrations and the release tools use', () => {
    const root = new URL('../../', import.meta.url).pathname;
    const files = [
      ['worker/src', /(?<!\.test)\.ts$/],
      ['worker/migrations', /\.sql$/],
      ['tools/release', /^(?!parity\.)(?!.*\.test\.).*\.mjs$/]
    ].flatMap(([folder, pattern]) =>
      readdirSync(join(root, folder), { recursive: true })
        .filter((name) => pattern.test(name))
        .map((name) => readFileSync(join(root, folder, name), 'utf8'))
    );
    const quoted = (text) => [...text.matchAll(/'(\w+)'/g)].map(([, key]) => key);
    const keys = (statement) => [
      ...[...statement.matchAll(/key\s*=\s*'(\w+)'/g)].map(([, key]) => key),
      ...[...statement.matchAll(/key\s+IN\s*\(([^)]*)\)/gi)].flatMap(([, list]) => quoted(list)),
      ...[...statement.matchAll(/(?:VALUES|\),)\s*\(\s*'(\w+)'/gi)].map(([, key]) => key)
    ];
    const used = new Set(files.flatMap((text) => [...text.matchAll(/app_settings[^`;]*/g)].flatMap(([s]) => keys(s))));
    // A key in neither list is a switch parity does not know: add it to SHARED_SWITCHES or OWN_SWITCHES.
    expect([...used].sort()).toEqual([...SHARED_SWITCHES, ...OWN_SWITCHES].sort());
  });
});

it('gives each site its own Durable Objects on first setup, on repeat deployments and beside the ones it has', async () => {
  const { bindDurableObjects } = await import('./durable-objects.mjs');
  const first = config(production);
  const second = structuredClone(first);
  bindDurableObjects(first);
  bindDurableObjects(first);
  bindDurableObjects(second);
  const local = JSON.parse(readFileSync('worker/wrangler.jsonc', 'utf8').replace(/^\s*\/\/.*$/gm, ''));
  expect(first.durable_objects).toEqual(local.durable_objects);
  expect(first.migrations).toEqual(local.migrations);
  expect(configGaps(first, second)).toEqual([]);
  // A site from before the tally (0570) keeps its stores and their migration, and gets the tally after them
  const older = config(production);
  older.durable_objects = { bindings: [{ name: 'LEARNERS', class_name: 'LearnerStore' }] };
  older.migrations = [{ tag: 'learner-v1', new_sqlite_classes: ['LearnerStore'] }];
  bindDurableObjects(older);
  expect(older.durable_objects).toEqual(local.durable_objects);
  expect(older.migrations).toEqual(local.migrations);
  expect(() =>
    bindDurableObjects({
      durable_objects: { bindings: [{ name: 'LEARNERS', class_name: 'LearnerStore', script_name: 'other' }] }
    })
  ).toThrow();
});

it('binds and queries only the local site’s Admin dataset and requires both read secrets', async () => {
  const { bindAdminAnalytics, siteOf } = await import('./sites.mjs');
  const a = config(production),
    b = config(staging);
  bindAdminAnalytics(a, siteOf({}));
  expect(configGaps(a, b).every((g) => g.stagingLacks)).toBe(true);
  bindAdminAnalytics(b, siteOf({ staging: true }));
  bindAdminAnalytics(b, siteOf({ staging: true }));
  expect(b.analytics_engine_datasets).toEqual([{ binding: 'ADMIN_ANALYTICS', dataset: b.vars.ADMIN_DATASET }]);
  expect(a.vars.ADMIN_DATASET).not.toBe(b.vars.ADMIN_DATASET);
  expect(configGaps(a, b)).toEqual([]);
  expect(() => bindAdminAnalytics(a, siteOf({ staging: true }))).toThrow();
  expect(configGaps(a, a)).toHaveLength(2);
  expect(secretGaps(['ANALYTICS_ACCOUNT_ID', 'ANALYTICS_TOKEN'], [])).toHaveLength(2);
});

it('keeps one of the eight mail permits for staging', () => {
  const site = (slots) => ({ vars: { MAIL_SLOTS: slots } });
  expect(configGaps(site(7), site(1))).toEqual([]);
  expect(configGaps({}, site(1))[0].stagingLacks).toBe(false);
  expect(configGaps(site(7), {})[0].stagingLacks).toBe(true);
  expect(configGaps(site(7), site(7))).toHaveLength(1);
  expect(configGaps(site(8), site(1))).toHaveLength(1);
});
