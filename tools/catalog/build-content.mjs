#!/usr/bin/env node
/**
 * Builds the immutable, content-addressed text shards from the master catalog.
 *
 *   content/catalog/catalog.csv  ->  build/content/catalog.<sha>.json
 *                                              build/content/pt-BR.<sha>.json, es, fr
 *   content/audio/audio-manifest.json      ->  build/content/audio-index.<sha>.json
 *   content/audio/listen-manifest.json     ->  build/content/listen-<voice>-<locale>.<sha>.json (optional)
 *
 * FLUENT_CATALOG reads another catalog (tools/catalog/catalog-file.mjs), and FLUENT_AUDIO_MANIFESTS both audio
 * manifests from another folder (tools/audio/audio-folders.mjs).
 *
 * Output names use the first 32 hex characters of the SHA-256 of the exact bytes; the full digest
 * is recorded in build/content/content-index.json for the release manifest.
 * Serialization is canonical (stable key order, no whitespace) so identical input gives identical URLs.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { typeset } from '../../packages/shared/src/typeset.ts';
import { compareCards, normalize } from '../../packages/shared/src/library-order.ts';
import { audioFolders } from '../audio/audio-folders.mjs';
import { catalogFile } from './catalog-file.mjs';
import { parseCsv } from './csv.mjs';
import { highlight } from './highlight.mjs';
import { ROOT } from '../local-files.mjs';

const CATALOG = catalogFile(ROOT);
const { studyManifest: AUDIO_MANIFEST, listenManifest: LISTEN_MANIFEST } = audioFolders(ROOT);
/** The same lists as LISTEN_LOCALES and VOICE_ID in packages/shared/src/release.ts; a test keeps them equal */
export const LISTEN_LOCALES = ['en', 'pt-BR', 'es', 'fr'];
export const VOICE_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const CUE_ID = /^[a-z]+\.[A-Za-z0-9]+$/;
const OUT = join(ROOT, 'build/content');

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

/**
 * The optional difficulty column, named `difficulty` or `dificuldade`, grades how hard an expression is. New cards come
 * at the learner's level (decision 0082). Its values are read without case or accents: basic, medium, difficult and
 * very difficult, as catalog v10 has them, or the Portuguese and earlier English names (decision 0070).
 */
