/**
 * Content shard formats emitted by tools/catalog/build-content.mjs.
 * Short keys keep the always-offline text catalog small.
 */
import type { LocaleCode } from './release.ts';

export interface CatalogShard {
  schema: 1;
  categories: string[];
  /** Sorted in editorial priority order; new cards are introduced in this order */
  cards: CardRecord[];
}

export interface CardRecord {
  /** Stable sense ID, for example en-17d3a823224d656b. Never derived from spelling. */
  i: string;
  /** English expression */
  t: string;
  /** English meaning */
  m: string;
  /** English example */
  x: string;
  /** Category index */
  c: number;
  /** Editorial priority, 1 is highest */
  p: number;
  /** Tier: 1 = c1_c2_core, 2 = everyday_p2 */
  r: 1 | 2;
  /** Usage note, optional */
  n?: string;
  /** US IPA when it differs from UK */
  u?: string;
}

export interface LocaleShard {
  schema: 1;
  locale: LocaleCode;
  /** id -> [meaning, example] */
  entries: Record<string, [string, string]>;
}

export type ClipSlot = 'term' | 'meaning' | 'example';

/** [url, sha256, bytes] */
export type ClipRef = [string, string, number];

export interface AudioIndexShard {
  schema: 1;
  accent: 'us';
  /** id -> slot -> clip */
  clips: Record<string, Partial<Record<'t' | 'm' | 'x', ClipRef>>>;
}

export const SLOT_KEY: Record<ClipSlot, 't' | 'm' | 'x'> = { term: 't', meaning: 'm', example: 'x' };
