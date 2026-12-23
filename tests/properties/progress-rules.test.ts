/**
 * Properties of the progress sync rules (decisions 0114, 0115 and 0233): the checks every change passes, which change
 * wins, and what a checkpoint keeps. Every phone and the learner's store run these same functions, so a case that
 * breaks one of them would leave two phones with different progress.
 */
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildCheckpoint } from '../../packages/shared/src/checkpoint.ts';
import { checkpointBefore513 } from '../support/checkpoint-before-513.ts';
import { checkpointBefore590 } from '../support/checkpoint-before-590.ts';
import { keyOf, later, laterPersonal } from '../../packages/shared/src/progress-order.ts';
import {
  PROGRESS_LIMITS,
  changesBytes,
  parseBatch,
  parseChange,
  type ProgressChange,
  type ReviewChange,
  type SettingChange
} from '../../packages/shared/src/progress-sync.ts';
import { SYNCED_SETTINGS } from '../../packages/shared/src/synced-settings.ts';
import { UNDO_DEPTH } from '../../packages/shared/src/study-limits.ts';
import { fromWire, toWire, winningSettings } from '../../apps/learner/src/lib/progress/progress-log.ts';
import { levelFromHistory, type Band } from '../../apps/learner/src/lib/study/level.ts';
import { listenList, ratingFacts } from '../../apps/learner/src/lib/listen/listen-selection.ts';
import type { Rating } from '../../apps/learner/src/lib/study/difficulty.ts';
import { SPAN, T0, change, memory, review, setting, undo, withShuffle } from './progress-arbitraries.ts';
import { runs } from './property-runs.ts';

const json = (value: unknown) => JSON.stringify(value);
const sortedJson = (values: Iterable<unknown>) => [...values].map(json).sort();

/**
 * The winner of every key, worked out the slow way from the rule as decision 0115 states it: a deletion of a personal
 * expression beats any edit, then the latest time, then the larger as JSON
 */
function referenceWinners(changes: readonly ProgressChange[]): Map<string, ProgressChange> {
  const rank = (c: ProgressChange) => [c.k === 'personal' && c.item === null ? 1 : 0, c.at, json(c)] as const;
  const beats = (a: ProgressChange, b: ProgressChange) => {
    const [x, y] = [rank(a), rank(b)];
    return x[0] !== y[0] ? x[0] > y[0] : x[1] !== y[1] ? x[1] > y[1] : x[2] > y[2];
  };
  const best = new Map<string, ProgressChange>();
  for (const c of changes) {
    const seen = best.get(keyOf(c));
    if (!seen || beats(c, seen)) best.set(keyOf(c), c);
  }
  return best;
}

/** The winners as phones fold them, one change at a time in arrival order */
function foldWinners(changes: readonly ProgressChange[]): Map<string, ProgressChange> {
  const winners = new Map<string, ProgressChange>();
  for (const c of changes) {
    const was = winners.get(keyOf(c));
    winners.set(
      keyOf(c),
      !was ? c : was.k === 'personal' && c.k === 'personal' ? laterPersonal(was, c) : later(was, c)
    );
  }
  return winners;
}

const BANDS: Record<string, Band> = { 'a.1': 1, 'a.2': 2, 'b.7': 3, 'c:3': 4 };

