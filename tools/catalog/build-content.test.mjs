import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { LISTEN_LOCALES as SHARED_LOCALES, VOICE_ID as SHARED_VOICE } from '../../packages/shared/src/release.ts';
import { allCues } from '../../apps/learner/src/lib/listen/listen-script.ts';
import { exampleParts } from '../../apps/learner/src/lib/study/content.ts';
import { highlight } from './highlight.mjs';
import { TOPICS } from '../../packages/shared/src/catalog.ts';
import { typeset } from '../../packages/shared/src/typeset.ts';
import { compareCards, keysOf, normalize } from '../../packages/shared/src/library-order.ts';
import { buildContent, EDITORIAL_TRACKS, LISTEN_LOCALES, listenShards, VOICE_ID } from './build-content.mjs';
import { parseCsv } from './csv.mjs';

const catalogRows = () => parseCsv(readFileSync(new URL('../../content/catalog/catalog.csv', import.meta.url), 'utf8'));

/** The recordings of expressions alone, as published */
const expressionClips = () =>
  JSON.parse(readFileSync(new URL('../../content/audio/audio-manifest.json', import.meta.url), 'utf8')).clips.filter(
    (c) => c.slot === 'term'
  );

describe('csv', () => {
  it('parses quotes, escaped quotes and CRLF', () => {
    const rows = parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n');
    expect(rows).toEqual([{ a: 'x, y', b: 'say "hi"' }]);
  });
});

