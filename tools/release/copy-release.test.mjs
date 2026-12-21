// Production takes exactly the release staging serves (decision 0081): copied byte for byte, only what production
// lacks, every object checked against its digest, and nothing at all once staging serves another release.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { packsOf } from './clips.mjs';
import { copyRelease, releaseObjects } from './copy-release.mjs';
import { publisher } from './publisher.mjs';

const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const TOKEN = 't'.repeat(40);

/**
 * A release as assemble-release.mjs lays it out: assets in its inventory, a preview image only its HTML names, and a
 * screenshot only its install manifest names
 */
function release({ packs = false } = {}) {
  const objects = new Map();
  const clip = Buffer.from('mp3 bytes');
  const other = Buffer.from('more mp3 bytes');
  const clipKey = (bytes) => `audio/${sha(bytes)}.mp3`;
  const ref = (bytes) => [`/${clipKey(bytes)}`, sha(bytes), bytes.length];
  const add = (name, ext, text) => {
    const bytes = Buffer.from(text);
    const key = `${name}.${sha(bytes).slice(0, 16)}.${ext}`;
    objects.set(key, bytes);
    return { key, bytes };
  };
  const script = add('assets/index', 'js', 'console.log(1)');
  const catalog = add('content/catalog', 'json', '{"cards":[]}');
  const audioIndex = add(
    'content/audio-index',
    'json',
    packs ? JSON.stringify({ clips: { c1: { t: ref(clip), m: ref(other) } }, packs: 1 }) : '{"clips":{}}'
  );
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
  objects.set(clipKey(clip), clip);
  if (packs) objects.set(clipKey(other), other);
  return {
    objects,
    htmlKey,
    manifestKey,
    manifest,
    install: JSON.parse(install.bytes.toString()),
    clip: { key: clipKey(clip), sha256: sha(clip) },
    clips: [clip, other].map((bytes) => ({ key: clipKey(bytes), sha256: sha(bytes) })),
    index: packs ? { clips: { c1: { t: ref(clip), m: ref(other) } }, packs: 1 } : null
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
  const setup = (productionHas = [], options = {}) => {
    const r = release(options);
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

  describe('private source maps (decision 0484)', () => {
    const mapOf = (r) => {
      const script = [...r.objects.keys()].find((key) => key.startsWith('assets/index'));
      return `maps/${script.slice('assets/'.length)}.map`;
    };

    it('copies the map of each script production lacks, and keeps one production already has', async () => {
      const { r, staging, production } = setup();
      const key = mapOf(r);
      staging.objects.set(key, Buffer.from('{"version":3,"mappings":"AAAA"}'));
      await copyRelease({ from: staging.api, to: production.api, clips: [], expect: r.manifestKey, log: () => {} });
      expect(production.objects.get(key)).toEqual(staging.objects.get(key));

      const again = setup();
      again.staging.objects.set(key, Buffer.from('{"version":3,"mappings":"AACA"}'));
      again.production.objects.set(key, Buffer.from('{"version":3,"mappings":"AAAA"}'));
      await copyRelease({
        from: again.staging.api,
        to: again.production.api,
        clips: [],
        expect: again.r.manifestKey,
        log: () => {}
      });
      expect(again.staging.calls).not.toContain(`GET /api/v1/publish/objects/${key}`);
      expect(again.production.objects.get(key).toString()).toContain('AAAA');
    });

    it('publishes the release when staging has no map for a script', async () => {
      const { r, staging, production } = setup();
      await copyRelease({ from: staging.api, to: production.api, clips: [], expect: r.manifestKey, log: () => {} });
      expect(production.live.generation).toBe(1);
      expect(production.objects.has(mapOf(r))).toBe(false);
    });
  });

  describe('library packs (decision 0351)', () => {
    /** Staging's packs for the release, stored as the publisher builds them: the clips in pack order */
    const withPacks = async (
      bytesOf = (pack, r) => Buffer.concat(pack.clips.map((c) => r.objects.get(`audio/${c.sha256}.mp3`)))
    ) => {
      const setupped = setup([], { packs: true });
      const packs = await packsOf(setupped.r.index);
      for (const pack of packs) setupped.staging.objects.set(pack.url.slice(1), bytesOf(pack, setupped.r));
      return { ...setupped, packs };
    };

    it('copies the packs production lacks after checking every recording inside them', async () => {
      const { r, staging, production, packs } = await withPacks();
      expect(packs.length).toBeGreaterThan(0);
      await copyRelease({
        from: staging.api,
        to: production.api,
        clips: r.clips,
        expect: r.manifestKey,
        log: () => {}
      });
      for (const pack of packs)
        expect(production.objects.get(pack.url.slice(1))).toEqual(staging.objects.get(pack.url.slice(1)));
    });

    it('leaves out a pack staging lacks: phones fetch its recordings one by one', async () => {
      const { r, staging, production, packs } = await withPacks();
      for (const pack of packs) staging.objects.delete(pack.url.slice(1));
      await copyRelease({
        from: staging.api,
        to: production.api,
        clips: r.clips,
        expect: r.manifestKey,
        log: () => {}
      });
      expect(production.live.generation).toBe(1);
      for (const pack of packs) expect(production.objects.has(pack.url.slice(1))).toBe(false);
    });

    it('stops when a pack holds other bytes than its name promises', async () => {
      const { r, staging, production } = await withPacks((pack) => Buffer.alloc(pack.bytes, 1));
      await expect(
        copyRelease({ from: staging.api, to: production.api, clips: r.clips, expect: r.manifestKey, log: () => {} })
      ).rejects.toThrow('holds other bytes');
      expect(production.live.generation).toBe(0);
    });
  });
});