/** Everything Study, Listen and Progress read from a history: what a checkpoint must keep (decision 0233) */
function readers(changes: readonly ProgressChange[], since: number) {
  const winners = referenceWinners(changes);
  const ratings = [...winners.values()]
    .filter((c): c is ReviewChange => c.k === 'review' && !winners.has(keyOf({ k: 'undo', card: c.card, at: c.at })))
    // Ratings of two cards in the same millisecond reach the level in one order on every phone
    .sort((a, b) => a.at - b.at || (a.card < b.card ? -1 : 1));
  const local = ratings.map((r) => ({
    cardId: r.card,
    // A 2 is valid on the wire (history from before decision 0030) and read as the phone reads it
    grade: r.grade as Rating['grade'],
    at: r.at,
    day: r.day,
    before: r.before && fromWire(r.before, r.card)
  }));
  const schedule = new Map<string, ReviewChange>();
  for (const r of ratings) if (!schedule.has(r.card) || r.at > schedule.get(r.card)!.at) schedule.set(r.card, r);
  const facts = ratingFacts(local);
  return {
    schedule: [...schedule].map(([card, r]) => `${card}:${json(r.after)}`).sort(),
    level: levelFromHistory(local, (id) => BANDS[id]),
    listen: listenList(local, () => true),
    missedAt: [...facts.missedAt].sort(),
    byHeart: [...facts.byHeart].sort(),
    recent: ratings.filter((r) => r.at >= since).map((r) => `${r.card}@${r.at}`),
    other: sortedJson([...winners.values()].filter((c) => c.k !== 'review'))
  };
}

const retained = (changes: ProgressChange[], since: number) =>
  buildCheckpoint({ base: 1, upTo: 2, id: 'checkpoint', since, changes }).keep.map((i) => changes[i]!);

describe('a progress change (decision 0114)', () => {
  it('reaches the server and comes back exactly as it was sent', async () => {
    await fc.assert(
      fc.property(change, (c) => {
        expect(parseChange(JSON.parse(json(c)))).toEqual(c);
      }),
      runs(500)
    );
  });

  it('is checked without ever throwing, and what passes passes again unchanged', async () => {
    const junk = fc.oneof(
      fc.jsonValue(),
      change.chain((c) =>
        fc.record({ ...Object.fromEntries(Object.keys(c).map((k) => [k, fc.jsonValue()])), k: fc.constant(c.k) })
      )
    );
    await fc.assert(
      fc.property(junk, (value) => {
        const parsed = parseChange(value);
        if (parsed) expect(parseChange(JSON.parse(json(parsed)))).toEqual(parsed);
      }),
      runs(1000)
    );
  });

  it('is refused when any one field has the wrong type', async () => {
    const broken = change.chain((c) =>
      fc.constantFrom(...Object.keys(c).filter((k) => k !== 'k')).map((field) => {
        const value = (c as unknown as Record<string, unknown>)[field];
        return { ...c, [field]: typeof value === 'number' || typeof value === 'boolean' ? 'x' : 7 };
      })
    );
    await fc.assert(
      fc.property(broken, (c) => {
        expect(parseChange(c)).toBeNull();
      }),
      runs(500)
    );
  });

  it('travels in batches that are taken whole or refused whole', async () => {
    const id = fc.oneof(fc.stringMatching(/^[A-Za-z0-9_-]{16,64}$/), fc.string({ maxLength: 70 }));
    await fc.assert(
      fc.property(id, fc.array(change, { maxLength: 30 }), (batchId, changes) => {
        const ok =
          /^[A-Za-z0-9_-]{16,64}$/.test(batchId) &&
          changes.length > 0 &&
          changes.length <= PROGRESS_LIMITS.batchChanges &&
          changesBytes(changes) <= PROGRESS_LIMITS.batchBytes;
        const parsed = parseBatch(JSON.parse(json({ id: batchId, changes })));
        expect(parsed).toEqual(ok ? { id: batchId, changes } : null);
      }),
      runs(300)
    );
  });

  it('carries a card’s memory without changing any of it', async () => {
    await fc.assert(
      fc.property(memory, (wire) => {
        expect(toWire(fromWire(wire, 'a.1'))).toEqual(wire);
      }),
      runs(300)
    );
  });
});

