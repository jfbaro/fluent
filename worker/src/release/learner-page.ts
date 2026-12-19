/**
 * The learner page: the one mutable address of a release (docs/architecture/cache-offline-release-spec.md, 3.1).
 *
 * Every phone asks for it at launch to learn whether a newer release exists, so it is the most frequent request the
 * Worker answers. The page is the same for everyone who shares a language and an address, so Cloudflare's Workers
 * Cache keeps one copy of each variant at the edge (decision 0306). The browser still revalidates it every time with
 * its ETag. A publication purges the copies by their Cache-Tag at once, so a new release is never held back.
 *
 *   phone ──GET /──▶ serveLearnerPage (runs every time: variant, ETag check, 304 or 200)
 *                        └──fetch──▶ LearnerPage entrypoint, behind Workers Cache: a hit skips D1 and R2
 *   commit ──▶ forgetLearnerPage ──POST──▶ LearnerPage: purge the tag now, and again five seconds later
 *
 * The cache key is the entrypoint, its path and query, and the Worker version. Host and request headers are not in
 * it, so the language, the address the page names and the moved notice travel in the query, never in a header.
 */
import { selectPreview } from '@fluent/shared/link-preview';
import type { InterfaceLanguage } from '@fluent/shared/api';
import type { Env } from '../env.ts';
import { sha256Hex } from '../crypto.ts';
import { REVALIDATE, fail, json, notModified, NO_STORE } from '../http.ts';
import { requestLanguage } from '../sign-in/request-language.ts';

/** Written into the release's HTML template by the builder; the Worker swaps in the generation */
export const PUBLICATION_PLACEHOLDER = '__FLUENT_PUBLICATION__';
/** Link preview tags need absolute addresses; the release leaves the origin to the Worker (decision 0047) */
const ORIGIN_PLACEHOLDER = /__FLUENT_ORIGIN__/g;
const MOVED_PLACEHOLDER = '__FLUENT_MOVED__';

/**
 * How long the edge keeps a variant when nothing purges it. A purge normally ends it at a publication; this bounds
 * the wait if a purge is refused, and the publisher's check that the site serves the new generation reports it.
 */
const EDGE_TTL_S = 86_400;
/** The tag every cached variant carries, and the one a publication purges */
const PAGE_TAG = 'learner-page';
/**
 * A miss that read the old pointer just before a commit can store its copy just after the first purge. Each Worker
 * instance keeps the pointer for 2 seconds (publication.ts), so a second purge after 5 seconds removes that copy.
 */
const PURGE_AGAIN_MS = 5_000;
/** The entrypoint's own address. It is reached only through ctx.exports, never routed from outside. */
const PAGE_URL = 'https://learner-page.internal/__fluent/page';

/** The ExecutionContext fields this module uses; tests and local tools may pass less */
export type PageContext = Partial<Pick<ExecutionContext, 'waitUntil' | 'cache'>> & {
  readonly exports?: { readonly LearnerPage?: Fetcher };
};

export interface PublicationPointer {
  generation: number;
  html_key: string;
  html_sha256: string;
}

