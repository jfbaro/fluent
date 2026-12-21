/**
 * The published catalog as phones get it: the release the learner page points to, its cards and its audio index.
 * The admin only reads it; the catalog is edited in content/catalog and published with npm run deploy.
 */
import type { AudioIndexShard, CardRecord, CatalogShard } from '@fluent/shared/catalog';
import { plainQuotes } from '@fluent/shared/typeset';
import type { ReleaseManifest } from '@fluent/shared/release';
import { ApiFailure } from './api.ts';

export interface PublishedCatalog {
  cards: CardRecord[];
  categories: string[];
  audio: AudioIndexShard['clips'];
}

/** How many cards the list shows at first, and how many more each "Show more" adds */
export const PAGE_SIZE = 50;

export async function loadCatalog(): Promise<PublishedCatalog> {
  const read = (url: string) => fetch(url, { credentials: 'same-origin' });
  const html = await (await fetch('/', { credentials: 'same-origin', headers: { Accept: 'text/html' } })).text();
  const url = /name="fluent-release-manifest" content="([^"]+)"/.exec(html)?.[1];
  if (!url) throw new ApiFailure(404, 'NO_RELEASE', 'No release is published yet.');
  const manifest = (await (await read(url)).json()) as ReleaseManifest;
  const [catalog, audio] = await Promise.all([
    read(manifest.content.catalog).then((r) => r.json() as Promise<CatalogShard>),
    read(manifest.content.audioIndex).then((r) => r.json() as Promise<AudioIndexShard>)
  ]);
  return { cards: catalog.cards, categories: catalog.categories, audio: audio.clips };
}

/** Cards whose expression or meaning holds the query, or whose ID is the query; every card for an empty query */
export function searchCards(cards: CardRecord[], query: string): CardRecord[] {
  const q = plainQuotes(query).trim().toLowerCase();
  const matches = (text: string) => plainQuotes(text).toLowerCase().includes(q);
  return q ? cards.filter((c) => matches(c.t) || matches(c.m) || c.i === q) : cards;
}

/** Recorded clips of a card, of the three it can have (expression, meaning, example) */
export function clipCount(audio: AudioIndexShard['clips'], id: string): number {
  return Object.keys(audio[id] ?? {}).length;
}