describe('which change wins (decision 0115)', () => {
  it('is the same on every phone, whatever order the changes arrive in (C-SYNC-02)', async () => {
    await fc.assert(
      fc.property(withShuffle(fc.array(change, { maxLength: 80, size: 'medium' })), ([arrived, otherOrder]) => {
        const reference = sortedJson(referenceWinners(arrived).values());
        expect(sortedJson(foldWinners(arrived).values())).toEqual(reference);
        expect(sortedJson(foldWinners(otherOrder).values())).toEqual(reference);
      }),
      runs(500)
    );
  });

  it('keeps a study setting chosen later on another phone, in any order and any number of rounds', async () => {
    type Stored = Partial<Record<SettingChange['key'], unknown>> & { syncAt?: Record<string, number> };
    /** What Settings does with the winners of one merge (the hook in progress-merge.ts) */
    const apply = (stored: Stored, changes: SettingChange[]): Stored => {
      // The merge passes the latest change of each setting (progress-merge.ts), then the phone keeps those that win
      const latest = new Map<string, SettingChange>();
      for (const c of changes) latest.set(c.key, latest.has(c.key) ? later(latest.get(c.key)!, c) : c);
      const next: Stored = { ...stored, syncAt: { ...stored.syncAt } };
      for (const c of winningSettings(stored, [...latest.values()])) {
        next[c.key] = c.value;
        next.syncAt![c.key] = c.at;
      }
      return next;
    };
    const rounds = fc
      .array(setting, { maxLength: 30 })
      .chain((list) =>
        fc.tuple(
          fc.constant(list),
          fc.shuffledSubarray(list, { minLength: list.length, maxLength: list.length }),
          fc.array(fc.nat(5), { maxLength: 6 })
        )
      );
    await fc.assert(
      fc.property(rounds, ([changes, shuffled, cuts]) => {
        const once = apply({}, changes);
        let inRounds: Stored = {};
        let from = 0;
        for (const cut of cuts) {
          inRounds = apply(inRounds, shuffled.slice(from, from + cut));
          from += cut;
        }
        inRounds = apply(inRounds, shuffled.slice(from));
        const values = (s: Stored) => SYNCED_SETTINGS.map((key) => json(s[key] ?? null));
        expect(values(inRounds)).toEqual(values(once));
        for (const key of SYNCED_SETTINGS) {
          const winner = referenceWinners(changes.filter((c) => c.key === key)).get(`setting:${key}`) as
            SettingChange | undefined;
          expect(json(once[key] ?? null)).toBe(json(winner?.value ?? null));
        }
      }),
      runs(300)
    );
  });
});

