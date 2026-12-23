#!/usr/bin/env node
/**
 * Assembles one learner release from the Vite output and the content shards:
 *  - copies icons and screenshots and writes the install manifest under content-addressed names (screenshots,
 *    decision 0091, are for Android's install sheet; phones never download them for the app),
 *  - adds the preview images and tags (link-preview.mjs). Phones never download those images,
 *  - adds the iPhone launch images with their media queries (decision 0087); read by iOS when Fluent is added to
 *    the Home Screen, never downloaded by the app,
 *  - writes the release inventory (releases/manifest.<sha>.json) listing every object with its SHA-256,
 *  - writes the HTML template (html/learner.<sha>.html) that points at that inventory,
 *  - lays out every immutable object under build/release/objects/<key> for publishing,
 *  - sets the scripts' private source maps aside under build/release/maps/ (decision 0484), outside the inventory,
 *  - copies the admin build into the Worker static assets under /admin,
 *  - writes the privacy policy there, one file per language (decision 0584).
 * The publication generation is assigned by the Worker when the release is committed.
 */
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { writeObject, ROOT } from '../local-files.mjs';
import { INSTALL_SCREENSHOTS, INSTALL_SCREENSHOT_SIZE } from '../design/install-screenshots.mjs';
import { LAUNCH_SCREENS, LAUNCH_THEMES, launchFile, launchMedia } from '../design/launch-screens.mjs';
import { previewBlock } from '../../packages/shared/src/link-preview.ts';
import { LOCAL_DATA_SCHEMA, sourceMapKey } from '../../packages/shared/src/release.ts';
import { INTERFACE_LANGUAGES } from '../../packages/shared/src/api.ts';
import { privacyHtml } from '../../worker/src/privacy-policy.ts';
import { LINK_PREVIEWS, ROBOTS_TXT, linkPreviewTags } from './link-preview.mjs';
import { checkLaunch } from './learner-scripts.mjs';

const LEARNER = join(ROOT, 'build/learner');
const CONTENT = join(ROOT, 'build/content');
const ADMIN = join(ROOT, 'build/admin');
const ICONS = join(ROOT, 'apps/learner/src/assets/icons');
const LAUNCH = join(ROOT, 'apps/learner/src/assets/launch');
const SCREENSHOTS = join(ROOT, 'apps/learner/src/assets/install');
const OUT = join(ROOT, 'build/release');
const OBJECTS = join(OUT, 'objects');
const WORKER_ASSETS = join(ROOT, 'build/worker-assets');

const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const TYPES = {
  js: 'text/javascript',
  css: 'text/css',
  json: 'application/json',
  webmanifest: 'application/manifest+json',
  svg: 'image/svg+xml',
  png: 'image/png',
  woff2: 'font/woff2',
  mp3: 'audio/mpeg'
};
const KIND = {
  js: 'script',
  css: 'style',
  json: 'text',
  webmanifest: 'manifest',
  svg: 'image',
  png: 'image',
  woff2: 'font',
  mp3: 'audio'
};
const ext = (f) => f.slice(f.lastIndexOf('.') + 1);

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OBJECTS, { recursive: true });

const assets = [];
const objects = [];
/** Publishes bytes under key; the inventory (what a phone downloads) lists them unless forPhones is false */
function addObject(key, bytes, { required = true, kind, forPhones = true } = {}) {
  const digest = sha(bytes);
  const target = join(OBJECTS, key);
  mkdirSync(dirname(target), { recursive: true });
  writeObject(target, bytes);
  objects.push({ key, sha256: digest, bytes: bytes.length });
  const url = `/${key}`;
  if (forPhones && !key.startsWith('html/') && !key.startsWith('releases/')) {
    assets.push({
      url,
      sha256: digest,
      bytes: bytes.length,
      kind: kind ?? KIND[ext(key)] ?? 'text',
      type: TYPES[ext(key)] ?? 'application/octet-stream',
      required
    });
  }
  return { url, digest };
}

