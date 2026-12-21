/**
 * Production takes exactly the release staging serves (decision 0081): its HTML, its inventory, every object they
 * name, every recording the audio manifests name and the library packs, copied from staging's bucket byte for byte,
 * each checked against its digest on the way. Nothing is rebuilt, because two computers can build different bytes from one commit (the Mac
 * and GitHub's Linux did on 13 December 2026). Only what production lacks is downloaded and uploaded.
 */
import { sourceMapKey, validateManifest } from '../../packages/shared/src/release.ts';
import { createHash } from 'node:crypto';
import { packsOf } from './clips.mjs';

/** Object references in the learner HTML: its head links and the absolute addresses of its link preview tags */
const KEY_IN_HTML =
  /(?:href|src|content)="(?:__FLUENT_ORIGIN__)?\/((?:assets|content|releases|audio)\/[A-Za-z0-9][\w.-]*)"/g;

/** The install manifest the learner HTML links, which names the icons and screenshots Android installs with */
const INSTALL_IN_HTML = /<link rel="manifest" href="(?:__FLUENT_ORIGIN__)?\/(assets\/[A-Za-z0-9][\w.-]*\.webmanifest)"/;
/** An object the install manifest names */
const KEY_IN_INSTALL = /^\/(assets\/[A-Za-z0-9][\w.-]*)$/;

/** The digest part of a content-addressed name: learner.<32 hex>.html, manifest.<32 hex>.json, icon.<16 hex>.png */
const NAMED_DIGEST = /\.([0-9a-f]{16,64})\.[a-z0-9]+$/;

/**
 * The objects one release consists of, besides recordings: the HTML, the inventory, everything the inventory lists,
 * anything else the HTML names (the link preview image and the iPhone launch images, which phones never download) and
 * whatever its install manifest names (the screenshots of Android's install sheet, decision 0091). Digests are known
 * for the first three kinds; the copy reads the others' from staging.
 * @param {{ htmlKey: string, html: string, manifestKey: string, manifestSha256: string, manifest: { assets: { url: string, sha256: string }[] },
 *   install?: { icons?: { src?: string }[], screenshots?: { src?: string }[] } | null }} release
 * @returns {{ key: string, sha256: string | null }[]}
 */
export function releaseObjects({ htmlKey, html, manifestKey, manifestSha256, manifest, install = null }) {
  const objects = new Map([
    [htmlKey, null],
    [manifestKey, manifestSha256]
  ]);
  for (const asset of manifest.assets) objects.set(asset.url.slice(1), asset.sha256);
  for (const [, key] of html.matchAll(KEY_IN_HTML)) if (!objects.has(key)) objects.set(key, null);
  for (const { src } of [...(install?.icons ?? []), ...(install?.screenshots ?? [])]) {
    const key = KEY_IN_INSTALL.exec(src ?? '')?.[1];
    if (key && !objects.has(key)) objects.set(key, null);
  }
  return [...objects].map(([key, sha256]) => ({ key, sha256 }));
}

/** Refuses an object whose name carries a digest its bytes do not have */
function checkName(key, sha256) {
  const named = NAMED_DIGEST.exec(key)?.[1];
  if (named && !sha256.startsWith(named)) throw new Error(`${key} does not hold the bytes its name promises`);
}

/**
 * Copies the release staging serves now to production and makes it production's live generation. Stops if staging
 * no longer serves the release `expect` names (the one that passed its check there).
 * @param {{ from: ReturnType<import('./publisher.mjs').publisher>, to: ReturnType<import('./publisher.mjs').publisher>,
 *   clips: { key: string, sha256: string }[], expect: string, note?: string | null, log?: (line: string) => void }} copy
 * @returns {Promise<{ generation: number, releaseId: string, manifestKey: string }>}
 */
