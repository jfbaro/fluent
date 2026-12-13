import { describe, expect, it } from 'vitest';
import { SITES, siteOf } from './sites.mjs';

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
    for (const key of ['worker', 'database', 'bucket']) expect(staging[key], key).not.toBe(production[key]);
    expect(Object.values(staging.limiters)).not.toContain(SITES.production.limiters.auth);
    expect(Object.values(staging.limiters)).not.toContain(SITES.production.limiters.requests);
    for (const file of ['config', 'deploymentFile', 'tokenFile'])
      expect(staging[file]('/f'), file).not.toBe(production[file]('/f'));
    expect(staging.checkAccount).toBe('site-check@example.com');
  });
});
