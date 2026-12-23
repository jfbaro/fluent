/**
 * Published content for the release this page booted with. The page reads its release manifest
 * from its own HTML, so a running page stays pinned to one release until it reloads.
 * Requests go through the service worker, which serves verified immutable bytes from Cache Storage.
 */
import type { AudioIndexShard, CardRecord, CatalogShard, ClipRef, ClipSlot, LocaleShard } from '@fluent/shared/catalog';
import { SLOT_KEY } from '@fluent/shared/catalog';
import type { LocaleCode, ReleaseManifest } from '@fluent/shared/release';
import { compareCards, keysOf, normalize } from '@fluent/shared/library-order';
import { whileHeard } from '@fluent/shared/silence';

export interface Card extends CardRecord {
  /** Personal expression created on this device */
  personal?: boolean;
}

export interface Release {
  generation: number;
  manifestUrl: string;
  manifest: ReleaseManifest;
}

export class SignedOutError extends Error {}

const positions = new Map<string, number>();
const personal = new Map<string, Card>();
let catalog: CatalogShard = { schema: 1, order: '', cards: [], categories: [], library: [] };
let alphabetical: Card[] | null = null;
let audio: AudioIndexShard['clips'] = {};
let release: Release | null = null;

function readReleaseMeta(): { generation: number; manifestUrl: string } | null {
  const gen = document.querySelector<HTMLMetaElement>('meta[name="fluent-publication"]')?.content;
  const url = document.querySelector<HTMLMetaElement>('meta[name="fluent-release-manifest"]')?.content;
  if (!url) return null;
  return { generation: Number(gen) || 0, manifestUrl: url };
}

/** The release generation this page was published with, before its content loads; 0 when the page names none */
export function pageGeneration(): number {
  return readReleaseMeta()?.generation ?? 0;
}

async function getJson<T>(url: string): Promise<T> {
  // The service worker already gives up on a silent site. Without one, as in the browser inside another app, the page
  // does (0592); a launch from the phone's own copy pays nothing for it.
  const own = navigator.serviceWorker?.controller ? null : whileHeard();
  const res = await fetch(url, { credentials: 'same-origin', signal: own?.signal });
  if (res.status === 401) throw new SignedOutError('signed out');
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return (await (own?.read(res) ?? res).json()) as T;
}

export async function loadContent(): Promise<Release> {
  if (release) return release;
  const meta = readReleaseMeta();
  if (!meta) throw new Error('This page has no release manifest.');
  const manifest = await getJson<ReleaseManifest>(meta.manifestUrl);
  const [text, audioIndex] = await Promise.all([
    getJson<CatalogShard>(manifest.content.catalog),
    getJson<AudioIndexShard>(manifest.content.audioIndex)
  ]);
  catalog = text;
  alphabetical = null;
  catalog.cards.forEach((c, index) => positions.set(c.i, index));
  audio = audioIndex.clips;
  release = { ...meta, manifest };
  return release;
}

export function currentRelease(): Release | null {
  return release;
}

/** The release this phone runs, short enough to read out: its generation and the first 8 characters of its id */
export function releaseName(separator = ' · '): string | null {
  return release ? `${release.generation}${separator}${release.manifest.releaseId.slice(0, 8)}` : null;
}

export function catalogCards(): readonly Card[] {
  return catalog.cards;
}

/** Published examples already carry the boundaries of the expression in the displayed sentence. */
export function exampleParts(card: Card | null | undefined) {
  if (!card?.h) return null;
  const [start, end] = card.h;
  return { before: card.x.slice(0, start), match: card.x.slice(start, end), after: card.x.slice(end) };
}

/** The catalog card with the same words as a learner's own expression, once the editor has added it (decision 0117) */
export function officialCard(term: string): Card | undefined {
  const q = normalize(term);
  return q ? catalog.cards.find((c) => keysOf(c).term === q) : undefined;
}

export function card(id: string): Card | undefined {
  const index = positions.get(id);
  return index === undefined ? personal.get(id) : catalog.cards[index];
}

export function registerPersonal(cards: Card[]): void {
  for (const c of cards) personal.set(c.i, c);
}

export function unregisterPersonal(id: string): void {
  personal.delete(id);
}

export function categoryName(index: number): string {
  return catalog.categories[index] ?? '';
}

export function clip(id: string, slot: ClipSlot): ClipRef | null {
  return audio[id]?.[SLOT_KEY[slot]] ?? null;
}

/** Reject a mismatched language or card order before showing another card's meaning. */
export async function locale(code: LocaleCode): Promise<LocaleShard['entries']> {
  const url = release?.manifest.content.locales[code];
  if (!url) throw new Error(`no ${code} content`);
  const shard = await getJson<LocaleShard>(url);
  if (
    shard.schema !== 2 ||
    shard.locale !== code ||
    shard.order !== catalog.order ||
    shard.entries.length !== catalog.cards.length
  )
    throw new Error('Translation does not match the catalog');
  return shard.entries;
}

export function translation(entries: LocaleShard['entries'] | undefined, id: string): [string, string] | null {
  const index = positions.get(id);
  return index === undefined ? null : (entries?.[index] ?? null);
}

/** The catalog's Library order arrives with the text. Only personal expressions need sorting on the phone. */
export function alphabeticalCatalog(): readonly Card[] {
  // Warm search keys as we walk the list, including when Library opens before idle time.
  alphabetical ??= catalog.library.map((position) => {
    const item = catalog.cards[position]!;
    keysOf(item);
    return item;
  });
  return alphabetical;
}

/** Merges two lists that are each already in Library order */
export function mergeOrdered(a: readonly Card[], b: readonly Card[]): Card[] {
  const out: Card[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) out.push(compareCards(a[i]!, b[j]!) <= 0 ? a[i++]! : b[j++]!);
  while (i < a.length) out.push(a[i++]!);
  while (j < b.length) out.push(b[j++]!);
  return out;
}

/** Library search: exact term, then prefix, then substring, then meaning matches. */
export function search(query: string, pool: readonly Card[]): Card[] {
  const q = normalize(query);
  if (!q) return [...pool];
  const exact: Card[] = [];
  const prefix: Card[] = [];
  const within: Card[] = [];
  const meaning: Card[] = [];
  for (const c of pool) {
    const k = keysOf(c);
    if (k.term === q) exact.push(c);
    else if (k.term.startsWith(q) || k.sort.startsWith(q)) prefix.push(c);
    else if (k.term.includes(q)) within.push(c);
    else if (k.meaning.includes(q)) meaning.push(c);
  }
  return [...exact, ...prefix, ...within, ...meaning];
}