/** One cacheable form of the page. Everything that changes its bytes is here, and so in the cache key. */
interface PageVariant {
  language: InterfaceLanguage;
  /** The address the page names in its link preview and share links */
  origin: string;
  /** Whether `origin` is the site's own address (PUBLIC_ORIGIN) rather than the one the page was asked on */
  named: boolean;
  /** Asked on an old workers.dev address whose site has moved (decision 0225) */
  moved: boolean;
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

function variantOf(request: Request, env: Env): PageVariant {
  const url = new URL(request.url);
  const named = publicOrigin(env);
  return {
    language: requestLanguage(url.searchParams.get('lang'), request.headers.get('Accept-Language')),
    origin: named ?? url.origin,
    named: named !== null,
    // A moved release still serves the full app on its original origin (0225).
    moved:
      (url.origin === 'https://fluent.jfbaro.workers.dev' && named === 'https://fluent.barolab.dev') ||
      (url.origin === 'https://fluent-staging.jfbaro.workers.dev' && named === 'https://staging.fluent.barolab.dev')
  };
}

/** The entrypoint's request for a variant. The query is the cache key, so its order never changes. */
function variantRequest(variant: PageVariant): Request {
  const query = new URLSearchParams({
    lang: variant.language,
    origin: variant.origin,
    named: variant.named ? '1' : '0',
    moved: variant.moved ? '1' : '0'
  });
  return new Request(`${PAGE_URL}?${query}`);
}

/** Reads a variant back. Only the gateway calls the entrypoint, but nothing it receives is trusted. */
function variantFrom(request: Request): PageVariant | null {
  const query = new URL(request.url).searchParams;
  let origin: string;
  try {
    origin = new URL(query.get('origin') ?? '').origin;
  } catch {
    return null;
  }
  if (!/^https?:$/.test(new URL(origin).protocol)) return null;
  return {
    language: requestLanguage(query.get('lang'), null),
    origin,
    named: query.get('named') === '1',
    moved: query.get('moved') === '1'
  };
}

const addressTags = new Map<string, string>();
/** A short digest of the site's address, for the page's ETag; the Worker keeps it for its lifetime */
async function addressTag(origin: string): Promise<string> {
  let tag = addressTags.get(origin);
  if (!tag) addressTags.set(origin, (tag = (await sha256Hex(origin)).slice(0, 8)));
  return tag;
}

const inAttribute = (text: string) => text.replace(/[&"'<>]/g, (c) => `&#${c.charCodeAt(0)};`);

/** The page names the site's address, so a copy cached before the address was set is not "not modified" */
async function etagOf(pointer: PublicationPointer, variant: PageVariant): Promise<string> {
  const address = variant.named ? `-${await addressTag(variant.origin)}` : '';
  return `"g${pointer.generation}-${variant.language}-${pointer.html_sha256.slice(0, 16)}${address}${variant.moved ? '-moved' : ''}"`;
}

function preparing(): Response {
  return new Response(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Fluent</title><p style="font:17px system-ui;padding:40px">Fluent is being prepared. Try again in a few minutes.</p>',
    {
      status: 503,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': NO_STORE, 'Retry-After': '120' }
    }
  );
}

/**
 * Renders one variant from the current publication. With `conditional`, a matching ETag answers 304 before the R2
 * read; the edge entrypoint never passes one, because the edge must hold the whole page.
 */
async function renderPage(
  pointer: PublicationPointer | null,
  env: Env,
  variant: PageVariant,
  conditional?: Request
): Promise<Response> {
  if (!pointer) return preparing();
  const etag = await etagOf(pointer, variant);
  const headers = {
    'Content-Type': 'text/html; charset=utf-8',
    ETag: etag,
    'X-Fluent-Publication': String(pointer.generation)
  };
  if (conditional && notModified(conditional, etag)) return new Response(null, { status: 304, headers });
  const template = await env.OBJECTS.get(pointer.html_key);
  if (!template) return fail(503, 'PUBLICATION_MISSING', 'The current release is unavailable.');
  // The site's own address when it has one (decision 0123): an app installed from the old workers.dev address then
  // shares the new one. A request never picks it, so a forged Host header cannot name another site in a preview.
  const origin = inAttribute(variant.origin);
  const html = selectPreview(await template.text(), variant.language)
    .replace(PUBLICATION_PLACEHOLDER, String(pointer.generation))
    .replace(MOVED_PLACEHOLDER, variant.moved ? origin : '')
    .replace(ORIGIN_PLACEHOLDER, () => origin);
  return new Response(html, { status: 200, headers });
}

/**
 * The learner page for a phone or a link preview, at `/` and every learner route. A copy from the edge entrypoint
 * when the Worker has one; the page rendered here otherwise (unit tests, and any runtime without loopback exports).
 */
export async function serveLearnerPage(
  request: Request,
  env: Env,
  read: (env: Env) => Promise<PublicationPointer | null>,
  ctx?: PageContext
): Promise<Response> {
  const variant = variantOf(request, env);
  const edge = ctx?.exports?.LearnerPage;
  const page = edge
    ? await edge.fetch(variantRequest(variant))
    : await renderPage(await read(env), env, variant, request);
  if (page.status !== 200 && page.status !== 304) return page;
  const etag = page.headers.get('ETag') ?? '';
  const headers = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': REVALIDATE,
    ETag: etag,
    'X-Fluent-Publication': page.headers.get('X-Fluent-Publication') ?? '',
    Vary: 'Accept-Encoding, Accept-Language'
  };
  const bodiless = page.status === 304 || notModified(request, etag) ? 304 : request.method === 'HEAD' ? 200 : 0;
  if (bodiless) {
    page.body?.cancel().catch(() => undefined);
    return new Response(null, { status: bodiless, headers });
  }
  return new Response(page.body, { status: 200, headers });
}

/**
 * Drops every edge copy of the page after a publication: at once, and again after PURGE_AGAIN_MS. Resolves to
 * 'purged', 'failed' (the publisher's serving check then decides) or 'not-cached' (no edge copy can exist).
 */
export async function forgetLearnerPage(ctx?: PageContext): Promise<'purged' | 'failed' | 'not-cached'> {
  const edge = ctx?.exports?.LearnerPage;
  if (!edge) return 'not-cached';
  const purge = async () => {
    const reply = await edge.fetch(new Request(PAGE_URL, { method: 'POST' }));
    return ((await reply.json()) as { result: 'purged' | 'failed' | 'not-cached' }).result;
  };
  const result = await purge().catch(() => 'failed' as const);
  ctx.waitUntil?.(new Promise((resolve) => setTimeout(resolve, PURGE_AGAIN_MS)).then(purge).catch(() => undefined));
  return result;
}

/**
 * The edge entrypoint, exported from index.ts as `LearnerPage`. Workers Cache sits in front of its GET; a POST is
 * never cached and purges. A runtime with no purge (local development) gets copies marked no-store, so nothing is
 * ever cached that a publication could not remove.
 */
export function learnerPageEntrypoint(read: (env: Env) => Promise<PublicationPointer | null>): {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response>;
} {
  return {
    async fetch(request, env, ctx) {
      const cache = ctx.cache;
      if (request.method === 'POST') {
        if (!cache) return json({ result: 'not-cached' });
        const purged = await cache.purge({ tags: [PAGE_TAG] }).catch(() => null);
        if (!purged?.success) console.error('learner page purge failed', JSON.stringify(purged?.errors ?? null));
        return json({ result: purged?.success ? 'purged' : 'failed' });
      }
      const variant = variantFrom(request);
      if (!variant) return fail(400, 'INVALID_REQUEST');
      const page = await renderPage(await read(env), env, variant);
      if (page.status !== 200) return page;
      const out = new Response(page.body, page);
      if (cache) {
        out.headers.set('Cache-Control', `public, max-age=${EDGE_TTL_S}`);
        out.headers.set('Cache-Tag', PAGE_TAG);
      } else out.headers.set('Cache-Control', NO_STORE);
      return out;
    }
  };
}
