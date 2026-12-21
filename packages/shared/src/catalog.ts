/**
 * Content shard formats emitted by tools/catalog/build-content.mjs.
 * Short keys keep the always-offline text catalog small.
 */
import type { ListenLocale, LocaleCode } from './release.ts';

export interface CatalogShard {
  schema: 1;
  /** Digest of the ordered IDs, shared with each translation. */
  order: string;
  categories: string[];
  /** Sorted in editorial priority order; new cards are introduced in this order */
  cards: CardRecord[];
  /** Positions in cards, in Library order. The original editorial order stays intact. */
  library: number[];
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
  /** Start and exclusive end of the emphasized text in x, in UTF-16 code units. */
  h?: [number, number];
  /** The term or meaning needs more than lowercasing for search. */
  fold?: 1;
  /** Category index */
  c: number;
  /** Editorial priority, 1 is highest */
  p: number;
  /** Tier: 1 = c1_c2_core, 2 = everyday_p2 or basic_optional */
  r: 1 | 2;
  /** Usage note, optional */
  n?: string;
  /**
   * Difficulty when the catalog gives one: 1 basic, 2 medium, 3 difficult, 4 very difficult. New cards come at the
   * learner's level (decision 0082).
   */
  d?: 1 | 2 | 3 | 4;
  /** Topic, as an index into TOPICS, when it is not the general one (decision 0082) */
  k?: 1 | 2;
  /** US IPA when it differs from UK */
  u?: string;
}

/**
 * The catalog's topics, from its `editorial_track` column: general_professional, specialized_industry and
 * specialized_business_legal. A learner chooses the topics new cards come from (decision 0082).
 * tools/catalog/build-content.mjs lists the same column values in the same order; a test keeps them equal.
 */
export const TOPICS = ['general', 'operations', 'legal'] as const;
export type Topic = (typeof TOPICS)[number];

/**
 * What a learner can switch on in Settings > Topics: the catalog's topics, and Basic, the cards graded basic of any
 * topic (decision 0485). Basic is the only choice that starts off.
 */
export const TOPIC_CHOICES = [...TOPICS, 'basic'] as const;
export type TopicChoice = (typeof TOPIC_CHOICES)[number];

/** The choices a new learner starts with: every topic, and not Basic */
export const DEFAULT_TOPIC_CHOICES: readonly TopicChoice[] = TOPIC_CHOICES.filter((t) => t !== 'basic');

/** A card's topic */
export function topicOf(card: Pick<CardRecord, 'k'>): Topic {
  return TOPICS[card.k ?? 0];
}

export interface LocaleShard {
  schema: 2;
  locale: LocaleCode;
  order: string;
  /** [meaning, example] at each position in the same release's editorial order. */
  entries: [string, string][];
}

export type ClipSlot = 'term' | 'meaning' | 'example';

/** [url, sha256, bytes] */
export type ClipRef = [string, string, number];

export interface AudioIndexShard {
  schema: 1;
  accent: 'us';
  /** id -> slot -> clip */
  clips: Record<string, Partial<Record<'t' | 'm' | 'x', ClipRef>>>;
  /** 1 when the release also publishes these clips in library packs (decision 0351, library-packs.ts) */
  packs?: 1;
}

export const SLOT_KEY: Record<ClipSlot, 't' | 'm' | 'x'> = { term: 't', meaning: 'm', example: 'x' };

/**
 * Listen's recordings in one language for one voice (decision 0051): the narration prompts, by cue ID from
 * content/audio/listen-prompts.csv, and every card's meaning read in that language. The English index has no
 * meanings: Listen reads Study's English clips for the expression, its English meaning and the example.
 * Optional: a learner's phone loads the shards of its languages only when Listen opens.
 */
export interface ListenIndexShard {
  schema: 1;
  voice: string;
  locale: ListenLocale;
  /** cue ID -> clip */
  prompts: Record<string, ClipRef>;
  /** card ID -> meaning in this language */
  meanings: Record<string, ClipRef>;
}

/** Every clip an index names, for downloads, publication and the service worker's inventory */
export function clipRefs(shard: AudioIndexShard | ListenIndexShard): ClipRef[] {
  if ('clips' in shard) return Object.values(shard.clips).flatMap((slots) => Object.values(slots));
  return [...Object.values(shard.prompts), ...Object.values(shard.meanings)];
}
