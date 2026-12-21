/** Published and personal expressions use the same English ordering and search keys. */
import type { CardRecord } from './catalog.ts';
import { plainQuotes } from './typeset.ts';

const ARTICLE = /^(a|an|the)\s+/i;
const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

interface CardKeys {
  /** Term without accents, lower case */
  term: string;
  /** Term without a leading article, for alphabetical order */
  sort: string;
  meaning: string;
}

const keyCache = new WeakMap<CardRecord, CardKeys>();

export function normalize(text: string): string {
  return plainQuotes(text)
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

export function keysOf(c: CardRecord & { personal?: boolean }): CardKeys {
  let k = keyCache.get(c);
  if (!k) {
    // Only published text has been checked by the catalog build.
    const fold = c.personal || c.fold;
    const term = fold ? normalize(c.t) : c.t.toLowerCase();
    k = { term, sort: term.replace(ARTICLE, ''), meaning: fold ? normalize(c.m) : c.m.toLowerCase() };
    keyCache.set(c, k);
  }
  return k;
}

/** Library order: alphabetical by term, ignoring accents, case and a leading article */
export function compareCards(a: CardRecord, b: CardRecord): number {
  return collator.compare(keysOf(a).sort, keysOf(b).sort);
}
