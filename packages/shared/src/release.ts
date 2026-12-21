/**
 * Release inventory contract shared by the build, the Worker and the learner service worker.
 * See docs/architecture/cache-offline-release-spec.md sections 4 and 7.
 */

export const RELEASE_SCHEMA = 1;
export const WORKER_PROTOCOL = 1;
// New libraries and the record format stay at 1. Renaming the old mine store requires version 2 (0220).
export const LOCAL_DATA_SCHEMA = { readMin: 1, readMax: 2, write: 1 } as const;
export const API_CONTRACT = 1;

export type AssetKind = 'script' | 'style' | 'font' | 'image' | 'manifest' | 'text' | 'audio' | 'index';

export interface AssetEntry {
  /** Canonical same-origin URL, for example /assets/app-3f2a....js */
  url: string;
  /** Full lowercase hex SHA-256 of the decoded bytes */
  sha256: string;
  bytes: number;
  kind: AssetKind;
  /** Expected MIME type without parameters */
  type: string;
  required: boolean;
}

export interface ReleaseManifest {
  schema: typeof RELEASE_SCHEMA;
  releaseId: string;
  builtAt: string;
  minWorkerProtocol: number;
  localDataSchema: { readMin: number; readMax: number; write: number };
  apiContract: number;
  /** Every required and optional asset except audio clips, which live in the audio index */
  assets: AssetEntry[];
  content: {
    catalog: string;
    locales: Record<LocaleCode, string>;
    audioIndex: string;
    /** Listen's optional per-language indexes for one voice; absent until Listen recordings are published */
    listen?: ListenContent;
  };
  stats: { cards: number; audioClips: number; audioBytes: number; requiredBytes: number };
}

export type LocaleCode = 'pt-BR' | 'es' | 'fr';
export const TRANSLATION_LOCALES: LocaleCode[] = ['pt-BR', 'es', 'fr'];

/** A language Listen narrates in or reads meanings in: the four interface languages */
export type ListenLocale = 'en' | LocaleCode;
export const LISTEN_LOCALES: ListenLocale[] = ['en', 'pt-BR', 'es', 'fr'];

/** A recorded voice, named in file names and indexes so another voice can be added beside it (google-charon) */
export const VOICE_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

export interface ListenContent {
  voice: string;
  /** Listen index shard of each language that has recordings (ListenIndexShard in catalog.ts) */
  locales: Partial<Record<ListenLocale, string>>;
}

export const LIMITS = {
  maxManifestBytes: 2_000_000,
  maxAssets: 500,
  maxAssetBytes: 25_000_000,
  maxRequiredBytes: 60_000_000,
  /**
   * Objects in one "which are missing?" check while publishing. Each is one R2 call: Workers Free allows 1,000 calls
   * to Cloudflare services in one request (R25) and 10 ms of CPU, which 500 went over (Cloudflare error 1102, R87).
   * tools/release/batches.mjs sends batches this size.
   */
  maxObjectsPerCheck: 100
} as const;

/**
 * Where the private source map of a learner script is kept (decision 0484): `maps/<script>.map` beside the release's
 * objects. The Worker never serves it to phones; only Admin reads it, to show a fault's stack as source code.
 */
export const SOURCE_MAP_SCRIPT = /^[A-Za-z0-9][\w.-]{0,80}\.js$/;
export const sourceMapKey = (script: string) => `maps/${script}.map`;

export function isHex64(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
}

/** Validates the shape and bounds of a manifest before any of its contents are trusted. */
export function validateManifest(value: unknown): ReleaseManifest {
  const m = value as ReleaseManifest;
  if (!m || typeof m !== 'object') throw new Error('manifest: not an object');
  if (m.schema !== RELEASE_SCHEMA) throw new Error('manifest: unsupported schema');
  if (typeof m.releaseId !== 'string' || !/^[0-9a-f]{12,64}$/.test(m.releaseId))
    throw new Error('manifest: bad releaseId');
  if (!Array.isArray(m.assets) || m.assets.length > LIMITS.maxAssets) throw new Error('manifest: bad assets');
  const seen = new Map<string, string>();
  let required = 0;
  for (const a of m.assets) {
    if (typeof a.url !== 'string' || !a.url.startsWith('/') || a.url.includes('..') || a.url.includes('?'))
      throw new Error(`manifest: bad url ${a.url}`);
    if (!isHex64(a.sha256)) throw new Error(`manifest: bad digest for ${a.url}`);
    if (!Number.isInteger(a.bytes) || a.bytes < 0 || a.bytes > LIMITS.maxAssetBytes)
      throw new Error(`manifest: bad size for ${a.url}`);
    const prior = seen.get(a.url);
    if (prior && prior !== a.sha256) throw new Error(`manifest: conflicting metadata for ${a.url}`);
    seen.set(a.url, a.sha256);
    if (a.required) required += a.bytes;
  }
  if (required > LIMITS.maxRequiredBytes) throw new Error('manifest: required bytes exceed limit');
  const urls = new Set(m.assets.map((a) => a.url));
  const listen = m.content?.listen;
  if (listen !== undefined) {
    if (
      !listen ||
      typeof listen.voice !== 'string' ||
      !VOICE_ID.test(listen.voice) ||
      typeof listen.locales !== 'object'
    )
      throw new Error('manifest: bad listen content');
    for (const key of Object.keys(listen.locales))
      if (!LISTEN_LOCALES.includes(key as ListenLocale)) throw new Error(`manifest: bad listen locale ${key}`);
  }
  for (const url of [
    m.content?.catalog,
    m.content?.audioIndex,
    ...Object.values(m.content?.locales ?? {}),
    ...Object.values(listen?.locales ?? {})
  ]) {
    if (!url || !urls.has(url)) throw new Error(`manifest: content ${url} not in assets`);
  }
  return m;
}
