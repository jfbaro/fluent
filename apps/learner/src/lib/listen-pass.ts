/**
 * Listen's pass (decisions 0071 and 0099). A pass plays the missed expressions not heard since their latest miss,
 * hardest first or shuffled, then the whole catalog in an order its seed fixes (listen-selection.ts). Each expression
 * plays once a pass; then a new pass begins with a new seed. The phone keeps when each expression was last heard and
 * the one playing, so Listen picks up there, even days later, and an expression missed again in Study comes back to
 * the front. Pure: the player saves the place and the screen reads it.
 */
import type { Difficulty } from './difficulty.ts';
import { catalogOrder, seededShuffle, type CatalogEntry } from './listen-selection.ts';

/** Where a pass stands, saved on the phone in the account's own database (meta `listenPass`), never sent */
export interface PassPlace {
  v: 3;
  /** Fixes the order of the catalog part, and of the missed expressions when shuffled */
  seed: number;
  /** When the pass began, epoch ms: an expression heard after it has played in this pass */
  startedAt: number;
  /** When each expression was last played or moved past, epoch ms, kept from pass to pass */
  heard: Record<string, number>;
  /** The expression playing when the pass stopped; it plays again from its start */
  current: string | null;
  savedAt: number;
}

/** What a pass can play now: both parts already kept to expressions that may play and have their recordings */
export interface PassPool {
  /** Expressions with a recent miss, hardest first, each with when it was last missed */
  misses: readonly { id: string; missedAt: number }[];
  /** The whole catalog in this pass's order (catalogOrder with the place's seed) */
  catalog: readonly string[];
}

export interface PassOrder {
  /** The pass in playing order: what it has played, then the missed expressions, then the rest of the catalog */
  cards: string[];
  /** Where to start: the expression it stopped on, or the first one left */
  from: number;
  /** Expressions already played in this pass: everything before this index */
  passed: number;
  /** Nothing to pick up: the pass starts from its beginning */
  fresh: boolean;
  /** Missed expressions not heard since, at the front of what is left */
  missed: number;
  /** Of those, the ones after the expression it stopped on: what a change of Shuffle can put in another order */
  missedAfter: number;
}

/** A new pass: nothing played in it yet. `heard` carries what earlier passes played, for the missed expressions. */
export function newPlace(seed: number, now: number, heard: Record<string, number> = {}): PassPlace {
  return { v: 3, seed, startedAt: now, heard, current: null, savedAt: now };
}

/** A saved place this version understands, or null (a place saved before decision 0099 starts a new pass) */
export function validPlace(saved: unknown): PassPlace | null {
  const p = saved as Partial<PassPlace> | null | undefined;
  if (!p || p.v !== 3 || !Number.isFinite(p.seed) || !Number.isFinite(p.startedAt)) return null;
  if (!p.heard || typeof p.heard !== 'object') return null;
  return {
    v: 3,
    seed: p.seed!,
    startedAt: p.startedAt!,
    heard: p.heard,
    current: typeof p.current === 'string' ? p.current : null,
    savedAt: Number.isFinite(p.savedAt) ? p.savedAt! : 0
  };
}

/**
 * The pass as it stands now, or null once every expression in it has played. A missed expression not heard since its
 * latest miss waits at the front of what is left, hardest first, or in the pass's shuffled order; one heard since
 * takes its place in the catalog. What left the pool since (hidden, Know it by heart) is gone. The expression the
 * pass stopped on comes first among those left.
 */
export function passOrder(pool: PassPool, place: PassPlace, shuffle: boolean): PassOrder | null {
  const heard = (id: string) => place.heard[id] ?? 0;
  const inPass = (id: string) => heard(id) > place.startedAt;
  const waiting = pool.misses.filter((m) => heard(m.id) < m.missedAt).map((m) => m.id);
  const queue = shuffle ? seededShuffle(waiting, place.seed) : waiting;
  const queued = new Set(queue);
  const known = new Set([...queue, ...pool.catalog, ...pool.misses.map((m) => m.id)]);
  const done = [...known]
    .filter((id) => inPass(id) && !queued.has(id))
    .sort((a, b) => heard(a) - heard(b) || (a < b ? -1 : a > b ? 1 : 0));
  const left = [...queue, ...pool.catalog.filter((id) => !inPass(id) && !queued.has(id))];
  const current = place.current;
  const at = current ? left.indexOf(current) : -1;
  if (at > 0) left.unshift(...left.splice(at, 1));
  const back = current ? done.indexOf(current) : -1;
  if (!left.length && back < 0) return null;
  return {
    cards: [...done, ...left],
    from: back >= 0 ? back : done.length,
    passed: done.length,
    fresh: !done.length && at < 0,
    missed: queue.length,
    missedAfter: queue.length - (at >= 0 && at < queue.length ? 1 : 0)
  };
}

/** The expressions before `furthest` have played or were passed: each takes `now` as when it was heard */
export function markHeard(place: PassPlace, cards: readonly string[], from: number, to: number, now: number): void {
  for (let i = Math.max(0, from); i < Math.min(to, cards.length); i++) place.heard[cards[i]!] = now;
}

/** The place to save: the pass with the expression playing */
export function placeOf(place: PassPlace, current: string | null, now: number): PassPlace {
  return { ...place, current, savedAt: now };
}

/** Everything a pass may draw from as of now (listen-entry.ts reads it from the phone) */
export interface ListenSource {
  /** Cards with a recent miss, hardest first: Listen opens from five (decision 0050) */
  misses: readonly Difficulty[];
  /** When each card was last missed */
  missedAt: ReadonlyMap<string, number>;
  /** Cards whose latest rating is Know it by heart: left out of both parts */
  byHeart: ReadonlySet<string>;
  /** Catalog cards that may play: not hidden, of the learner's topics, not known by heart */
  catalog: readonly CatalogEntry[];
}

/** What a pass with this seed can play: the source kept to expressions that have their recordings */
export function poolOf(source: ListenSource, seed: number, playable: (id: string) => boolean): PassPool {
  return {
    misses: source.misses
      .filter((d) => !source.byHeart.has(d.cardId) && playable(d.cardId))
      .map((d) => ({ id: d.cardId, missedAt: source.missedAt.get(d.cardId) ?? d.lastMiss })),
    catalog: catalogOrder(source.catalog, seed).filter(playable)
  };
}

/** Missed expressions that cannot play yet because one of their recordings is not published */
export function missesLeftOut(source: ListenSource, playable: (id: string) => boolean): number {
  return source.misses.filter((d) => !source.byHeart.has(d.cardId) && !playable(d.cardId)).length;
}

const EMPTY: PassOrder = { cards: [], from: 0, passed: 0, fresh: true, missed: 0, missedAfter: 0 };

/**
 * The pass to play: the saved one where it stands, or a new one with a new seed when there is none or it has played
 * to its end. Its cards are empty only when nothing at all can play.
 */
export function currentPass(
  source: ListenSource,
  saved: PassPlace | null,
  shuffle: boolean,
  playable: (id: string) => boolean,
  now: number,
  seed: () => number
): { place: PassPlace; order: PassOrder } {
  const place = saved ?? newPlace(seed(), now);
  const order = passOrder(poolOf(source, place.seed, playable), place, shuffle);
  if (order) return { place, order };
  const next = newPlace(seed(), now, place.heard);
  return { place: next, order: passOrder(poolOf(source, next.seed, playable), next, shuffle) ?? EMPTY };
}

/** A seed for a new pass */
export function newSeed(): number {
  return Math.floor(Math.random() * 0x7fff_ffff);
}
