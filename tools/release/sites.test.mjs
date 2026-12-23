import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { codeDelivery } from '../../worker/src/mail/emails.ts';
import { CERTIFICATES_LEFT_OUT, shareWorkerSettings, siteOf } from './sites.mjs';

const wrangler = createRequire(new URL('../../worker/package.json', import.meta.url))('wrangler');

describe('the two copies of Fluent on Cloudflare', () => {
  it('keeps the names production was created with, so a deploy never makes new production resources', () => {
    const production = siteOf({});
    expect([production.worker, production.database, production.bucket]).toEqual([
      'fluent',
      'fluent-core',
      'fluent-objects'
    ]);
    expect(production.config('/f')).toBe('/f/.fluent/wrangler.production.jsonc');
    expect(production.deploymentFile('/f')).toBe('/f/.fluent/deployment.json');
    expect(production.tokenFile('/f')).toBe('/f/.fluent/publish-token');
    expect(production.checkAccount).toBeNull();
  });

  it('gives staging its own Worker, database, bucket, limiter counters and files', () => {
    const staging = siteOf({ staging: true });
    const production = siteOf({});
    const names = (site) => [site.worker, site.database, site.bucket, ...Object.values(site.limiters)];
    const files = (site) => [site.config('/f'), site.deploymentFile('/f'), site.tokenFile('/f')];
    for (const name of names(staging)) expect(names(production)).not.toContain(name);
    for (const file of files(staging)) expect(files(production)).not.toContain(file);
    expect(staging.checkAccount).toBe('site-check@example.com');
  });

  it('gives staging a test learner no email reaches, so a site that emails codes relays its code (decision 0107)', () => {
    const staging = siteOf({ staging: true });
    expect(codeDelivery({ OTP_DELIVERY: 'email' }, staging.checkAccount)).toBe('relay');
  });

  it('puts what both Workers always have in a new or an older site file (decisions 0238, 0240, 0531, 0536, 0572)', () => {
    const local = wrangler.unstable_readConfig({
      config: new URL('../../worker/wrangler.jsonc', import.meta.url).pathname
    });
    for (const site of [siteOf({}), siteOf({ staging: true })]) {
      const fresh = { name: site.worker, vars: { OWNER_EMAIL: 'owner@example.com' } };
      const older = { ...structuredClone(fresh), cache: { enabled: false }, triggers: { crons: ['0 6 * * *'] } };
      for (const file of [fresh, older]) shareWorkerSettings(file, site);
      expect(older).toEqual(fresh);
      const again = structuredClone(fresh);
      shareWorkerSettings(again, site);
      expect(again).toEqual(fresh);
      expect(fresh).toMatchObject({
        cache: { enabled: true },
        minify: true,
        alias: CERTIFICATES_LEFT_OUT,
        triggers: local.triggers,
        durable_objects: {
          bindings: local.durable_objects.bindings.map(({ name, class_name }) => ({ name, class_name }))
        },
        vars: { OWNER_EMAIL: 'owner@example.com' }
      });
    }
  });

  it('develops and tests on the bundle that ships: minified, without certificate code, behind the edge cache (decisions 0238, 0531, 0536)', () => {
    const config = wrangler.unstable_readConfig({
      config: new URL('../../worker/wrangler.jsonc', import.meta.url).pathname
    });
    expect(config.cache).toMatchObject({ enabled: true });
    expect(config.minify).toBe(true);
    expect(config.alias).toEqual(CERTIFICATES_LEFT_OUT);
  });
});
