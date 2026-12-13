/**
 * The published catalog as phones get it: the release the learner page points to, its cards and its audio index.
 * The admin only reads it; the catalog is edited in content/catalog and published with npm run deploy.
 */
import type { AudioIndexShard, CardRecord, CatalogShard } from '@fluent/shared/catalog';
import type { ReleaseManifest } from '@fluent/shared/release';
import { ApiFailure } from './api.ts';

export interface PublishedCatalog {
  releaseId: string;
  cards: CardRecord[];
  categories: string[];
  audio: AudioIndexShard['clips'];
}

/** How many cards a search shows at most */
export const SHOWN_MAX = 200;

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
  return { releaseId: manifest.releaseId, cards: catalog.cards, categories: catalog.categories, audio: audio.clips };
}

/** Cards whose expression or meaning holds the query, or whose ID is the query; the first SHOWN_MAX */
export function searchCards(cards: CardRecord[], query: string): CardRecord[] {
  const q = query.trim().toLowerCase();
  const found = q
    ? cards.filter((c) => c.t.toLowerCase().includes(q) || c.m.toLowerCase().includes(q) || c.i === q)
    : cards;
  return found.slice(0, SHOWN_MAX);
}

/** Recorded clips of a card, of the three it can have (expression, meaning, example) */
export function clipCount(audio: AudioIndexShard['clips'], id: string): number {
  return Object.keys(audio[id] ?? {}).length;
}
