/**
 * Learner entry point and release publication (docs/architecture/cache-offline-release-spec.md sections 7 and 8).
 *
 * The learner HTML is the only mutable release pointer. Each publication generation points at an
 * immutable HTML object in R2. Publishing uploads immutable objects first, verifies them, then commits
 * a new, strictly higher generation in one D1 statement. A rollback commits a newer generation that
 * points at older HTML, so clients never see the generation decrease.
 */
import { selectPreview } from '@fluent/shared/link-preview';
import { requestLanguage } from './request-language.ts';
import { LIMITS, validateManifest, type ReleaseManifest } from '@fluent/shared/release';
import type { PublicationView } from '@fluent/shared/api';
import type { Env } from './env.ts';
import { recordEvent } from './audit.ts';
import { hmac, safeEqual, sha256Hex } from './crypto.ts';
import { HttpError, fail, json, notModified, readJson, str } from './http.ts';
import { contentTypeFor } from './objects.ts';

export interface PublicationRow {
  generation: number;
  release_id: string;
  html_key: string;
  html_sha256: string;
  manifest_key: string;
  published_at: number;
  published_by: string;
  note: string | null;
}

const PLACEHOLDER = '__FLUENT_PUBLICATION__';
/** Link preview tags need absolute addresses; the release leaves the origin to the Worker (decision 0047) */
const ORIGIN_PLACEHOLDER = /__FLUENT_ORIGIN__/g;
const inAttribute = (text: string) => text.replace(/[&"'<>]/g, (c) => `&#${c.charCodeAt(0)};`);

const addressTags = new Map<string, string>();
/** A short digest of the site's address, for the learner page's ETag; the Worker keeps it for its lifetime */
async function addressTag(origin: string): Promise<string> {
  let tag = addressTags.get(origin);
  if (!tag) addressTags.set(origin, (tag = (await sha256Hex(origin)).slice(0, 8)));
  return tag;
}

/**
 * The address the site is known by (decision 0123), or null to use the one the page was asked on. Only a plain
 * https origin counts: anything else in the setting is ignored rather than written into the page.
 */
export function publicOrigin(env: Env): string | null {
  const text = (env.PUBLIC_ORIGIN ?? '').trim();
  if (!text) return null;
  try {
    const url = new URL(text);
    return url.protocol === 'https:' && url.origin === text.replace(/\/$/, '') ? url.origin : null;
  } catch {
    return null;
  }
}
export const OBJECT_KEY = /^(assets|content|releases|audio|html)\/[A-Za-z0-9][A-Za-z0-9._-]{0,180}$/;
let cached: { at: number; row: PublicationRow | null } | null = null;

export async function currentPublication(env: Env, fresh = false): Promise<PublicationRow | null> {
  const now = Date.now();
  if (!fresh && cached && now - cached.at < 2000) return cached.row;
  const row = await env.DB.prepare(
    `SELECT * FROM publications ORDER BY generation DESC LIMIT 1`
  ).first<PublicationRow>();
  cached = { at: now, row: row ?? null };
  return cached.row;
}

export async function serveLearnerHtml(request: Request, env: Env): Promise<Response> {
  const pub = await currentPublication(env);
  if (!pub) {
    return new Response(
      '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Fluent</title><p style="font:17px system-ui;padding:40px">Fluent is being prepared. Try again in a few minutes.</p>',
      {
        status: 503,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '120' }
      }
    );
  }
  // The page carries the site's address, so a copy cached before the address was set is not "not modified"
  const named = publicOrigin(env);
  const url = new URL(request.url);
  const language = requestLanguage(url.searchParams.get('lang'), request.headers.get('Accept-Language'));
  // A moved release still serves the full app on its original origin (0225).
  const moved =
    (url.origin === 'https://fluent.jfbaro.workers.dev' && named === 'https://fluent.barolab.dev') ||
    (url.origin === 'https://fluent-staging.jfbaro.workers.dev' && named === 'https://staging.fluent.barolab.dev');
  const etag = `"g${pub.generation}-${language}-${pub.html_sha256.slice(0, 16)}${named ? `-${await addressTag(named)}` : ''}${moved ? '-moved' : ''}"`;
  const headers = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-cache, max-age=0, must-revalidate',
    ETag: etag,
    'X-Fluent-Publication': String(pub.generation),
    Vary: 'Accept-Encoding, Accept-Language'
  };
  if (notModified(request, etag)) return new Response(null, { status: 304, headers });
  const obj = await env.OBJECTS.get(pub.html_key);
  if (!obj) return fail(503, 'PUBLICATION_MISSING', 'The current release is unavailable.');
  // The site's own address when it has one (decision 0123): an app installed from the old workers.dev address then
  // shares the new one. A request never picks it, so a forged Host header cannot name another site in a preview.
  const origin = inAttribute(named ?? url.origin);
  const html = selectPreview(await obj.text(), language)
    .replace(PLACEHOLDER, String(pub.generation))
    .replace('__FLUENT_MOVED__', moved ? origin : '')
    .replace(ORIGIN_PLACEHOLDER, () => origin);
  return new Response(request.method === 'HEAD' ? null : html, { status: 200, headers });
}