const DIFFICULTY_COLUMNS = ['difficulty', 'dificuldade'];
const DIFFICULTY_LEVELS = {
  basic: 1,
  basico: 1,
  medium: 2,
  medio: 2,
  difficult: 3,
  hard: 3,
  dificil: 3,
  'very difficult': 4,
  'very hard': 4,
  'muito dificil': 4
};
const plain = (s) => clean(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** A row's difficulty: 1 to 4, 0 when it has none, undefined when its value is not one of the levels */
function difficultyOf(row) {
  const column = Object.keys(row).find((c) => DIFFICULTY_COLUMNS.includes(plain(c)));
  const value = column ? plain(row[column]) : '';
  return value ? DIFFICULTY_LEVELS[value] : 0;
}

/**
 * The optional `editorial_track` column: the topic of each card, in the order of TOPICS in
 * packages/shared/src/catalog.ts (general, operations, legal). Empty is general.
 */
export const EDITORIAL_TRACKS = ['general_professional', 'specialized_industry', 'specialized_business_legal'];

/** A row's topic: its index in EDITORIAL_TRACKS, -1 when its value is not one of them */
function topicOf(row) {
  const value = clean(row.editorial_track).toLowerCase();
  return value ? EDITORIAL_TRACKS.indexOf(value) : 0;
}

/** Tiers read as everyday rather than C1/C2 core */
const EVERYDAY_TIERS = new Set(['everyday_p2', 'basic_optional']);

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const clean = (s) => (s ?? '').replace(/\s+/g, ' ').trim();
const display = (s) => typeset(clean(s));

export function buildContent({
  catalogPath = CATALOG,
  audioManifestPath = AUDIO_MANIFEST,
  listenManifestPath = LISTEN_MANIFEST,
  outDir = OUT
} = {}) {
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
    if (difficultyOf(r) === undefined) {
      problems.push(`line ${line}: difficulty must be ${Object.keys(DIFFICULTY_LEVELS).join(', ')} or empty`);
    }
    if (topicOf(r) < 0) problems.push(`line ${line}: editorial_track must be ${EDITORIAL_TRACKS.join(', ')} or empty`);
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
      t: display(r.term),
      m: display(r.meaning_en),
      x: display(r.example),
      c: categories.indexOf(clean(r.category)),
      p: Number(r.priority) || 9,
      r: EVERYDAY_TIERS.has(clean(r.anki_tier)) ? 2 : 1
    };
    // Match the final text. Changing three dots to one ellipsis can move both ends.
    const parts = highlight(card.x, card.t);
    if (!parts) throw new Error(`No emphasis for ${card.i}: ${card.t}`);
    card.h = [parts.before.length, parts.before.length + parts.match.length];
    if (normalize(card.t) !== card.t.toLowerCase() || normalize(card.m) !== card.m.toLowerCase()) card.fold = 1;
    const note = display(r.note);
    if (note) card.n = note;
    const ipa = clean(r.ipa_us);
    if (ipa) card.u = ipa;
    const difficulty = difficultyOf(r);
    if (difficulty) card.d = difficulty;
    const topic = topicOf(r);
    if (topic) card.k = topic;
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

  // The same ordered IDs give every language the same positions, even when only one text changes.
  const order = sha256(ordered.map((r) => r.id).join('\n'));
  const library = cards.map((_, index) => index).sort((a, b) => compareCards(cards[a], cards[b]));
  emit('catalog', 'text', { schema: 1, order, categories, cards, library });

  const localeColumns = { 'pt-BR': 'pt', es: 'es', fr: 'fr' };
  for (const [locale, suffix] of Object.entries(localeColumns)) {
    const entries = ordered.map((r) => [display(r[`meaning_${suffix}`]), display(r[`example_${suffix}`])]);
    emit(locale, 'text', { schema: 2, locale, order, entries });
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
  emit('audio-index', 'index', { schema: 1, accent: 'us', clips: sortedClips, ...(audioClips ? { packs: 1 } : {}) });

  // Listen indexes: one optional shard per language of one voice. Missing recordings never block a release.
  let listen = null;
  if (existsSync(listenManifestPath)) {
    const built = listenShards(JSON.parse(readFileSync(listenManifestPath, 'utf8')), ids);
    listen = { voice: built.voice, locales: {} };
    for (const shard of built.shards) {
      const name = `listen-${built.voice}-${shard.locale}`;
      emit(name, 'index', shard);
      listen.locales[shard.locale] = name;
    }
  }

  const index = { schema: 1, cards: cards.length, audioClips, audioBytes, listen, shards };
  writeFileSync(join(outDir, 'content-index.json'), JSON.stringify(index, null, 2));
  return index;
}

const clipRef = (sha256, bytes) => [`/audio/${sha256}.mp3`, sha256, bytes];

/**
 * Validates content/audio/listen-manifest.json (written by tools/audio/generate_audio.py master) and splits it into
 * one index per language: that language's narration prompts and its card meanings. Clips of retired cards are left
 * out; anything malformed stops the build, because a wrong digest would only fail later on a phone.
 */
export function listenShards(manifest, catalogIds) {
  if (manifest?.schema !== 1) throw new Error('listen manifest: unsupported schema');
  if (typeof manifest.voice !== 'string' || !VOICE_ID.test(manifest.voice))
    throw new Error(`listen manifest: bad voice ${manifest.voice}`);
  const byLocale = Object.fromEntries(
    LISTEN_LOCALES.map((locale) => [locale, { schema: 1, voice: manifest.voice, locale, prompts: {}, meanings: {} }])
  );
  const checkClip = (what, entry) => {
    if (!/^[0-9a-f]{64}$/.test(entry.sha256)) throw new Error(`listen manifest: bad digest for ${what}`);
    if (!Number.isInteger(entry.bytes) || entry.bytes <= 0) throw new Error(`listen manifest: bad size for ${what}`);
  };
  for (const p of manifest.prompts ?? []) {
    const what = `${p.cue} ${p.locale}`;
    if (!CUE_ID.test(p.cue ?? '')) throw new Error(`listen manifest: bad cue ${p.cue}`);
    if (!LISTEN_LOCALES.includes(p.locale)) throw new Error(`listen manifest: bad locale ${p.locale}`);
    checkClip(what, p);
    if (byLocale[p.locale].prompts[p.cue]) throw new Error(`listen manifest: duplicate ${what}`);
    byLocale[p.locale].prompts[p.cue] = clipRef(p.sha256, p.bytes);
  }
  for (const c of manifest.clips ?? []) {
    const what = `${c.id} ${c.slot} ${c.lang}`;
    if (c.slot !== 'meaning' || !LISTEN_LOCALES.includes(c.lang) || c.lang === 'en')
      throw new Error(`listen manifest: unexpected clip ${what}`);
    checkClip(what, c);
    if (!catalogIds.has(c.id)) continue; // clip for a retired card
    if (byLocale[c.lang].meanings[c.id]) throw new Error(`listen manifest: duplicate ${what}`);
    byLocale[c.lang].meanings[c.id] = clipRef(c.sha256, c.bytes);
  }
  const sorted = (o) =>
    Object.fromEntries(
      Object.keys(o)
        .sort()
        .map((k) => [k, o[k]])
    );
  const shards = LISTEN_LOCALES.map((l) => byLocale[l])
    .filter((s) => Object.keys(s.prompts).length || Object.keys(s.meanings).length)
    .map((s) => ({ ...s, prompts: sorted(s.prompts), meanings: sorted(s.meanings) }));
  return { voice: manifest.voice, shards };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const index = buildContent();
  const total = index.shards.reduce((n, s) => n + s.bytes, 0);
  console.log(
    `content: ${index.cards} cards, ${index.shards.length} shards, ${(total / 1024).toFixed(0)} KiB text, ${index.audioClips} audio clips${index.listen ? `, Listen in ${Object.keys(index.listen.locales).join(', ')}` : ''}`
  );
}
