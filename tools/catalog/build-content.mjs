#!/usr/bin/env node
/**
 * Builds the immutable, content-addressed text shards from the master catalog.
 *
 *   content/catalog/candidates-v8.1.0.csv  ->  build/content/catalog.<sha>.json
 *                                              build/content/pt-BR.<sha>.json, es, fr
 *   content/audio/audio-manifest.json      ->  build/content/audio-index.<sha>.json
 *
 * Output names use the first 32 hex characters of the SHA-256 of the exact bytes; the full digest
 * is recorded in build/content/content-index.json for the release manifest.
 * Serialization is canonical (stable key order, no whitespace) so identical input gives identical URLs.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv } from './csv.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const CATALOG = join(root, 'content/catalog/candidates-v8.1.0.csv');
const AUDIO_MANIFEST = join(root, 'content/audio/audio-manifest.json');
const OUT = join(root, 'build/content');

const REQUIRED_COLUMNS = [
  'id',
  'term',
  'meaning_en',
  'meaning_pt',
  'meaning_es',
  'meaning_fr',
  'example',
  'example_pt',
  'example_es',
  'example_fr',
  'category',
  'priority',
  'anki_tier',
  'note',
  'ipa_us'
];

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const clean = (s) => (s ?? '').replace(/\s+/g, ' ').trim();

export function buildContent({ catalogPath = CATALOG, audioManifestPath = AUDIO_MANIFEST, outDir = OUT } = {}) {
  const rows = parseCsv(readFileSync(catalogPath, 'utf8'));
  if (rows.length === 0) throw new Error('catalog is empty');
  for (const col of REQUIRED_COLUMNS) {
    if (!(col in rows[0])) throw new Error(`catalog is missing column ${col}`);
  }

  const ids = new Set();
  const terms = new Set();
  const problems = [];
  rows.forEach((r, n) => {
    const line = n + 2;
    if (!/^en-[0-9a-f]{16}$/.test(r.id)) problems.push(`line ${line}: bad id ${r.id}`);
    if (ids.has(r.id)) problems.push(`line ${line}: duplicate id ${r.id}`);
    ids.add(r.id);
    const key = clean(r.term).toLowerCase();
    if (terms.has(key)) problems.push(`line ${line}: duplicate term ${r.term}`);
    terms.add(key);
    for (const c of [
      'term',
      'meaning_en',
      'example',
      'meaning_pt',
      'example_pt',
      'meaning_es',
      'example_es',
      'meaning_fr',
      'example_fr'
    ]) {
      if (!clean(r[c])) problems.push(`line ${line}: empty ${c}`);
    }
  });
  if (problems.length) throw new Error(`catalog validation failed:\n${problems.slice(0, 20).join('\n')}`);

  // Editorial priority order: priority, then core tier, then original row order (stable).
  const ordered = rows
    .map((r, index) => ({ r, index }))
    .sort((a, b) => Number(a.r.priority) - Number(b.r.priority) || a.index - b.index)
    .map(({ r }) => r);

  const categories = [...new Set(ordered.map((r) => clean(r.category)))].sort();
  const cards = ordered.map((r) => {
    const card = {
      i: r.id,
      t: clean(r.term),
      m: clean(r.meaning_en),
      x: clean(r.example),
      c: categories.indexOf(clean(r.category)),
      p: Number(r.priority) || 9,
      r: r.anki_tier === 'everyday_p2' ? 2 : 1
    };
    const note = clean(r.note);
    if (note) card.n = note;
    const ipa = clean(r.ipa_us);
    if (ipa) card.u = ipa;
    return card;
  });

  const shards = [];
  const emit = (name, kind, value) => {
    const bytes = Buffer.from(JSON.stringify(value), 'utf8');
    const digest = sha256(bytes);
    const file = `${name}.${digest.slice(0, 32)}.json`;
    writeFileSync(join(outDir, file), bytes);
    shards.push({ name, kind, file, url: `/content/${file}`, sha256: digest, bytes: bytes.length });
  };

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  emit('catalog', 'text', { schema: 1, categories, cards });

  const localeColumns = { 'pt-BR': 'pt', es: 'es', fr: 'fr' };
  for (const [locale, suffix] of Object.entries(localeColumns)) {
    const entries = {};
    for (const r of ordered) entries[r.id] = [clean(r[`meaning_${suffix}`]), clean(r[`example_${suffix}`])];
    emit(locale, 'text', { schema: 1, locale, entries });
  }

  // Audio index: optional clips produced by tools/audio. Missing audio never blocks a release.
  const clips = {};
  let audioClips = 0;
  let audioBytes = 0;
  if (existsSync(audioManifestPath)) {
    const audio = JSON.parse(readFileSync(audioManifestPath, 'utf8'));
    if (audio.schema !== 1) throw new Error('audio manifest: unsupported schema');
    const slotKey = { term: 't', meaning: 'm', example: 'x' };
    for (const clip of audio.clips) {
      if (!ids.has(clip.id)) continue; // clip for a retired card
      if (!/^[0-9a-f]{64}$/.test(clip.sha256)) throw new Error(`audio manifest: bad digest for ${clip.id}`);
      const key = slotKey[clip.slot];
      if (!key) throw new Error(`audio manifest: bad slot ${clip.slot}`);
      clips[clip.id] ??= {};
      clips[clip.id][key] = [`/audio/${clip.sha256}.mp3`, clip.sha256, clip.bytes];
      audioClips += 1;
      audioBytes += clip.bytes;
    }
  }
  const sortedClips = Object.fromEntries(
    Object.keys(clips)
      .sort()
      .map((k) => [k, clips[k]])
  );
  emit('audio-index', 'index', { schema: 1, accent: 'us', clips: sortedClips });

  const index = { schema: 1, cards: cards.length, audioClips, audioBytes, shards };
  writeFileSync(join(outDir, 'content-index.json'), JSON.stringify(index, null, 2));
  return index;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const index = buildContent();
  const total = index.shards.reduce((n, s) => n + s.bytes, 0);
  console.log(
    `content: ${index.cards} cards, ${index.shards.length} shards, ${(total / 1024).toFixed(0)} KiB text, ${index.audioClips} audio clips`
  );
}
