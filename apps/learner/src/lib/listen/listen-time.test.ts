import { describe, expect, it } from 'vitest';
import type { Guidance, ListenSpeed, ThinkSeconds } from './listen-choices.ts';
import { newPlace, passOrder } from './listen-pass.ts';
import { buildScript, type Piece } from './listen-script.ts';
import { layout, trackStarts } from './listen-timeline.ts';
import { stretchOf } from './listen-time.ts';

const RATE = 24_000;
const HOUR = 3600;

/** A pass of 2,296 expressions, as on Jean's phone */
const catalog = Array.from({ length: 2296 }, (_, i) => `card${i}`);

/** Recordings of varied length, the same for a card every time it is asked, as the sizes in the index are */
function seconds(piece: Piece): number {
  if (piece.kind === 'sound') return 0.4;
  if (piece.kind === 'cue') return 1.6;
  if (piece.kind !== 'clip') return 0;
  const n = Number(piece.card.slice(4));
  return piece.slot === 'term' ? 1.1 + (n % 7) / 10 : 3 + (n % 11) / 4 + (piece.slot === 'example' ? 0.5 : 0);
}

/** What the player's plan() makes of a pass at these choices */
function plan(
  cards: readonly string[],
  think: ThinkSeconds = 5,
  speed: ListenSpeed = 1,
  guidance: Guidance = 'minimal'
) {
  const script = buildScript({
    cards,
    from: 0,
    to: cards.length,
    guidance,
    think,
    opening: 'welcome',
    announceWait: false,
    heardAtEnd: null,
    said: new Set(),
    seed: 0,
    has: () => true
  });
  return trackStarts(layout(script, (p) => Math.round(seconds(p) * RATE), speed, RATE));
}

describe('stretchOf', () => {
  const starts = (n: number, each = 40) => Array.from({ length: n }, (_, i) => i * each);

  it('makes a pass shorter than an hour one stretch of its own length', () => {
    const s = starts(12);
    expect(stretchOf(s, 480, -1)).toEqual({ from: 0, to: 480, now: 0 });
    expect(stretchOf(s, 480, 3)).toEqual({ from: 0, to: 480, now: 120 });
    expect(stretchOf(s, 480, 11)).toEqual({ from: 0, to: 480, now: 440 });
  });

  it('cuts a long pass into hours and reads every time since the start of the pass', () => {
    const s = starts(2296);
    const total = 2296 * 40;
    expect(stretchOf(s, total, 0)).toEqual({ from: 0, to: HOUR, now: 0 });
    expect(stretchOf(s, total, 89)).toEqual({ from: 0, to: HOUR, now: 3560 });
    // 90 x 40 s = 3,600 s: the second hour begins, and the time on the left goes on from where it was
    expect(stretchOf(s, total, 90)).toEqual({ from: HOUR, to: 2 * HOUR, now: HOUR });
    // At 1 h 12 min the ends read 1 h 12 min and 2 h; the bar is a fifth full
    expect(stretchOf(s, total, 108)).toEqual({ from: HOUR, to: 2 * HOUR, now: 4320 });
  });

  it('lets the last stretch take up to ten minutes past its hour instead of leaving a stub', () => {
    const s = starts(100); // 4,000 s
    expect(stretchOf(s, 4000, 10)).toEqual({ from: 0, to: 4000, now: 400 });
    expect(stretchOf(s, 4000, 99)).toEqual({ from: 0, to: 4000, now: 3960 });
    // 4,320 s leaves 720 s, past the ten minutes: a second stretch of its own
    const long = starts(108);
    expect(stretchOf(long, 4320, 89)).toEqual({ from: 0, to: HOUR, now: 3560 });
    expect(stretchOf(long, 4320, 90)).toEqual({ from: HOUR, to: 4320, now: HOUR });
  });

  it('never goes outside its stretch, whatever the track', () => {
    expect(stretchOf([], 0, 0)).toEqual({ from: 0, to: 0, now: 0 });
    expect(stretchOf(starts(3), 120, 99)).toEqual({ from: 0, to: 120, now: 0 });
  });
});

