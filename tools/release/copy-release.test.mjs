// Production takes exactly the release staging serves (decision 0081): copied byte for byte, only what production
// lacks, every object checked against its digest, and nothing at all once staging serves another release.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { copyRelease, releaseObjects } from './copy-release.mjs';
import { publisher } from './publisher.mjs';

const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const TOKEN = 't'.repeat(40);

/**
 * A release as assemble-release.mjs lays it out: assets in its inventory, a preview image only its HTML names, and a
 * screenshot only its install manifest names
 */
function release() {
  const objects = new Map();
  const add = (name, ext, text) => {
    const bytes = Buffer.from(text);
    const key = `${name}.${sha(bytes).slice(0, 16)}.${ext}`;
    objects.set(key, bytes);
    return { key, bytes };
  };
  const script = add('assets/index', 'js', 'console.log(1)');
  const catalog = add('content/catalog', 'json', '{"cards":[]}');
  const audioIndex = add('content/audio-index', 'json', '{"clips":{}}');
  const preview = add('assets/link-preview', 'png', 'png bytes');
  const screenshot = add('assets/screenshot-study', 'png', 'screenshot bytes');
  const install = add(
    'assets/install',
    'webmanifest',
    JSON.stringify({ icons: [{ src: `/${preview.key}` }], screenshots: [{ src: `/${screenshot.key}` }] })
  );
  const asset = ({ key, bytes }) => ({
    url: `/${key}`,
    sha256: sha(bytes),
    bytes: bytes.length,
    kind: 'text',
    type: 'x',
    required: true
  });
  const manifest = {
    schema: 1,
    releaseId: '9072f32ccaf70758',
    assets: [asset(script), asset(catalog), asset(audioIndex)],
    content: { catalog: `/${catalog.key}`, audioIndex: `/${audioIndex.key}`, locales: {} }
  };
  const manifestBytes = Buffer.from(JSON.stringify(manifest));
  const manifestKey = `releases/manifest.${sha(manifestBytes).slice(0, 32)}.json`;
  objects.set(manifestKey, manifestBytes);
  const page =
    '<head><meta name="fluent-release-manifest" content="/MANIFEST"><script src="/SCRIPT"></script>' +
    '<link rel="manifest" href="/INSTALL" /><meta property="og:image" content="__FLUENT_ORIGIN__/PREVIEW" /></head>';
  const keys = { MANIFEST: manifestKey, SCRIPT: script.key, PREVIEW: preview.key, INSTALL: install.key };
  // nosemgrep: javascript.lang.security.audit.unknown-value-with-script-tag -- test page; keys are digests made here
  const html = Buffer.from(page.replace(/MANIFEST|SCRIPT|PREVIEW|INSTALL/g, (name) => keys[name]));
  const htmlKey = `html/learner.${sha(html).slice(0, 32)}.html`;
  objects.set(htmlKey, html);
  const clip = Buffer.from('mp3 bytes');
  objects.set(`audio/${sha(clip)}.mp3`, clip);
  return {
    objects,
    htmlKey,
    manifestKey,
    manifest,
    install: JSON.parse(install.bytes.toString()),
    clip: { key: `audio/${sha(clip)}.mp3`, sha256: sha(clip) }
  };
}

/** A site's publisher API over an in-memory bucket, recording what it was asked */
function fakeSite(base, objects, served = null) {
  const calls = [];
  const live = { generation: served ? 7 : 0, ...served };
  const fetch = async (url, init = {}) => {
    const path = url.slice(base.length);
    const method = init.method ?? 'GET';
    calls.push(`${method} ${path}`);
    const key = path.replace('/api/v1/publish/objects/', '');
    if (path === '/api/v1/publish/status') return Response.json(live);
    if (path === '/api/v1/publish/missing') {
      const asked = JSON.parse(init.body).objects;
      return Response.json({ missing: asked.filter((o) => !objects.has(o.key)).map((o) => o.key), conflicts: [] });
    }
    if (method === 'GET' && objects.has(key))
      return new Response(objects.get(key), { headers: { 'X-Content-SHA256': sha(objects.get(key)) } });
    if (method === 'PUT') {
      objects.set(key, Buffer.from(init.body));
      return Response.json({ stored: true }, { status: 201 });
    }
    if (path === '/api/v1/publish/commit') {
      const { htmlKey, manifestKey, note } = JSON.parse(init.body);
      live.generation += 1;
      live.htmlKey = htmlKey;
      live.manifestKey = manifestKey;
      live.note = note;
      return Response.json({ generation: live.generation, releaseId: '9072f32ccaf70758', unchanged: false });
    }
    // The entry point names its release's manifest; only that name matters here
    if (path === '/')
      return new Response(String(live.manifestKey), { headers: { 'X-Fluent-Publication': String(live.generation) } });
    return new Response('not found', { status: 404 });
  };
  return { api: publisher(base, TOKEN, { fetch }), calls, objects, live };
}