describe('a checkpoint (decision 0233)', () => {
  // Long enough that a card has more ratings than Undo reaches back and more days than Listen samples
  const history = fc.array(change, { maxLength: 250, size: 'max' });
  const since = fc.integer({ min: T0, max: T0 + SPAN });

  it('keeps everything Study, Listen and Progress read (C-SYNC-07)', async () => {
    await fc.assert(
      fc.property(history, since, (changes, from) => {
        expect(readers(retained(changes, from), from)).toEqual(readers(changes, from));
      }),
      runs(400)
    );
  });

  it('keeps all of what an earlier checkpoint kept', async () => {
    await fc.assert(
      fc.property(history, since, (changes, from) => {
        const kept = retained(changes, from);
        expect(retained(kept, from)).toEqual(kept);
      }),
      runs(300)
    );
  });

  it('keeps the same changes whatever order they were saved in', async () => {
    await fc.assert(
      fc.property(withShuffle(history), since, ([changes, otherOrder], from) => {
        expect(sortedJson(retained(otherOrder, from))).toEqual(sortedJson(retained(changes, from)));
      }),
      runs(300)
    );
  });

  /**
   * The same history after more study on several phones, some of it late, and `undos` Undos. Study takes back only a
   * card's latest rating left, at most UNDO_DEPTH of them (decision 0233 keeps room for that many)
   */
  const moreStudy = fc.record({
    added: fc.array(
      fc.oneof(
        change.filter((c) => c.k !== 'undo'),
        review
      ),
      { maxLength: 80, size: 'medium' }
    ),
    undos: fc.array(fc.nat(5), { maxLength: UNDO_DEPTH + 4 }),
    step: fc.nat(30)
  });
  function lateUndos(history: readonly ProgressChange[], picks: readonly number[]): ProgressChange[] {
    const winners = referenceWinners(history);
    const left = new Map<string, ReviewChange[]>();
    for (const c of winners.values())
      if (c.k === 'review' && !winners.has(`undo:${c.card}@${c.at}`))
        left.set(c.card, [...(left.get(c.card) ?? []), c]);
    for (const ratings of left.values()) ratings.sort((a, b) => a.at - b.at);
    const cards = [...left.keys()].sort();
    const undos: ProgressChange[] = [];
    const perCard = new Map<string, number>();
    for (const pick of picks) {
      const card = cards[pick % Math.max(1, cards.length)];
      if (!card || (perCard.get(card) ?? 0) >= UNDO_DEPTH) continue;
      const latest = left.get(card)!.pop();
      if (!latest) continue;
      undos.push({ k: 'undo', card, at: latest.at });
      perCard.set(card, (perCard.get(card) ?? 0) + 1);
    }
    return undos;
  }

  it('still keeps what they read after more study, late phones and a second checkpoint', async () => {
    await fc.assert(
      fc.property(history, moreStudy, since, (first, { added, step }, from) => {
        const fromLater = from + step * 86_400_000;
        const twice = retained([...retained(first, from), ...added], fromLater);
        expect(readers(twice, fromLater)).toEqual(readers([...first, ...added], fromLater));
      }),
      runs(300)
    );
  });

  it('keeps everything they read, Listen’s misses too, when late Undos take back folded ratings (R513)', async () => {
    await fc.assert(
      fc.property(history, moreStudy, since, (first, { added, undos, step }, from) => {
        const fromLater = from + step * 86_400_000;
        const late = lateUndos([...first, ...added], undos);
        const twice = retained([...retained(first, from), ...added, ...late], fromLater);
        expect(readers(twice, fromLater)).toEqual(readers([...first, ...added, ...late], fromLater));
      }),
      runs(300)
    );
  });

  /** The rule before R513, as a store rolled back to an earlier release still applies it: one miss per card */
  const retainedBefore513 = (changes: ProgressChange[], since: number) =>
    checkpointBefore513({ base: 1, upTo: 2, id: 'checkpoint', since, changes }).keep.map((i) => changes[i]!);

  it('loses nothing the earlier rule kept when a store folds with R513 and is then rolled back', async () => {
    await fc.assert(
      fc.property(history, moreStudy, since, (first, { added, undos, step }, from) => {
        const fromLater = from + step * 86_400_000;
        const late = lateUndos([...first, ...added], undos);
        const rolledBack = retainedBefore513([...retained(first, from), ...added, ...late], fromLater);
        const { schedule, level, recent, other } = readers([...first, ...added, ...late], fromLater);
        expect(readers(rolledBack, fromLater)).toMatchObject({ schedule, level, recent, other });
      }),
      runs(300)
    );
  });
});

