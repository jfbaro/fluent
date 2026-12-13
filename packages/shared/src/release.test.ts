import { describe, expect, it } from 'vitest';
import { validateManifest } from './release.ts';

const sha = 'a'.repeat(64);
const base = () => ({
  schema: 1,
  releaseId: 'abcdef123456',
  minWorkerProtocol: 1,
  localDataSchema: { readMin: 1, readMax: 1, write: 1 },
  apiContract: 1,
  assets: [
    { url: '/content/catalog.x.json', sha256: sha, bytes: 10, kind: 'text', type: 'application/json', required: true },
    {
      url: '/content/audio-index.x.json',
      sha256: sha,
      bytes: 10,
      kind: 'index',
      type: 'application/json',
      required: true
    },
    { url: '/content/pt-BR.x.json', sha256: sha, bytes: 10, kind: 'text', type: 'application/json', required: true }
  ],
  content: {
    catalog: '/content/catalog.x.json',
    audioIndex: '/content/audio-index.x.json',
    locales: { 'pt-BR': '/content/pt-BR.x.json' }
  },
  stats: { cards: 1, audioClips: 0, audioBytes: 0, requiredBytes: 30 }
});

describe('validateManifest', () => {
  it('accepts a well-formed inventory', () => {
    expect(validateManifest(base()).releaseId).toBe('abcdef123456');
  });
  it('rejects bad digests, traversal, query strings and conflicting metadata', () => {
    const bad = (mutate: (m: ReturnType<typeof base>) => void) => {
      const m = base();
      mutate(m);
      return () => validateManifest(m);
    };
    expect(bad((m) => (m.assets[0]!.sha256 = 'nothex'))).toThrow(/digest/);
    expect(bad((m) => (m.assets[0]!.url = '/assets/../x'))).toThrow(/url/);
    expect(bad((m) => (m.assets[0]!.url = '/assets/x.js?v=2'))).toThrow(/url/);
    expect(bad((m) => m.assets.push({ ...m.assets[0]!, sha256: 'b'.repeat(64) }))).toThrow(/conflicting/);
    expect(bad((m) => (m.content.catalog = '/content/missing.json'))).toThrow(/not in assets/);
  });
});

describe('Listen content in the manifest', () => {
  const withListen = (listen: unknown) => {
    const m = base() as ReturnType<typeof base> & { content: { listen?: unknown } };
    m.assets.push({
      url: '/content/listen-google-charon-en.x.json',
      sha256: sha,
      bytes: 10,
      kind: 'index',
      type: 'application/json',
      required: false
    });
    m.content.listen = listen;
    return () => validateManifest(m);
  };
  it('accepts optional per-language indexes of one voice, and a release without any', () => {
    expect(
      withListen({ voice: 'google-charon', locales: { en: '/content/listen-google-charon-en.x.json' } })
    ).not.toThrow();
    expect(withListen(undefined)).not.toThrow();
  });
  it('rejects a bad voice, an unknown language or an index that is not in the assets', () => {
    const en = '/content/listen-google-charon-en.x.json';
    expect(withListen({ voice: 'Google Charon', locales: { en } })).toThrow(/listen/);
    expect(withListen({ voice: 'google-charon', locales: { de: en } })).toThrow(/locale/);
    expect(withListen({ voice: 'google-charon', locales: { en: '/content/other.json' } })).toThrow(/not in assets/);
    expect(withListen(null)).toThrow(/listen/);
  });
});