describe('the objects of a release', () => {
  it('are its HTML, its inventory, everything the inventory lists, what else the HTML names and what its install manifest names', () => {
    const r = release();
    const html = r.objects.get(r.htmlKey).toString();
    const keys = releaseObjects({
      htmlKey: r.htmlKey,
      html,
      manifestKey: r.manifestKey,
      manifestSha256: 'm',
      manifest: r.manifest,
      install: r.install
    });
    expect(keys.map((o) => o.key).sort()).toEqual([...r.objects.keys()].filter((k) => !k.startsWith('audio/')).sort());
    expect(keys.find((o) => o.key.startsWith('assets/link-preview')).sha256).toBeNull();
    expect(keys.find((o) => o.key.startsWith('assets/screenshot-study')).sha256).toBeNull();
  });
});

describe('copying the release staging serves to production', () => {
  const setup = (productionHas = []) => {
    const r = release();
    const staging = fakeSite('https://staging.example', r.objects, {
      htmlKey: r.htmlKey,
      manifestKey: r.manifestKey,
      releaseId: r.manifest.releaseId,
      note: 'What changed'
    });
    const production = fakeSite(
      'https://production.example',
      new Map(productionHas.map((key) => [key, r.objects.get(key)]))
    );
    return { r, staging, production };
  };

  it('copies every object production lacks, byte for byte, then makes it production with staging note', async () => {
    const { r, staging, production } = setup();
    const result = await copyRelease({
      from: staging.api,
      to: production.api,
      clips: [r.clip],
      expect: r.manifestKey,
      log: () => {}
    });
    expect(result).toEqual({ generation: 1, releaseId: '9072f32ccaf70758', manifestKey: r.manifestKey });
    expect([...production.objects.keys()].sort()).toEqual([...r.objects.keys()].sort());
    for (const [key, bytes] of r.objects) expect(production.objects.get(key).equals(bytes)).toBe(true);
    expect(production.live).toMatchObject({ htmlKey: r.htmlKey, manifestKey: r.manifestKey, note: 'What changed' });
  });

  it('downloads and uploads only what production lacks; a recording production has stays where it is', async () => {
    const { r, staging, production } = setup();
    production.objects.set(r.clip.key, r.objects.get(r.clip.key));
    await copyRelease({ from: staging.api, to: production.api, clips: [r.clip], expect: r.manifestKey, log: () => {} });
    expect(staging.calls).not.toContain(`GET /api/v1/publish/objects/${r.clip.key}`);
    expect(production.calls).not.toContain(`PUT /api/v1/publish/objects/${r.clip.key}`);
  });

  it('copies nothing once staging serves another release than the one that passed', async () => {
    const { r, staging, production } = setup();
    await expect(
      copyRelease({ from: staging.api, to: production.api, clips: [], expect: 'releases/manifest.other.json' })
    ).rejects.toThrow('no longer serves the release that passed');
    expect(production.calls).toEqual([]);
    expect(r).toBeDefined();
  });

  it('stops when staging hands over bytes that do not match their digest', async () => {
    const { r, staging, production } = setup();
    const script = [...r.objects.keys()].find((key) => key.startsWith('assets/index'));
    staging.objects.set(script, Buffer.from('tampered'));
    await expect(
      copyRelease({ from: staging.api, to: production.api, clips: [], expect: r.manifestKey, log: () => {} })
    ).rejects.toThrow();
    expect(production.live.generation).toBe(0);
  });
});