export async function copyRelease({ from, to, clips, expect, note, log = console.log }) {
  const served = await from.status();
  if (!served.htmlKey || served.manifestKey !== expect)
    throw new Error(`${from.base} no longer serves the release that passed its check: deploy to staging again.`);
  // The release's own few objects are read first and kept; recordings are read only when production lacks them, and
  // never kept, so a large copy does not fill memory.
  const kept = new Map();
  const download = async (key) => {
    const object = kept.get(key) ?? (await from.object(key));
    checkName(key, object.sha256);
    return object;
  };
  const keep = async (key) => {
    if (!kept.has(key)) kept.set(key, await download(key));
    return kept.get(key);
  };
  const html = (await keep(served.htmlKey)).bytes.toString('utf8');
  const manifestObject = await keep(served.manifestKey);
  const manifest = validateManifest(JSON.parse(manifestObject.bytes.toString('utf8')));
  const installKey = INSTALL_IN_HTML.exec(html)?.[1];
  const install = installKey ? JSON.parse((await keep(installKey)).bytes.toString('utf8')) : null;

  const objects = [];
  for (const object of releaseObjects({
    htmlKey: served.htmlKey,
    html,
    manifestKey: served.manifestKey,
    manifestSha256: manifestObject.sha256,
    manifest,
    install
  }))
    objects.push({ key: object.key, sha256: object.sha256 ?? (await keep(object.key)).sha256 });
  objects.push(...clips.map(({ key, sha256 }) => ({ key, sha256 })));

  const missing = await to.missing(objects);
  const todo = objects.filter((o) => missing.has(o.key));
  log(`release ${manifest.releaseId} from ${from.base}: ${objects.length} objects, ${todo.length} to copy`);
  await to.upload(todo, async (o) => (await download(o.key)).bytes, log);

  // Library packs (decision 0351): a pack's name fixes its contents, so production asks which it lacks by name and
  // checks every recording inside a copy against its own digest. A pack staging lacks stays out: phones then fetch
  // its recordings one by one.
  const index = manifest.content.audioIndex;
  const packs = index ? await packsOf(JSON.parse((await keep(index.slice(1))).bytes.toString('utf8'))) : [];
  const lacking = await to.missing(packs.map((p) => ({ key: p.url.slice(1), sha256: null })));
  let packsCopied = 0;
  for (const pack of packs.filter((p) => lacking.has(p.url.slice(1)))) {
    const key = pack.url.slice(1);
    const stored = await from.object(key).catch((error) => {
      if (error.status === 404) return null;
      throw error;
    });
    if (!stored) continue;
    checkPack(pack, stored.bytes);
    await to.upload([{ key, sha256: stored.sha256 }], () => stored.bytes);
    packsCopied++;
  }
  if (packs.length)
    log(`library packs: ${packs.length}, ${packsCopied} copied, ${lacking.size - packsCopied} not on staging`);

  // Private source maps of the release's scripts (decision 0484), asked for by name like the packs: production keeps
  // a map it has, and one staging lacks stays out (Health then shows those places in the minified script).
  const maps = manifest.assets
    .filter((a) => a.url.endsWith('.js'))
    .map((a) => sourceMapKey(a.url.slice(a.url.lastIndexOf('/') + 1)));
  let mapsCopied = 0;
  for (const key of await to.missing(maps.map((key) => ({ key, sha256: null })))) {
    const stored = await from.object(key).catch((error) => {
      if (error.status === 404) return null;
      throw error;
    });
    if (!stored) continue;
    await to.upload([{ key, sha256: stored.sha256 }], () => stored.bytes);
    mapsCopied++;
  }
  if (maps.length) log(`source maps: ${maps.length}, ${mapsCopied} copied`);

  const status = await to.status();
  const result = await to.commit({
    htmlKey: served.htmlKey,
    manifestKey: served.manifestKey,
    expectedGeneration: status.generation,
    note: note ?? served.note ?? null
  });
  log(
    result.unchanged
      ? `unchanged: generation ${result.generation} already serves this release`
      : `published generation ${result.generation} (release ${result.releaseId})`
  );
  await to.serves(result.generation, served.manifestKey);
  log(`verified ${to.base}/ serves generation ${result.generation}`);
  return { generation: result.generation, releaseId: manifest.releaseId, manifestKey: served.manifestKey };
}

/** Stops unless every recording in a library pack's bytes is the one its name promises (decision 0351) */
function checkPack(pack, bytes) {
  if (bytes.length !== pack.bytes) throw new Error(`${pack.url} has ${bytes.length} bytes, not ${pack.bytes}`);
  for (const clip of pack.clips) {
    const part = bytes.subarray(clip.offset, clip.offset + clip.bytes);
    if (createHash('sha256').update(part).digest('hex') !== clip.sha256)
      throw new Error(`${pack.url} holds other bytes for ${clip.sha256}`);
  }
}
