/**
 * Published content for the release this page booted with. The page reads its release manifest
 * from its own HTML, so a running page stays pinned to one release until it reloads.
 * Requests go through the service worker, which serves verified immutable bytes from Cache Storage.
 */
import type { AudioIndexShard, CardRecord, CatalogShard, ClipRef, ClipSlot, LocaleShard } from '@fluent/shared/catalog';
import { SLOT_KEY } from '@fluent/shared/catalog';
import type { LocaleCode, ReleaseManifest } from '@fluent/shared/release';

export interface Card extends CardRecord {
  /** Personal expression created on this device */
  mine?: boolean;
}

export interface Release {
  generation: number;
  manifestUrl: string;
  manifest: ReleaseManifest;
}

export class SignedOutError extends Error {}

const byId = new Map<string, Card>();
let ordered: Card[] = [];
let categories: string[] = [];
let audio: AudioIndexShard['clips'] = {};
const locales = new Map<LocaleCode, Promise<LocaleShard>>();
let release: Release | null = null;

export function readReleaseMeta(): { generation: number; manifestUrl: string } | null {
  const gen = document.querySelector<HTMLMetaElement>('meta[name="fluent-publication"]')?.content;
  const url = document.querySelector<HTMLMetaElement>('meta[name="fluent-release-manifest"]')?.content;
  if (!url) return null;
  return { generation: Number(gen) || 0, manifestUrl: url };
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { credentials: 'same-origin' });
  if (res.status === 401) throw new SignedOutError('signed out');
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

export async function loadContent(): Promise<Release> {
  if (release) return release;
  const meta = readReleaseMeta();
  if (!meta) throw new Error('This page has no release manifest.');
  const manifest = await getJson<ReleaseManifest>(meta.manifestUrl);
  const [catalog, audioIndex] = await Promise.all([
    getJson<CatalogShard>(manifest.content.catalog),
    getJson<AudioIndexShard>(manifest.content.audioIndex)
  ]);
  categories = catalog.categories;
  ordered = catalog.cards;
  byId.clear();
  for (const c of ordered) byId.set(c.i, c);
  audio = audioIndex.clips;
  release = { ...meta, manifest };
  return release;
}

export function currentRelease(): Release | null {
  return release;
}

export function catalogCards(): readonly Card[] {
  return ordered;
}

export function card(id: string): Card | undefined {
  return byId.get(id);
}

export function registerPersonal(cards: Card[]): void {
  for (const c of cards) byId.set(c.i, c);
}

export function unregisterPersonal(id: string): void {
  if (id.startsWith('u-')) byId.delete(id);
}

export function categoryName(index: number): string {
  return categories[index] ?? '';
}

export function clip(id: string, slot: ClipSlot): ClipRef | null {
  return audio[id]?.[SLOT_KEY[slot]] ?? null;
}

export function audioClipCount(): number {
  return Object.values(audio).reduce((n, c) => n + Object.keys(c).length, 0);
}

export function locale(code: LocaleCode): Promise<LocaleShard> {
  let p = locales.get(code);
  if (!p) {
    const url = release?.manifest.content.locales[code];
    if (!url) return Promise.reject(new Error(`no ${code} content`));
    p = getJson<LocaleShard>(url);
    p.catch(() => locales.delete(code));
    locales.set(code, p);
  }
  return p;
}

const ARTICLE = /^(a|an|the)\s+/i;

export function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

export function sortKey(term: string): string {
  return normalize(term).replace(ARTICLE, '');
}

/**
 * Library search: exact term, then prefix, then substring, then meaning matches.
 */
export function search(query: string, pool: readonly Card[]): Card[] {
  const q = normalize(query);
  if (!q) return [...pool];
  const exact: Card[] = [];
  const prefix: Card[] = [];
  const within: Card[] = [];
  const meaning: Card[] = [];
  for (const c of pool) {
    const t = normalize(c.t);
    if (t === q) exact.push(c);
    else if (t.startsWith(q) || sortKey(c.t).startsWith(q)) prefix.push(c);
    else if (t.includes(q)) within.push(c);
    else if (normalize(c.m).includes(q)) meaning.push(c);
  }
  return [...exact, ...prefix, ...within, ...meaning];
}