export async function requirePublisher(request: Request, env: Env): Promise<void> {
  const auth = request.headers.get('Authorization') ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!env.PUBLISH_TOKEN || token.length < 32) throw new HttpError(401, 'UNAUTHORIZED');
  // Compare MACs so timing does not depend on the secret.
  const [a, b] = await Promise.all([hmac(env.SESSION_PEPPER, token), hmac(env.SESSION_PEPPER, env.PUBLISH_TOKEN)]);
  if (!safeEqual(a, b)) throw new HttpError(401, 'UNAUTHORIZED');
}

/** POST /api/v1/publish/missing  { objects: [{ key, sha256 }] } -> { missing: [key], conflicts: [key] } */
export async function listMissing(request: Request, env: Env): Promise<Response> {
  await requirePublisher(request, env);
  const body = await readJson<{ objects?: { key: string; sha256: string }[] }>(request, 200_000);
  if (!Array.isArray(body.objects)) throw new HttpError(400, 'INVALID_REQUEST');
  // One R2 call per object: past the free plan's calls per request, the whole check would fail part way
  if (body.objects.length > LIMITS.maxObjectsPerCheck)
    throw new HttpError(400, 'TOO_MANY_OBJECTS', `At most ${LIMITS.maxObjectsPerCheck} objects per check.`);
  const missing: string[] = [];
  const conflicts: string[] = [];
  const queue = [...body.objects];
  const worker = async () => {
    for (let o = queue.shift(); o; o = queue.shift()) {
      if (!OBJECT_KEY.test(o.key)) throw new HttpError(400, 'INVALID_KEY', o.key);
      const head = await env.OBJECTS.head(o.key);
      if (!head) missing.push(o.key);
      else if (head.customMetadata?.sha256 !== o.sha256) conflicts.push(o.key);
    }
  };
  await Promise.all(Array.from({ length: 16 }, worker));
  return json({ missing, conflicts });
}

/** PUT /api/v1/publish/objects/<key>  with X-Content-SHA256. Never overwrites different bytes. */
export async function putObject(request: Request, env: Env, key: string): Promise<Response> {
  await requirePublisher(request, env);
  if (!OBJECT_KEY.test(key)) throw new HttpError(400, 'INVALID_KEY');
  const declared = request.headers.get('X-Content-SHA256') ?? '';
  if (!/^[0-9a-f]{64}$/.test(declared)) throw new HttpError(400, 'MISSING_DIGEST');
  const bytes = await request.arrayBuffer();
  const actual = await sha256Hex(bytes);
  if (actual !== declared) throw new HttpError(422, 'DIGEST_MISMATCH');
  const existing = await env.OBJECTS.head(key);
  if (existing) {
    if (existing.customMetadata?.sha256 === actual) return json({ key, stored: false, reason: 'exists' });
    throw new HttpError(409, 'IMMUTABLE_CONFLICT', `${key} already holds different bytes`);
  }
  await env.OBJECTS.put(key, bytes, {
    httpMetadata: { contentType: contentTypeFor(key) },
    customMetadata: { sha256: actual }
  });
  return json({ key, stored: true, bytes: bytes.byteLength }, 201);
}

async function verifyRelease(
  env: Env,
  htmlKey: string,
  manifestKey: string
): Promise<{ manifest: ReleaseManifest; htmlSha: string }> {
  const [html, manifestObj] = await Promise.all([env.OBJECTS.get(htmlKey), env.OBJECTS.get(manifestKey)]);
  if (!html || !manifestObj) throw new HttpError(409, 'RELEASE_INCOMPLETE', 'HTML or manifest object is missing.');
  const htmlText = await html.text();
  if (!htmlText.includes(PLACEHOLDER)) throw new HttpError(422, 'HTML_TEMPLATE_INVALID');
  if (!htmlText.includes(`content="/${manifestKey}"`)) throw new HttpError(422, 'HTML_MANIFEST_MISMATCH');
  const manifestBytes = await manifestObj.arrayBuffer();
  if (`releases/manifest.${(await sha256Hex(manifestBytes)).slice(0, 32)}.json` !== manifestKey)
    throw new HttpError(422, 'MANIFEST_DIGEST_MISMATCH');
  const manifest = validateManifest(JSON.parse(new TextDecoder().decode(manifestBytes)));
  const absent: string[] = [];
  const queue = manifest.assets.filter((a) => a.required).map((a) => a);
  await Promise.all(
    Array.from({ length: 12 }, async () => {
      for (let a = queue.shift(); a; a = queue.shift()) {
        const head = await env.OBJECTS.head(a.url.slice(1));
        if (!head || head.customMetadata?.sha256 !== a.sha256) absent.push(a.url);
      }
    })
  );
  if (absent.length)
    throw new HttpError(409, 'RELEASE_INCOMPLETE', `Missing or mismatched: ${absent.slice(0, 5).join(', ')}`);
  return { manifest, htmlSha: await sha256Hex(htmlText) };
}