describe('the time of a long pass', () => {
  const base = plan(catalog);

  it('runs for many hours, which is why the bar covers an hour', () => {
    expect(base.total / HOUR).toBeGreaterThan(10);
    expect(base.starts[0]).toBe(0);
    expect(base.starts.length).toBe(catalog.length);
    for (let i = 1; i < base.starts.length; i++) expect(base.starts[i]).toBeGreaterThan(base.starts[i - 1]!);
    expect(base.total).toBeGreaterThan(base.starts.at(-1)!);
  });

  it('moves in whole expressions through the stretches, never backwards, and ends where the pass ends', () => {
    let last = -1;
    let seen = 0;
    for (let k = 0; k < catalog.length; k++) {
      const s = stretchOf(base.starts, base.total, k);
      expect(s.now).toBeGreaterThanOrEqual(s.from);
      expect(s.now).toBeLessThanOrEqual(s.to);
      expect(s.to - s.from).toBeLessThanOrEqual(HOUR + 600);
      expect(s.now).toBeGreaterThanOrEqual(last);
      if (s.from !== seen) {
        // A new hour begins exactly where the one before ended
        expect(s.from).toBe(Math.floor(base.starts[k]! / HOUR) * HOUR);
        seen = s.from;
      }
      last = s.now;
    }
    expect(stretchOf(base.starts, base.total, catalog.length - 1).to).toBe(base.total);
  });

  it('follows time to think: each expression takes exactly the difference longer or shorter', () => {
    const slow = plan(catalog, 10);
    const quick = plan(catalog, 2);
    expect(slow.total - quick.total).toBeCloseTo(8 * catalog.length, 0);
    expect(base.total - quick.total).toBeCloseTo(3 * catalog.length, 0);
    // The place of the expression 1,000 moves by 1,000 waits and nothing else
    expect(slow.starts[1000]! - base.starts[1000]!).toBeCloseTo(5 * 1000, 0);
  });

  it('follows speed: the speech takes longer at half speed and the waits stay exact', () => {
    const half = plan(catalog, 5, 0.5);
    const waits = 5 * catalog.length;
    expect(half.total - waits).toBeCloseTo(2 * (base.total - waits), 0);
    const threeQuarters = plan(catalog, 5, 0.75);
    expect(threeQuarters.total - waits).toBeCloseTo((base.total - waits) / 0.75, 0);
    // The same expression is later in the pass at half speed, and still in the stretch of its own time
    const k = 700;
    expect(half.starts[k]!).toBeGreaterThan(base.starts[k]!);
    const s = stretchOf(half.starts, half.total, k);
    expect(s.from).toBe(Math.floor(half.starts[k]! / HOUR) * HOUR);
  });

  it('is the same length in any order, since Shuffle only reorders what is left', () => {
    const shuffled = [...catalog].sort(
      (a, b) => ((a.charCodeAt(4) * 31 + a.length) % 97) - ((b.charCodeAt(4) * 31 + b.length) % 97)
    );
    expect(shuffled).not.toEqual(catalog);
    const other = plan(shuffled);
    expect(other.total).toBeCloseTo(base.total, 3);
  });
});

describe('a place in a pass', () => {
  const pool = { misses: catalog.slice(0, 20).map((id) => ({ id, missedAt: 5000 })), catalog };

  /** A pass that played its first 500 expressions yesterday and stopped on the next one */
  function stoppedOn(current: string, shuffle: boolean) {
    const place = newPlace(7, 1000);
    catalog.slice(0, 500).forEach((id, k) => (place.heard[id] = 2000 + k));
    // The misses came after: they wait at the front of what is left
    for (const m of pool.misses) place.heard[m.id] = 1500;
    place.current = current;
    return passOrder(pool, place, shuffle)!;
  }

  it('reads the same time whether Shuffle is on or off, and next day after closing the app', () => {
    const current = catalog[900]!;
    const plain = stoppedOn(current, false);
    const shuffled = stoppedOn(current, true);
    expect(plain.cards[plain.from]).toBe(current);
    expect(shuffled.from).toBe(plain.from);
    const a = plan(plain.cards);
    const b = plan(shuffled.cards);
    // What was played comes first and is not shuffled: the place in time is the same
    expect(b.starts[shuffled.from]!).toBeCloseTo(a.starts[plain.from]!, 6);
    expect(a.starts[plain.from]!).toBeGreaterThan(500 * 15);
    // Opened the next day: the same order, the same place, the same stretch
    const again = plan(stoppedOn(current, false).cards);
    expect(stretchOf(again.starts, again.total, plain.from)).toEqual(stretchOf(a.starts, a.total, plain.from));
  });

  it('jumps forward and back to the same times, and a new miss moves only what comes after it', () => {
    const order = stoppedOn(catalog[900]!, false);
    const { starts, total } = plan(order.cards);
    const here = stretchOf(starts, total, order.from);
    const far = stretchOf(starts, total, order.from + 700);
    expect(far.now).toBeGreaterThan(here.now);
    expect(stretchOf(starts, total, order.from)).toEqual(here);
    // A miss added after the place leaves every earlier time as it was
    const more = plan([...order.cards.slice(0, order.from + 1), 'card2296', ...order.cards.slice(order.from + 1)]);
    expect(more.starts[order.from]!).toBeCloseTo(starts[order.from]!, 6);
    expect(more.total).toBeGreaterThan(total);
  });
});