// 1. Vite learner output (index.html is the template, everything else is hashed already)
if (!existsSync(join(LEARNER, 'index.html'))) throw new Error('build/learner is missing: run npm run build:learner');
checkLaunch(JSON.parse(readFileSync(join(LEARNER, '.vite/manifest.json'), 'utf8')));
// A script's source map stays out of the inventory: phones never download it and the Worker never serves it
// (decision 0484). It is published beside the release under maps/, for Admin › Health's stacks.
const maps = [];
mkdirSync(join(OUT, 'maps'), { recursive: true });
for (const file of walk(join(LEARNER, 'assets'))) {
  if (file.endsWith('.map')) {
    const script = basename(file).slice(0, -'.map'.length);
    if (!script.endsWith('.js') || !existsSync(join(dirname(file), script))) continue;
    const bytes = readFileSync(file);
    const key = sourceMapKey(script);
    writeObject(join(OUT, key), bytes);
    maps.push({ key, sha256: sha(bytes), bytes: bytes.length });
    continue;
  }
  addObject(relative(LEARNER, file).split('\\').join('/'), readFileSync(file));
}

// 2. Icons, install manifest and link preview image, content-addressed
const addFile = (path, options) => {
  const bytes = readFileSync(path);
  const name = basename(path);
  const [base, e] = [name.slice(0, name.lastIndexOf('.')), ext(name)];
  return addObject(`assets/${base}.${sha(bytes).slice(0, 16)}.${e}`, bytes, options).url;
};
const icon = (name) => addFile(join(ICONS, name));
const icons = {
  svg: icon('icon.svg'),
  i192: icon('icon-192.png'),
  i512: icon('icon-512.png'),
  maskable: icon('icon-maskable-512.png'),
  touch: icon('apple-touch-icon-180.png')
};
// Shown by Android's larger install sheet (decision 0091), never downloaded by the app
const { width: shotWidth, height: shotHeight } = INSTALL_SCREENSHOT_SIZE;
const screenshots = INSTALL_SCREENSHOTS.map(({ file, label }) => ({
  src: addFile(join(SCREENSHOTS, file), { forPhones: false }),
  sizes: `${shotWidth}x${shotHeight}`,
  type: 'image/png',
  form_factor: 'narrow',
  label
}));
const install = {
  id: '/',
  name: 'Fluent',
  short_name: 'Fluent',
  description: LINK_PREVIEWS.en.description,
  start_url: '/',
  scope: '/',
  display: 'standalone',
  orientation: 'portrait',
  background_color: '#eef0f5',
  theme_color: '#eef0f5',
  lang: 'en',
  categories: ['education'],
  screenshots,
  icons: [
    { src: icons.i192, sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: icons.i512, sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: icons.maskable, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    { src: icons.svg, sizes: 'any', type: 'image/svg+xml', purpose: 'any' }
  ]
};
const installBytes = Buffer.from(JSON.stringify(install));
const installUrl = addObject(`assets/install.${sha(installBytes).slice(0, 16)}.webmanifest`, installBytes).url;
// Read by link previews on other services, never by the app, so phones do not download it (decision 0047).
const previews = Object.entries(LINK_PREVIEWS).map(([language, preview]) => {
  const url = addFile(join(ROOT, preview.image.source), { forPhones: false });
  return previewBlock(language, linkPreviewTags(language, url));
});
// What an iPhone shows while Fluent opens from the Home Screen (decision 0087); iOS keeps its own copy.
const launchImages = LAUNCH_SCREENS.flatMap((screen) =>
  Object.keys(LAUNCH_THEMES).map((theme) => ({
    href: addFile(join(LAUNCH, launchFile(screen, theme)), { forPhones: false }),
    media: launchMedia(screen, theme)
  }))
);

// 3. Content shards (text is required offline; the audio index is required, clips are optional; Listen's indexes
//    are optional and load only when Listen opens)
const contentIndex = JSON.parse(readFileSync(join(CONTENT, 'content-index.json'), 'utf8'));
// The link titles promise more than 3,000 words and expressions (0211).
if (!(contentIndex.cards > 3000)) throw new Error('Review the catalog count in the share titles before publishing');
const content = { locales: {} };
const listenNames = new Map(Object.entries(contentIndex.listen?.locales ?? {}).map(([locale, name]) => [name, locale]));
if (contentIndex.listen) content.listen = { voice: contentIndex.listen.voice, locales: {} };
for (const s of contentIndex.shards) {
  const listenLocale = listenNames.get(s.name);
  const { url } = addObject(`content/${s.file}`, readFileSync(join(CONTENT, s.file)), {
    kind: s.kind,
    required: !listenLocale
  });
  if (s.name === 'catalog') content.catalog = url;
  else if (s.name === 'audio-index') content.audioIndex = url;
  else if (listenLocale) content.listen.locales[listenLocale] = url;
  else content.locales[s.name] = url;
}

// 4. Release inventory
assets.sort((a, b) => a.url.localeCompare(b.url));
const releaseId = sha(assets.map((a) => `${a.url}\n${a.sha256}`).join('\n')).slice(0, 16);
const requiredBytes = assets.filter((a) => a.required).reduce((n, a) => n + a.bytes, 0);
const manifest = {
  schema: 1,
  releaseId,
  builtAt: new Date().toISOString(),
  minWorkerProtocol: 1,
  localDataSchema: LOCAL_DATA_SCHEMA,
  apiContract: 1,
  assets,
  content,
  stats: {
    cards: contentIndex.cards,
    audioClips: contentIndex.audioClips,
    audioBytes: contentIndex.audioBytes,
    requiredBytes
  }
};
// builtAt would change the digest on every build; drop it so identical inputs produce identical releases.
delete manifest.builtAt;
const manifestBytes = Buffer.from(JSON.stringify(manifest));
const manifestSha = sha(manifestBytes);
const manifestKey = `releases/manifest.${manifestSha.slice(0, 32)}.json`;
addObject(manifestKey, manifestBytes);

// 5. HTML template with the publication placeholder kept for the Worker
const link = (rel, href, { type, media } = {}) =>
  // nosemgrep: javascript.lang.security.html-in-template-string -- build-time, content-addressed paths we made
  `<link rel="${rel}"${media ? ` media="${media}"` : ''} href="${href}"${type ? ` type="${type}"` : ''} />`;
const headLinks = [
  link('manifest', installUrl),
  link('icon', icons.svg, { type: 'image/svg+xml' }),
  link('apple-touch-icon', icons.touch),
  ...launchImages.map(({ href, media }) => link('apple-touch-startup-image', href, { media }))
];
let html = readFileSync(join(LEARNER, 'index.html'), 'utf8');
html = html
  .replace('__FLUENT_RELEASE_MANIFEST_SHA256__', manifestSha)
  .replace('__FLUENT_RELEASE_MANIFEST__', `/${manifestKey}`)
  .replace('</head>', () => [...headLinks, ...previews].map((tag) => `  ${tag}\n  `).join('') + '</head>');
if (!html.includes('__FLUENT_PUBLICATION__')) throw new Error('HTML template lost its publication placeholder');
const htmlBytes = Buffer.from(html);
const htmlKey = `html/learner.${sha(htmlBytes).slice(0, 32)}.html`;
addObject(htmlKey, htmlBytes);

writeFileSync(
  join(OUT, 'release.json'),
  JSON.stringify({ releaseId, htmlKey, manifestKey, manifestSha, requiredBytes, objects, maps }, null, 2)
);

// 6. Worker static assets: stable service worker (built separately) and the admin app under /admin
// Update tests publish only the learner. Touching these files restarts their local Worker (0299).
if (!process.argv.includes('--learner-only')) {
  mkdirSync(WORKER_ASSETS, { recursive: true });
  if (existsSync(ADMIN)) {
    rmSync(join(WORKER_ASSETS, 'admin'), { recursive: true, force: true });
    cpSync(ADMIN, join(WORKER_ASSETS, 'admin'), { recursive: true });
  }
  writeFileSync(join(WORKER_ASSETS, 'robots.txt'), ROBOTS_TXT);
  mkdirSync(join(WORKER_ASSETS, 'privacy'), { recursive: true });
  for (const language of INTERFACE_LANGUAGES)
    writeFileSync(join(WORKER_ASSETS, 'privacy', `${language}.html`), privacyHtml(language));
  writeFileSync(join(WORKER_ASSETS, '.assetsignore'), '');
}

const kb = (n) => `${(n / 1024).toFixed(0)} KiB`;
const entryJs = assets.filter((a) => a.kind === 'script' || a.kind === 'style').reduce((n, a) => n + a.bytes, 0);
console.log(
  `release ${releaseId}: ${assets.length} assets, required ${kb(requiredBytes)} (code and styles ${kb(entryJs)}), manifest ${basename(manifestKey)}`
);
