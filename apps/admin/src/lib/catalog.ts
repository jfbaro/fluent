/**
 * The published catalog as phones get it: the release the learner page points to, its cards and its audio index.
 * The admin only reads it; the catalog is edited in content/catalog and published with npm run deploy.
 */
import type { AudioIndexShard, CardRecord, CatalogShard } from '@fluent/shared/catalog';
import { plainQuotes } from '@fluent/shared/typeset';
import type { ReleaseManifest } from '@fluent/shared/release';
import { ApiFailure, readFile } from './api.ts';

export interface PublishedCatalog {
  cards: CardRecord[];
  categories: string[];
  audio: AudioIndexShard['clips'];
}

/** How many cards the list shows at first, and how many more each "Show more" adds */
export const PAGE_SIZE = 50;

export async function loadCatalog(): Promise<PublishedCatalog> {
  const read = async <T>(url: string) => JSON.parse(await readFile(url)) as T;
  // The learner page answers 503 until a release is published.
  const page = await readFile('/').catch((err: ApiFailure) => {
    if (err.status !== 503) throw err;
    return '';
  });
  const url = /name="fluent-release-manifest" content="([^"]+)"/.exec(page)?.[1];
  if (!url) throw new ApiFailure(404, 'NO_RELEASE', 'No release is published yet.');
  const { content } = await read<ReleaseManifest>(url);
  const [catalog, audio] = await Promise.all([
    read<CatalogShard>(content.catalog),
    read<AudioIndexShard>(content.audioIndex)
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