describe('the miss before the last one, decision 0518', () => {
  const DAY = 86_400_000;
  const after = { s: 1, d: 5, due: T0 + 60 * DAY, last: null, st: 2, ss: 'review', reps: 1, lapses: 0, sd: 1, ls: 0 };
  /** One card rated once a day for 26 days, missed on day 2 and on day 25, its last rating */
  const ratings = Array.from({ length: 26 }, (_, n) => ({
    k: 'review',
    card: 'b.7',
    at: T0 + n * DAY + 1000,
    grade: n === 2 || n === 25 ? 1 : 3,
    ms: 900,
    early: false,
    before: null,
    after,
    day: new Date(T0 + n * DAY).toISOString().slice(0, 10)
  })) as ProgressChange[];
  // The store folds batches older than 35 days; the phone that took day 25 back was offline that long
  const since = T0 + 61 * DAY;
  const missedAt = (changes: readonly ProgressChange[]) => readers(changes, since).missedAt;

  it('stays when an Undo that waited on a phone offline for weeks takes back the last miss', () => {
    const undo = { k: 'undo', card: 'b.7', at: T0 + 25 * DAY + 1000 } as ProgressChange;
    expect(missedAt([...retained(ratings, since), undo])).toEqual([['b.7', T0 + 2 * DAY + 1000]]);
    expect(missedAt([...retained(ratings, since), undo])).toEqual(missedAt([...ratings, undo]));
  });

  it('leaves Listen the next answer of a day when a late Undo takes back that day’s first', () => {
    const at = (d: number, n: number) => T0 + d * DAY + 3_600_000 + n * 600_000;
    const rate = (d: number, n: number, grade: number) =>
      ({
        ...ratings[0]!,
        at: at(d, n),
        grade,
        day: new Date(T0 + d * DAY).toISOString().slice(0, 10)
      }) as ProgressChange;
    // Five study days with five answers each. On day 10 phone A answered first and took it back while offline; phone B
    // answered four more times that day, the last one a miss.
    const days = [rate(0, 0, 3), rate(3, 0, 3), rate(6, 0, 3)];
    days.push(rate(10, 0, 3), rate(10, 1, 3), rate(10, 2, 4), rate(10, 3, 3), rate(10, 4, 1));
    for (const d of [11, 12, 13, 14]) for (let n = 0; n < 5; n++) days.push(rate(d, n, n === 0 ? 3 : 4));
    const undo = { k: 'undo', card: 'b.7', at: at(10, 0) } as ProgressChange;
    const listen = (changes: readonly ProgressChange[]) => readers(changes, since).listen;
    expect(listen([...retained(days, since), undo])).toEqual(listen([...days, undo]));
  });

  it('stays when a rating in the same millisecond replaces the last miss (soak seed 1916569356)', () => {
    const replaced = { ...ratings[25]!, grade: 4 } as ProgressChange;
    expect(missedAt([...retained(ratings, since), replaced])).toEqual(missedAt([...ratings, replaced]));
  });
});

describe('every answer stays, decision 0590', () => {
  const DAY = 86_400_000;
  const after = { s: 1, d: 5, due: T0 + 60 * DAY, last: null, st: 2, ss: 'review', reps: 1, lapses: 0, sd: 1, ls: 0 };
  const rate = (d: number, n: number, grade: number) =>
    ({
      k: 'review',
      card: 'c:3',
      at: T0 + d * DAY + 3_600_000 + n * 600_000,
      grade,
      ms: 900,
      early: false,
      before: null,
      after,
      day: new Date(T0 + d * DAY).toISOString().slice(0, 10)
    }) as ProgressChange;
  // A card answered on day 0; on day 1 with Knew it, then missed; then on five more days, five answers each
  const answers = [rate(0, 0, 3), rate(1, 0, 3), rate(1, 1, 1)];
  for (const d of [3, 5, 7, 9, 11]) for (let n = 0; n < 5; n++) answers.push(rate(d, n, 3));
  const since = T0 + 61 * DAY;
  const listen = (changes: readonly ProgressChange[]) => readers(changes, since).listen;

  it('Listen counts the same misses after a fold, when late Undos take back a whole day and bring an older one into its sample (R590)', () => {
    // A phone offline for weeks took back all of day 11: day 1 joins the card's last five days, and its first answer
    // is Knew it, so Listen has nothing to replay. The rule of 0518 had folded that answer away, leaving the miss
    // after it as the day's first (soak seeds 1657475039 and others, rounds 4 and 6).
    const undos = answers.slice(-5).map((r) => ({ k: 'undo', card: 'c:3', at: r.at }) as ProgressChange);
    const fold = (rule: typeof retained) => listen([...rule(answers, since), ...undos]);
    expect(listen([...answers, ...undos])).toEqual([]);
    expect(fold(retained)).toEqual([]);
    const before0590 = (changes: ProgressChange[], from: number) =>
      checkpointBefore590({ base: 1, upTo: 2, id: 'checkpoint', since: from, changes }).keep.map((i) => changes[i]!);
    expect(fold(before0590)).not.toEqual(listen([...answers, ...undos]));
  });
});

// Generators that other files share are checked here once: their cases must pass the format's own checks
it('generates only changes the format accepts', async () => {
  await fc.assert(
    fc.property(change, undo, (c, u) => {
      expect(parseChange(c)).not.toBeNull();
      expect(parseChange(u)).not.toBeNull();
    }),
    runs(200)
  );
});
