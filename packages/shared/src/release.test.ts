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