describe('content build', () => {
  const outDir = mkdtempSync(join(tmpdir(), 'fluent-'));
  let index;
  const read = (name) => JSON.parse(readFileSync(join(outDir, index.shards.find((s) => s.name === name).file), 'utf8'));

  beforeAll(() => {
    index = buildContent({ outDir, audioManifestPath: '/nonexistent' });
  });

  it('preserves search keys and Library order for every published card', () => {
    const { cards, library } = read('catalog');
    expect(cards.map((c) => [keysOf(c).term, keysOf(c).meaning])).toEqual(
      cards.map((c) => [normalize(c.t), normalize(c.m)])
    );
    expect(library.map((i) => cards[i].i)).toEqual([...cards].sort(compareCards).map((c) => c.i));
  });

  it('splits every published example at the matched words', () => {
    const { cards } = read('catalog');
    expect(cards.map(exampleParts)).toEqual(cards.map((c) => highlight(c.x, c.t)));
  });

  it('publishes exactly the text the learner displays in all four languages', () => {
    const rows = new Map(catalogRows().map((row) => [row.id, row]));
    const display = (s) => typeset(s.replace(/\s+/g, ' ').trim());
    const { cards, order } = read('catalog');
    expect(order).toBe(
      createHash('sha256')
        .update(cards.map((c) => c.i).join('\n'))
        .digest('hex')
    );
    expect(cards.map(({ i, t, m, x, n }) => [i, t, m, x, n])).toEqual(
      cards.map(({ i }) => {
        const row = rows.get(i);
        return [i, display(row.term), display(row.meaning_en), display(row.example), display(row.note) || undefined];
      })
    );
    for (const [code, suffix] of [
      ['pt-BR', 'pt'],
      ['es', 'es'],
      ['fr', 'fr']
    ]) {
      const shard = read(code);
      expect(shard).toMatchObject({ schema: 2, locale: code, order });
      expect(shard.entries).toEqual(
        cards.map(({ i }) => {
          const row = rows.get(i);
          return [display(row[`meaning_${suffix}`]), display(row[`example_${suffix}`])];
        })
      );
    }
  });

  it('turns the master catalog into deterministic shards', () => {
    const out2 = mkdtempSync(join(tmpdir(), 'fluent-'));
    const second = buildContent({ outDir: out2, audioManifestPath: '/nonexistent' });
    expect(index.cards).toBe(catalogRows().length);
    expect(index.shards.map((s) => s.file)).toEqual(second.shards.map((s) => s.file));
    expect(read('catalog').cards[0]).toMatchObject({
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

  /** Six rows cover all four bands, an alternate spelling and a missing value. */
  const withColumn = (column, mark, instead = column) => {
    const rows = catalogRows().slice(0, 6);
    const cols = [...Object.keys(rows[0]).filter((c) => c !== instead), column];
    const quote = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`;
    const lines = rows.map((r, n) => cols.map((c) => quote(c === column ? mark(n) : r[c])).join(','));
    return [cols.map(quote).join(','), ...lines].join('\n');
  };
  /** The cards built from `csv`, by ID */
  const built = (csv) => {
    const dir = mkdtempSync(join(tmpdir(), 'fluent-'));
    writeFileSync(join(dir, 'catalog.csv'), csv);
    const out = buildContent({
      catalogPath: join(dir, 'catalog.csv'),
      outDir: join(dir, 'out'),
      audioManifestPath: '/nonexistent',
      listenManifestPath: '/nonexistent'
    });
    const catalog = JSON.parse(readFileSync(join(dir, 'out', out.shards[0].file), 'utf8'));
    return new Map(catalog.cards.map((c) => [c.i, c]));
  };

  it('reads the four difficulty bands of catalog v10 and the older names, without case or accents', () => {
    const rows = catalogRows();
    const v10 = ['basic', 'medium', 'difficult', 'very difficult', 'Very Difficult'];
    const cards = built(withColumn('difficulty', (n) => v10[n] ?? ''));
    expect(rows.slice(0, 6).map((r) => cards.get(r.id).d)).toEqual([1, 2, 3, 4, 4, undefined]);
    const older = ['Médio', 'DIFÍCIL', 'Muito difícil', 'muito dificil', 'Básico'];
    const named = built(withColumn('Dificuldade', (n) => older[n] ?? '', 'difficulty'));
    expect(rows.slice(0, 6).map((r) => named.get(r.id).d)).toEqual([2, 3, 4, 4, 1, undefined]);
  });

  it('refuses a difficulty that is not one of the bands', () => {
    expect(() => built(withColumn('difficulty', (n) => (n === 0 ? 'impossible' : '')))).toThrow(/difficulty must be/);
  });

  it('reads the topic from editorial_track, leaving it out for general cards, and refuses any other value', () => {
    expect(EDITORIAL_TRACKS, 'one track for each topic, in the same order').toHaveLength(TOPICS.length);
    expect(EDITORIAL_TRACKS[0]).toBe('general_professional');
    expect(TOPICS[0]).toBe('general');
    const rows = catalogRows();
    const tracks = ['specialized_industry', 'specialized_business_legal', 'general_professional'];
    const cards = built(withColumn('editorial_track', (n) => tracks[n] ?? ''));
    expect(rows.slice(0, 4).map((r) => cards.get(r.id).k)).toEqual([1, 2, undefined, undefined]);
    expect(() => built(withColumn('editorial_track', (n) => (n === 0 ? 'astrology' : '')))).toThrow(
      /editorial_track must be/
    );
  });

  it('reads basic_optional, the tier of the basic cards in catalog v10, as everyday', () => {
    const rows = catalogRows();
    const cards = built(withColumn('anki_tier', (n) => (n === 0 ? 'basic_optional' : 'c1_c2_core')));
    expect(cards.get(rows[0].id).r).toBe(2);
    expect(cards.get(rows[1].id).r).toBe(1);
  });
});

describe('Listen indexes', () => {
  const sha = (c) => c.repeat(64);
  const known = new Set(['en-17d3a823224d656b', 'en-aaaaaaaaaaaaaaaa']);
  const manifest = (extra = {}) => ({
    schema: 1,
    voice: 'google-charon',
    clips: [
      { id: 'en-aaaaaaaaaaaaaaaa', slot: 'meaning', lang: 'pt-BR', sha256: sha('a'), bytes: 300 },
      { id: 'en-17d3a823224d656b', slot: 'meaning', lang: 'pt-BR', sha256: sha('b'), bytes: 200 },
      { id: 'en-0000000000000000', slot: 'meaning', lang: 'es', sha256: sha('c'), bytes: 100 }
    ],
    prompts: [
      { cue: 'wait.10', locale: 'en', sha256: sha('d'), bytes: 50 },
      { cue: 'intro.focus', locale: 'pt-BR', sha256: sha('e'), bytes: 60 }
    ],
    ...extra
  });

  it('splits the manifest into one sorted index per language and leaves out retired cards', () => {
    const { voice, shards } = listenShards(manifest(), known);
    expect(voice).toBe('google-charon');
    // Spanish only had a retired card's meaning, and French nothing: neither gets an index.
    expect(shards.map((s) => s.locale)).toEqual(['en', 'pt-BR']);
    const pt = shards[1];
    expect(Object.keys(pt.meanings)).toEqual(['en-17d3a823224d656b', 'en-aaaaaaaaaaaaaaaa']);
    expect(pt.meanings['en-aaaaaaaaaaaaaaaa']).toEqual([`/audio/${sha('a')}.mp3`, sha('a'), 300]);
    expect(pt.prompts).toEqual({ 'intro.focus': [`/audio/${sha('e')}.mp3`, sha('e'), 60] });
    expect(shards[0]).toMatchObject({ schema: 1, voice: 'google-charon', locale: 'en', meanings: {} });
  });

  it('stops the build on anything malformed', () => {
    const bad = (extra) => () => listenShards(manifest(extra), known);
    expect(bad({ schema: 2 })).toThrow(/schema/);
    expect(bad({ voice: 'Google Charon' })).toThrow(/voice/);
    expect(bad({ prompts: [{ cue: 'wait 10', locale: 'en', sha256: sha('d'), bytes: 1 }] })).toThrow(/cue/);
    expect(bad({ prompts: [{ cue: 'wait.10', locale: 'de', sha256: sha('d'), bytes: 1 }] })).toThrow(/locale/);
    expect(bad({ prompts: [{ cue: 'wait.10', locale: 'en', sha256: 'x', bytes: 1 }] })).toThrow(/digest/);
    expect(bad({ prompts: [{ cue: 'wait.10', locale: 'en', sha256: sha('d'), bytes: 0 }] })).toThrow(/size/);
    const twice = { cue: 'wait.10', locale: 'en', sha256: sha('d'), bytes: 1 };
    expect(bad({ prompts: [twice, twice] })).toThrow(/duplicate/);
    const english = { id: 'en-aaaaaaaaaaaaaaaa', slot: 'meaning', lang: 'en', sha256: sha('a'), bytes: 1 };
    expect(bad({ clips: [english] })).toThrow(/unexpected/);
  });

  it('builds the indexes into the release content and names them in the content index', () => {
    const dir = mkdtempSync(join(tmpdir(), 'fluent-'));
    const path = join(dir, 'listen.json');
    writeFileSync(path, JSON.stringify(manifest({ clips: [] })));
    const idx = buildContent({ outDir: join(dir, 'out'), audioManifestPath: '/nonexistent', listenManifestPath: path });
    expect(idx.listen).toEqual({
      voice: 'google-charon',
      locales: { en: 'listen-google-charon-en', 'pt-BR': 'listen-google-charon-pt-BR' }
    });
    const shard = idx.shards.find((s) => s.name === 'listen-google-charon-en');
    expect(shard.kind).toBe('index');
  });

  it('uses the same languages and voice names as the release contract', () => {
    expect(LISTEN_LOCALES).toEqual(SHARED_LOCALES);
    expect(VOICE_ID.source).toBe(SHARED_VOICE.source);
  });

  it('keeps the compound in the twelve recorded cards for the listening list (R425)', () => {
    const { clips } = JSON.parse(
      readFileSync(new URL('../../tests/fixtures/audio/audio-manifest.json', import.meta.url), 'utf8')
    );
    const recorded = new Set(clips.filter((clip) => clip.slot === 'term').map((clip) => clip.id));
    const terms = catalogRows()
      .filter((card) => recorded.has(card.id))
      .map((card) => card.term);
    expect(terms).toHaveLength(12);
    expect(terms).toContain('cutting-edge');
  });

  it('has fixture recordings for every cue in English, Portuguese and Spanish, and none in French', () => {
    const fixture = JSON.parse(
      readFileSync(new URL('../../tests/fixtures/audio/listen-manifest.json', import.meta.url), 'utf8')
    );
    const ids = new Set(catalogRows().map((r) => r.id));
    const { shards } = listenShards(fixture, ids);
    expect(shards.map((s) => s.locale)).toEqual(['en', 'pt-BR', 'es']);
    for (const s of shards) expect(Object.keys(s.prompts).sort()).toEqual([...allCues()].sort());
  });

  it('says exactly the cues of the recording script, content/audio/listen-prompts.csv', () => {
    const csv = readFileSync(new URL('../../content/audio/listen-prompts.csv', import.meta.url), 'utf8');
    const recorded = new Set(parseCsv(csv).map((row) => row.cue_id));
    expect([...new Set(allCues())].sort()).toEqual([...recorded].sort());
  });
});

describe('catalog coverage', () => {
  it('emphasizes the expression in every published example (R239)', () => {
    const missed = catalogRows()
      .filter((row) => row.example && !highlight(row.example, row.term))
      .map((row) => `${row.term}: ${row.example}`);
    expect(missed).toEqual([]);
  });

  // Decision 0092: the English on the front of a card is never the phone's voice, on any card or on the welcome.
  it('has a recording of the expression on the front of every card', () => {
    const recorded = new Set(expressionClips().map((c) => c.id));
    const missing = catalogRows().filter((r) => !recorded.has(r.id));
    expect(missing.map((r) => r.term)).toEqual([]);
  });

  it('ships the recording of the expression on the welcome card', () => {
    const welcome = readFileSync(new URL('../../apps/learner/src/screens/Welcome.svelte', import.meta.url), 'utf8');
    const expression = /const EXPRESSION = '(.+)';/.exec(welcome)?.[1];
    const card = catalogRows().find((r) => r.term === expression);
    const shipped = readFileSync(new URL('../../apps/learner/src/assets/welcome.mp3', import.meta.url));
    const sha256 = createHash('sha256').update(shipped).digest('hex');
    expect(sha256).toBe(expressionClips().find((c) => c.id === card?.id)?.sha256);
  });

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
