import { describe, expect, it } from 'vitest';
import { codeDelivery } from '../../worker/src/mail/emails.ts';
import { siteOf } from './sites.mjs';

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
});
