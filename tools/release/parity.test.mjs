import { describe, expect, it } from 'vitest';
import { configGaps, secretGaps, settingGaps } from './parity.mjs';

/** A site's Wrangler configuration as setup:cloudflare writes it, with that site's own names and keys */
const config = (own, extra = {}) => ({
  $schema: '../node_modules/wrangler/config-schema.json',
  name: own.worker,
  main: '../worker/src/index.ts',
  compatibility_date: '2026-12-10',
  workers_dev: true,
  d1_databases: [{ binding: 'DB', database_name: own.database, database_id: own.id }],
  r2_buckets: [{ binding: 'OBJECTS', bucket_name: own.bucket }],
  vars: { OTP_DELIVERY: 'admin-relay', GOOGLE_CLIENT_ID: 'client', VAPID_PUBLIC_KEY: own.vapid },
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

describe('staging is as close to production as it can be', () => {
  it('lets only each site’s own names, ids, limiter counters and keys differ', () => {
    expect(configGaps(config(production), config(staging))).toEqual([]);
  });

  it('finds a variable, a cron or a setting production has and staging lacks', () => {
    const lacking = config(staging, { triggers: { crons: [] }, observability: { enabled: true } });
    delete lacking.vars.GOOGLE_CLIENT_ID;
    expect(configGaps(config(production), lacking)).toEqual([
      'observability.head_sampling_rate: production has 0.1, staging has nothing',
      'triggers.crons: staging has [], production has nothing',
      'triggers.crons.0: production has "*/10 * * * *", staging has nothing',
      'vars.GOOGLE_CLIENT_ID: production has "client", staging has nothing'
    ]);
  });

  it('finds a value that differs, such as another way of sending codes or an older runtime date', () => {
    const other = config(staging, { compatibility_date: '2026-11-01' });
    other.vars.OTP_DELIVERY = 'email';
    expect(configGaps(config(production), other)).toEqual([
      'compatibility_date: production has "2026-12-10", staging has "2026-11-01"',
      'vars.OTP_DELIVERY: production has "admin-relay", staging has "email"'
    ]);
  });

  it('needs an own name on both sites: a custom domain on production alone is a difference', () => {
    const withDomain = config(production, { routes: [{ pattern: 'fluent.app', custom_domain: true }] });
    expect(configGaps(withDomain, config(staging))).toEqual([
      'routes.0.custom_domain: production has true, staging has nothing',
      'routes.0.pattern: production has "fluent.app", staging has nothing'
    ]);
  });

  it('compares secrets by name, both ways', () => {
    expect(secretGaps(['OTP_PEPPER', 'GOOGLE_CLIENT_SECRET'], ['OTP_PEPPER', 'GOOGLE_CLIENT_SECRET'])).toEqual([]);
    expect(secretGaps(['OTP_PEPPER', 'TURNSTILE_SECRET_KEY'], ['OTP_PEPPER', 'KOFI_VERIFICATION_TOKEN'])).toEqual([
      'secret KOFI_VERIFICATION_TOKEN: only staging has it',
      'secret TURNSTILE_SECRET_KEY: only production has it'
    ]);
  });

  it('keeps staging’s sign-ups paused and every other admin switch the same as production', () => {
    const settings = (signUp, cap) => [
      { key: 'signUp', value: signUp },
      { key: 'signUpDailyCap', value: cap }
    ];
    expect(settingGaps(settings('open', '200'), settings('paused', '200'))).toEqual([]);
    expect(settingGaps(settings('open', '200'), settings('open', '20'))).toEqual([
      'setting signUp: staging must stay paused, it is open',
      'setting signUpDailyCap: production has 200, staging has 20'
    ]);
  });
});
