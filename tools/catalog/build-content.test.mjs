import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildContent } from './build-content.mjs';
import { parseCsv } from './csv.mjs';

const catalogRows = () =>
  parseCsv(readFileSync(new URL('../../content/catalog/candidates-v8.1.0.csv', import.meta.url), 'utf8'));

describe('csv', () => {
  it('parses quotes, escaped quotes and CRLF', () => {
    const rows = parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n');
    expect(rows).toEqual([{ a: 'x, y', b: 'say "hi"' }]);
  });
});

describe('content build', () => {
  it('turns the master catalog into deterministic shards', () => {
    const out1 = mkdtempSync(join(tmpdir(), 'fluent-'));
    const out2 = mkdtempSync(join(tmpdir(), 'fluent-'));
    const a = buildContent({ outDir: out1, audioManifestPath: '/nonexistent' });
    const b = buildContent({ outDir: out2, audioManifestPath: '/nonexistent' });
    expect(a.cards).toBe(catalogRows().length);
    expect(a.shards.map((s) => s.file)).toEqual(b.shards.map((s) => s.file));
    const catalog = JSON.parse(readFileSync(join(out1, a.shards[0].file), 'utf8'));
    expect(catalog.cards[0]).toMatchObject({
      i: expect.stringMatching(/^en-[0-9a-f]{16}$/),
      t: expect.any(String),
      m: expect.any(String)
    });
  });

  it('maps audio clips to content-addressed URLs and ignores retired cards', () => {
    const dir = mkdtempSync(join(tmpdir(), 'fluent-'));
    const manifest = join(dir, 'audio.json');
    const sha = 'c'.repeat(64);
    writeFileSync(
      manifest,
      JSON.stringify({
        schema: 1,
        clips: [
          { id: 'en-17d3a823224d656b', slot: 'term', sha256: sha, bytes: 1234 },
          { id: 'en-0000000000000000', slot: 'term', sha256: sha, bytes: 1 }
        ]
      })
    );
    const idx = buildContent({ outDir: join(dir, 'out'), audioManifestPath: manifest });
    expect(idx.audioClips).toBe(1);
    const shard = idx.shards.find((s) => s.name === 'audio-index');
    const audio = JSON.parse(readFileSync(join(dir, 'out', shard.file), 'utf8'));
    expect(audio.clips['en-17d3a823224d656b'].t).toEqual([`/audio/${sha}.mp3`, sha, 1234]);
  });
});

describe('catalog coverage', () => {
  // Decision 0042: every well-known idiom in the audit list has a card, so a gap like "tit for tat" cannot return.
  it('has a card for every idiom in the common-idiom audit list', () => {
    const terms = new Set(catalogRows().map((r) => r.term.trim().toLowerCase()));
    const audit = parseCsv(readFileSync(new URL('../../content/catalog/common-idioms.csv', import.meta.url), 'utf8'));
    expect(audit.length).toBeGreaterThan(300);
    const missing = audit.filter((r) => !terms.has(r.catalog_term.trim().toLowerCase())).map((r) => r.idiom);
    expect(missing).toEqual([]);
  });

  // Decision 0052: the study card mockups show "sensible default", so the card they show is a real card, with its
  // expression inside its example for the highlight.
  it('has the card the study mockups show, in all four languages', () => {
    const card = catalogRows().find((r) => r.id === 'en-dfcb79d744e19246');
    expect(card).toMatchObject({
      term: 'sensible default',
      category: 'Technology & Operations',
      meaning_en: 'A preset choice that works well for most people.',
      example: 'A ten-second pause is a sensible default.'
    });
    for (const field of ['meaning_pt', 'meaning_es', 'meaning_fr', 'example_pt', 'example_es', 'example_fr']) {
      expect(card?.[field]).toBeTruthy();
    }
    expect(card?.example).toContain(card?.term);
  });
});
