#!/usr/bin/env node
/**
 * Writes the fixture recordings the browser tests publish (npm run dev -- --audio-fixtures): a few short tones in the
 * production format (mono MP3, 64 kbps, 24 kHz), an audio-manifest.json for twelve catalog cards and a
 * listen-manifest.json with Listen's narration in English, Portuguese and Spanish. French is left out on purpose, as
 * it is in production until January, and so is one card's Portuguese meaning: the tests cover both gaps.
 *
 *   node tools/audio/fixture-recordings.mjs      (needs ffmpeg; the output is committed in tests/fixtures/audio)
 *
 * Every clip of a kind shares one file, so the whole set is five small objects.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { allCues } from '../../apps/learner/src/lib/listen/listen-script.ts';
import { catalogFile, fixtureCatalogEnv } from '../catalog/catalog-file.mjs';
import { parseCsv } from '../catalog/csv.mjs';
import { audioFolders, fixtureEnv } from './audio-folders.mjs';
import { ROOT } from '../local-files.mjs';

const folders = audioFolders(ROOT, fixtureEnv(ROOT));
const VOICE = 'fixture-tones';
const FORMAT = 'mp3 mono 64 kbps 24 kHz';
/** Keep the list long enough for two-digit positions, with one compound for the large text check (R326). */
const CARD_COUNT = 12;

/** A soft sine tone; each kind of clip has its own pitch and length, so a person can tell them apart */
const TONES = {
  term: { hz: 440, seconds: 0.5 },
  meaning: { hz: 330, seconds: 0.8 },
  example: { hz: 550, seconds: 0.9 },
  localMeaning: { hz: 392, seconds: 0.7 },
  prompt: { hz: 660, seconds: 0.6 }
};

function tone({ hz, seconds }) {
  const tmp = join(folders.clips, 'tone.mp3');
  const fade = Math.min(0.05, seconds / 4);
  execFileSync('ffmpeg', [
    ...['-hide_banner', '-loglevel', 'error', '-y'],
    ...['-f', 'lavfi', '-i', `sine=frequency=${hz}:sample_rate=24000:duration=${seconds}`],
    ...['-af', `volume=0.3,afade=t=in:d=${fade},afade=t=out:st=${seconds - fade}:d=${fade}`],
    ...['-ac', '1', '-ar', '24000', '-c:a', 'libmp3lame', '-b:a', '64k', '-write_xing', '1'],
    ...['-map_metadata', '-1', '-id3v2_version', '0', tmp]
  ]);
  const bytes = readFileSync(tmp);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  renameSync(tmp, join(folders.clips, `${sha256}.mp3`));
  return { sha256, bytes: bytes.length };
}

const catalog = parseCsv(readFileSync(catalogFile(ROOT, fixtureCatalogEnv(ROOT, {})), 'utf8'));
const compound = catalog.find((card) => card.term === 'cutting-edge');
if (!compound) throw new Error('Choose a catalog compound for R326 before regenerating test recordings.');
const cards = [compound, ...catalog.filter((card) => card !== compound).slice(1 - CARD_COUNT)];

rmSync(folders.clips, { recursive: true, force: true });
mkdirSync(folders.clips, { recursive: true });
const files = Object.fromEntries(Object.entries(TONES).map(([kind, spec]) => [kind, tone(spec)]));

const sortById = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

const studyClips = cards
  .flatMap((c) =>
    ['term', 'meaning', 'example'].map((slot) => ({ id: c.id, slot, ...files[slot], text: `${c.term} (${slot})` }))
  )
  .sort(sortById);
writeFileSync(
  folders.studyManifest,
  `${JSON.stringify({ schema: 1, voice: VOICE, accent: 'us', format: FORMAT, clips: studyClips }, null, 2)}\n`
);

// The first card (in id order) has no Portuguese meaning: Listen leaves it out and says so.
const withoutPortuguese = [...cards].sort(sortById)[0].id;
const listenClips = cards
  .flatMap((c) => ['pt-BR', 'es'].map((lang) => ({ id: c.id, slot: 'meaning', lang })))
  .filter((c) => !(c.id === withoutPortuguese && c.lang === 'pt-BR'))
  .map((c) => ({ ...c, ...files.localMeaning, text: `${c.id} (${c.lang})` }))
  .sort((a, b) => sortById(a, b) || (a.lang < b.lang ? -1 : 1));
const prompts = allCues()
  .sort()
  .flatMap((cue) => ['en', 'es', 'pt-BR'].map((locale) => ({ cue, locale, ...files.prompt, text: cue })));
writeFileSync(
  folders.listenManifest,
  `${JSON.stringify({ schema: 1, voice: VOICE, format: FORMAT, clips: listenClips, prompts }, null, 2)}\n`
);
console.log(
  `fixtures: ${cards.length} cards, ${listenClips.length} Listen meanings, ${prompts.length} prompts, ${Object.keys(files).length} files`
);
