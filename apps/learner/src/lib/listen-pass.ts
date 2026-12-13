/**
 * Listen's pass through the playlist (decision 0071). The playlist is every expression with a recent miss, hardest
 * first (listen-selection.ts); a pass plays each of them once, and then a new pass begins. The phone keeps which
 * expressions this pass has played and the one it stopped on, so Listen picks up there, even days later. Pure: the
 * player saves the place and the screen reads it.
 */

/** Where a pass stands, saved on the phone in the account's own database (meta `listenPass`), never sent */
export interface PassPlace {
  v: 2;
  /** Expressions this pass has played or moved past */
  passed: string[];
  /** The expression playing when the pass stopped; it plays again from its start */
  current: string | null;
  savedAt: number;
}

export interface PassOrder {
  /** The pass in playing order: what it has played, then what is left, each part hardest first */
  cards: string[];
  /** Where to start: the expression it stopped on, or the first one left */
  from: number;
  /** Expressions already played in this pass: everything before this index */
  passed: number;
  /** Nothing to pick up: the pass starts from its beginning */
  fresh: boolean;
}

/**
 * The pass as it stands now. `ranked` is the playlist of today, hardest first: an expression that joined it since
 * takes its place among those left, and one that left it is gone. The expression the pass stopped on comes first
 * among those left. Once every expression has played, a new pass begins.
 */
export function passOrder(ranked: readonly string[], place: PassPlace | null): PassOrder {
  const passed = new Set(place?.v === 2 && Array.isArray(place.passed) ? place.passed : []);
  const current = place?.v === 2 && typeof place.current === 'string' ? place.current : null;
  const done = ranked.filter((id) => passed.has(id));
  const left = ranked.filter((id) => !passed.has(id) && id !== current);
  if (current && ranked.includes(current) && !passed.has(current)) left.unshift(current);
  const back = current ? done.indexOf(current) : -1;
  if (!left.length && back < 0) return { cards: [...ranked], from: 0, passed: 0, fresh: true };
  const cards = [...done, ...left];
  const fresh = !done.length && (!current || !ranked.includes(current));
  return { cards, from: back >= 0 ? back : done.length, passed: done.length, fresh };
}

/** The place to save: everything before `furthest` has played or been passed; `track` is the one playing */
export function placeOf(cards: readonly string[], furthest: number, track: number, now: number): PassPlace {
  return { v: 2, passed: cards.slice(0, furthest), current: cards[track] ?? null, savedAt: now };
}