async function commit(
  env: Env,
  row: Omit<PublicationRow, 'generation' | 'published_at'>,
  expected: number | null
): Promise<number> {
  const now = Date.now();
  // Serialized by D1: the generation is computed and inserted in one statement, guarded by the expected value.
  const result = await env.DB.prepare(
    `INSERT INTO publications (generation, release_id, html_key, html_sha256, manifest_key, published_at, published_by, note)
     SELECT COALESCE(MAX(generation), 0) + 1, ?, ?, ?, ?, ?, ?, ?
       FROM publications
     HAVING ?8 IS NULL OR COALESCE(MAX(generation), 0) = ?8
     RETURNING generation`
  )
    .bind(row.release_id, row.html_key, row.html_sha256, row.manifest_key, now, row.published_by, row.note, expected)
    .first<{ generation: number }>();
  if (!result)
    throw new HttpError(
      409,
      'GENERATION_CONFLICT',
      'Another publication happened first. Re-run to publish on top of it.'
    );
  await recordEvent(env, row.published_by, 'publish', {
    generation: result.generation,
    release: row.release_id,
    note: row.note
  });
  cached = null;
  return result.generation;
}

/** POST /api/v1/publish/commit { htmlKey, manifestKey, expectedGeneration?, note? } */
export async function commitRelease(request: Request, env: Env): Promise<Response> {
  await requirePublisher(request, env);
  const body = await readJson(request);
  const htmlKey = str(body.htmlKey, 200);
  const manifestKey = str(body.manifestKey, 200);
  if (!htmlKey || !manifestKey || !OBJECT_KEY.test(htmlKey) || !OBJECT_KEY.test(manifestKey))
    throw new HttpError(400, 'INVALID_REQUEST');
  const expected = typeof body.expectedGeneration === 'number' ? body.expectedGeneration : null;
  const { manifest, htmlSha } = await verifyRelease(env, htmlKey, manifestKey);
  const current = await currentPublication(env, true);
  if (current && current.html_sha256 === htmlSha) {
    return json({ generation: current.generation, releaseId: manifest.releaseId, unchanged: true });
  }
  const generation = await commit(
    env,
    {
      release_id: manifest.releaseId,
      html_key: htmlKey,
      html_sha256: htmlSha,
      manifest_key: manifestKey,
      published_by: 'publisher',
      note: str(body.note, 200)
    },
    expected
  );
  return json({ generation, releaseId: manifest.releaseId, unchanged: false }, 201);
}

/** GET /api/v1/publish/status: the live generation and the release it serves, which production copies (0081) */
export async function publicationStatus(request: Request, env: Env): Promise<Response> {
  await requirePublisher(request, env);
  const pub = await currentPublication(env, true);
  return json({
    generation: pub?.generation ?? 0,
    releaseId: pub?.release_id ?? null,
    htmlKey: pub?.html_key ?? null,
    manifestKey: pub?.manifest_key ?? null,
    note: pub?.note ?? null
  });
}

/**
 * GET /api/v1/publish/objects/<key>: one stored object with the digest it was stored with, for the copy of staging's
 * release to production (decision 0081). One R2 read.
 */
export async function readObject(request: Request, env: Env, key: string): Promise<Response> {
  await requirePublisher(request, env);
  if (!OBJECT_KEY.test(key)) throw new HttpError(400, 'INVALID_KEY');
  const object = await env.OBJECTS.get(key);
  if (!object) throw new HttpError(404, 'NOT_FOUND', `${key} is not stored here`);
  return new Response(object.body, {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(object.size),
      'X-Content-SHA256': object.customMetadata?.sha256 ?? '',
      'Cache-Control': 'no-store'
    }
  });
}

export async function listPublications(env: Env): Promise<PublicationView[]> {
  const { results } = await env.DB.prepare(
    `SELECT * FROM publications ORDER BY generation DESC LIMIT 50`
  ).all<PublicationRow>();
  const top = results[0]?.generation;
  return results.map((r) => ({
    generation: r.generation,
    releaseId: r.release_id,
    htmlSha256: r.html_sha256,
    manifestKey: r.manifest_key,
    publishedAt: r.published_at,
    publishedBy: r.published_by,
    note: r.note,
    current: r.generation === top
  }));
}

/** Admin rollback: republish an earlier generation's HTML as a new, higher generation. */
export async function republish(env: Env, generation: number, actor: string): Promise<number> {
  const row = await env.DB.prepare(`SELECT * FROM publications WHERE generation = ?`)
    .bind(generation)
    .first<PublicationRow>();
  if (!row) throw new HttpError(404, 'NOT_FOUND');
  await verifyRelease(env, row.html_key, row.manifest_key);
  const current = await currentPublication(env, true);
  return commit(
    env,
    {
      release_id: row.release_id,
      html_key: row.html_key,
      html_sha256: row.html_sha256,
      manifest_key: row.manifest_key,
      published_by: actor,
      note: `Republished generation ${generation}`
    },
    current?.generation ?? 0
  );
}
