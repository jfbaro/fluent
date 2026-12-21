/** A position is local to one release. Stable card IDs still identify everything a learner saves. */
import { afterEach, expect, it, vi } from 'vitest';
import {
  alphabeticalCatalog,
  card,
  catalogCards,
  loadContent,
  locale,
  mergeOrdered,
  registerPersonal,
  search,
  translation,
  unregisterPersonal,
  type Card
} from './content.ts';

afterEach(() => vi.unstubAllGlobals());

it('matches translations by the editorial positions of this release and isolates personal expressions', async () => {
  const cards = ['en-z', 'en-a'].map((i): Card => ({ i, t: i, x: '', m: '', c: 0, p: 1, r: 1 }));
  const entries = [
    ['último', 'Z'],
    ['primeiro', 'A']
  ];
  const valid = { schema: 2, locale: 'pt-BR', order: 'za', entries };
  const files = new Map<string, unknown>([
    ['/manifest', { content: { catalog: '/catalog', audioIndex: '/audio', locales: { 'pt-BR': '/pt' } } }],
    ['/catalog', { categories: [], order: 'za', cards, library: [1, 0] }],
    ['/audio', { clips: {} }]
  ]);
  vi.stubGlobal('document', {
    querySelector: (selector: string) => ({ content: selector.includes('publication') ? '1' : '/manifest' })
  });
  vi.stubGlobal('fetch', async (path: string) => Response.json(files.get(path)));
  await loadContent();
  for (const mismatch of [{ schema: 1 }, { order: 'az' }, { locale: 'fr' }, { entries: entries.slice(1) }]) {
    files.set('/pt', { ...valid, ...mismatch });
    await expect(locale('pt-BR')).rejects.toThrow('Translation does not match');
  }
  files.set('/pt', valid);
  const pt = await locale('pt-BR');
  expect(translation(pt, 'en-z')).toEqual(entries[0]);
  expect(translation(pt, 'en-a')).toEqual(entries[1]);
  expect(translation(undefined, 'en-z')).toBeNull();
  const own = { ...cards[0]!, i: 'u-1', t: 'the én-m', m: 'someone’s', personal: true };
  registerPersonal([own]);
  expect(mergeOrdered([own], alphabeticalCatalog())).toEqual([cards[1], own, cards[0]]);
  expect(search('en-m', [own])).toEqual([own]);
  expect(search("someone's", [own])).toEqual([own]);
  expect(catalogCards()).toEqual(cards);
  expect(card(own.i)).toBe(own);
  expect(translation(pt, own.i)).toBeNull();
  unregisterPersonal(own.i);
  expect(card(own.i)).toBeUndefined();
  expect(card('en-z')).toEqual(cards[0]);
});
