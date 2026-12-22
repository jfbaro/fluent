import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fixtureEnv } from '../audio/audio-folders.mjs';
import { ROOT } from '../local-files.mjs';
import { catalogFile, fixtureCatalogEnv } from './catalog-file.mjs';
import { parseCsv } from './csv.mjs';

describe('the catalog a build reads (0512)', () => {
  it('is the published one unless the tests ask for theirs', () => {
    expect(catalogFile('/fluent', {})).toBe('/fluent/content/catalog/catalog.csv');
    expect(catalogFile('/fluent', fixtureCatalogEnv('/fluent', {}))).toBe('/fluent/tests/fixtures/catalog.csv');
    expect(catalogFile('/fluent', fixtureCatalogEnv('/fluent', { FLUENT_REAL_CATALOG: '1' }))).toBe(
      '/fluent/content/catalog/catalog.csv'
    );
  });

  it('has, in the tests, every card with a test recording', () => {
    const cards = new Set(
      parseCsv(readFileSync(catalogFile(ROOT, fixtureCatalogEnv(ROOT, {})), 'utf8')).map((c) => c.id)
    );
    const manifests = fixtureEnv(ROOT).FLUENT_AUDIO_MANIFESTS;
    const clips = ['audio-manifest.json', 'listen-manifest.json'].flatMap(
      (file) => JSON.parse(readFileSync(join(manifests, file), 'utf8')).clips
    );
    expect(clips.length).toBeGreaterThan(20);
    expect(clips.filter((clip) => !cards.has(clip.id))).toEqual([]);
  });

  it('is fixed for the journeys and published for the release, the update rehearsal and the quality checks', () => {
    const read = (path) => readFileSync(join(ROOT, path), 'utf8');
    expect(read('tests/browser/playwright.config.ts')).toContain('--catalog-fixture');
    for (const path of [
      'tests/upgrade/playwright.config.ts',
      '.github/workflows/quality.yml',
      'tools/release/deploy.mjs'
    ])
      expect(read(path), path).not.toContain('--catalog-fixture');
    expect(read('.github/workflows/quality.yml')).toContain('npm run test:catalog');
  });
});
