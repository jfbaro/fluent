// The site files GitHub keeps for Publish to production (decision 0081): one digest that changes with any of them,
// written back only where a site file belongs, and every private value masked in GitHub's public log.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { packSiteFiles, privateValues, siteFilesDigest, unpackSiteFiles } from './site-files.mjs';

const files = () => ({
  '.fluent/wrangler.production.jsonc': JSON.stringify({
    name: 'fluent',
    vars: { OTP_DELIVERY: 'admin-relay', OWNER_EMAIL: 'owner@example.com', VAPID_PUBLIC_KEY: 'B'.repeat(87) },
    d1_databases: [{ binding: 'DB', database_id: 'd9debfcc-0000-0000-0000-000000000000' }]
  }),
  '.fluent/deployment.json': JSON.stringify({
    url: 'https://fluent.example',
    owner: 'owner@example.com',
    d1Id: 'x'.repeat(36)
  }),
  '.fluent/publish-token': `${'p'.repeat(64)}\n`,
  '.fluent/staging-publish-token': 's'.repeat(64)
});

describe('the site files GitHub keeps', () => {
  it('have one digest, whatever order they come in, that changes when any of them changes', () => {
    const digest = siteFilesDigest(files());
    const reversed = Object.fromEntries(Object.entries(files()).reverse());
    expect(siteFilesDigest(reversed)).toBe(digest);
    expect(siteFilesDigest({ ...files(), '.fluent/publish-token': 'q'.repeat(64) })).not.toBe(digest);
  });

  it('come back out of the secret byte for byte, and only where a site file belongs', () => {
    const root = mkdtempSync(join(tmpdir(), 'site-files-'));
    unpackSiteFiles(root, packSiteFiles(files()));
    expect(readFileSync(join(root, '.fluent/publish-token'), 'utf8')).toBe(files()['.fluent/publish-token']);
    expect(() => unpackSiteFiles(root, packSiteFiles({ '.github/workflows/x.yml': 'run: steal' }))).toThrow(
      'is not a site file'
    );
  });

  it("mask the publish tokens, the owner's address, the Worker's variables and database ids, not short words", () => {
    const masked = privateValues(files());
    expect(masked).toEqual(
      expect.arrayContaining([
        'p'.repeat(64),
        's'.repeat(64),
        'owner@example.com',
        'B'.repeat(87),
        'd9debfcc-0000-0000-0000-000000000000',
        'x'.repeat(36),
        'admin-relay'
      ])
    );
    expect(masked).not.toContain('fluent');
    expect(masked).not.toContain('https://fluent.example');
  });
});
