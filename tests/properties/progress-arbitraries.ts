/**
 * Progress changes as phones send them (decisions 0114 and 0115), for the property tests of the sync rules. Few cards,
 * expressions and close times, so two changes often meet on the same thing at the same millisecond.
 */
import * as fc from 'fast-check';
import { TOPIC_CHOICES } from '../../packages/shared/src/catalog.ts';
import { ACTIONS, EXITS } from '../../packages/shared/src/swipe-layout.ts';
import { ACCENTS, GUIDANCE_CHOICES, SPEED_CHOICES, THINK_CHOICES } from '../../packages/shared/src/synced-settings.ts';
import { DAY_MS, utcDay } from '../../packages/shared/src/time.ts';
import type {
  HideChange,
  PersonalChange,
  ProgressChange,
  ReviewChange,
  SettingChange,
  SnapshotChange,
  UndoChange,
  WireMemory,
  WirePersonal
} from '../../packages/shared/src/progress-sync.ts';

/** 1 January 2026: every generated time lies in the 120 days after it */
export const T0 = Date.UTC(2026, 0, 1);
export const SPAN = 120 * DAY_MS;

export const CARD_IDS = ['a.1', 'a.2', 'b.7', 'c:3', 'u-mine', 'u-other'] as const;
export const PERSONAL_IDS = ['u-mine', 'u-other', 'u-third'] as const;

/** A time, often within a few milliseconds of others so that ties happen */
export const time = fc.oneof(fc.integer({ min: T0, max: T0 + 20 }), fc.integer({ min: T0, max: T0 + SPAN }));
const card = fc.constantFrom(...CARD_IDS);

/** The learner's local day for a time, on a phone anywhere from UTC-12 to UTC+14 */
const localDay = (at: number, offsetHours: number) => utcDay(at + offsetHours * 3_600_000);

export const memory: fc.Arbitrary<WireMemory> = fc.record({
  s: fc.double({ min: 0, max: 1e5, noNaN: true }),
  d: fc.double({ min: 0, max: 10, noNaN: true }),
  due: fc.integer({ min: T0, max: T0 + 3 * SPAN }),
  last: fc.option(fc.integer({ min: T0, max: T0 + SPAN }), { nil: null }),
  st: fc.constantFrom(0, 1, 2, 3),
  ss: fc.constantFrom('new', 'learning', 'review', 'relearning'),
  reps: fc.nat(500),
  lapses: fc.nat(100),
  sd: fc.nat(36_500),
  ls: fc.nat(10)
});

export const review: fc.Arbitrary<ReviewChange> = fc
  .record({
    card,
    at: time,
    offset: fc.integer({ min: -12, max: 14 }),
    grade: fc.constantFrom(1, 2, 3, 4),
    ms: fc.nat(120_000),
    early: fc.boolean(),
    before: fc.option(memory, { nil: null }),
    after: memory
  })
  .map(({ offset, ...r }) => ({ k: 'review', ...r, day: localDay(r.at, offset) }));

export const undo: fc.Arbitrary<UndoChange> = fc.record({ k: fc.constant('undo'), card, at: time });

const hide: fc.Arbitrary<HideChange> = fc.record({ k: fc.constant('hide'), card, at: time, hidden: fc.boolean() });

const personalItem: fc.Arbitrary<WirePersonal> = fc.record({
  term: fc.string({ maxLength: 40 }),
  meaning: fc.string({ maxLength: 60 }),
  note: fc.string({ maxLength: 60 }),
  private: fc.boolean(),
  status: fc.constantFrom('private', 'queued', 'with_editor', 'accepted', 'rejected', 'withdrawn'),
  createdAt: time
});

const personal: fc.Arbitrary<PersonalChange> = fc.record({
  k: fc.constant('personal'),
  id: fc.constantFrom(...PERSONAL_IDS),
  at: time,
  item: fc.option(personalItem, { nil: null, freq: 4 })
});

const snapshot: fc.Arbitrary<SnapshotChange> = fc.record({
  k: fc.constant('snapshot'),
  day: fc.constantFrom('2026-01-01', '2026-01-02', '2026-02-10'),
  at: time,
  estimate: fc.double({ min: 0, max: 5000, noNaN: true }),
  studied: fc.nat(500)
});

export const setting: fc.Arbitrary<SettingChange> = fc.oneof(
  fc.record({ k: fc.constant('setting'), key: fc.constant('newPerDay'), at: time, value: fc.nat(500) }),
  fc.record({
    k: fc.constant('setting'),
    key: fc.constant('retention'),
    at: time,
    value: fc.double({ min: 0.5, max: 0.99, noNaN: true })
  }),
  fc.record({
    k: fc.constant('setting'),
    key: fc.constant('maxInterval'),
    at: time,
    value: fc.integer({ min: 1, max: 36_500 })
  }),
  fc.record({
    k: fc.constant('setting'),
    key: fc.constant('topics'),
    at: time,
    value: fc.subarray([...TOPIC_CHOICES], { minLength: 1 })
  }),
  fc.record({ k: fc.constant('setting'), key: fc.constant('confirmHide'), at: time, value: fc.boolean() }),
  // Every choice on Study, Pronunciation and Listen (decision 0551)
  ...(['autoPlayExpression', 'autoPlayMeaning', 'swipeFeedback', 'listenShuffle', 'listenAutoPlay'] as const).map(
    (key) => fc.record({ k: fc.constant('setting'), key: fc.constant(key), at: time, value: fc.boolean() })
  ),
  ...(
    [
      ['accent', ACCENTS],
      ['speed', SPEED_CHOICES],
      ['listenThink', THINK_CHOICES],
      ['listenSpeed', SPEED_CHOICES],
      ['listenGuidance', GUIDANCE_CHOICES]
    ] as const
  ).map(([key, choices]) =>
    fc.record({ k: fc.constant('setting'), key: fc.constant(key), at: time, value: fc.constantFrom(...choices) })
  ),
  fc.record({
    k: fc.constant('setting'),
    key: fc.constant('gestures'),
    at: time,
    value: fc
      .shuffledSubarray([...ACTIONS], { minLength: 4, maxLength: 4 })
      .map((actions) => Object.fromEntries(EXITS.map((exit, i) => [exit, actions[i]])))
  })
) as fc.Arbitrary<SettingChange>;

/** Any change, ratings most often, as in a real history */
export const change: fc.Arbitrary<ProgressChange> = fc.oneof(
  { arbitrary: review, weight: 6 },
  { arbitrary: undo, weight: 1 },
  { arbitrary: hide, weight: 1 },
  { arbitrary: personal, weight: 1 },
  { arbitrary: snapshot, weight: 1 },
  { arbitrary: setting, weight: 1 }
);

/** A list and the same list in another order */
export function withShuffle<T>(list: fc.Arbitrary<T[]>): fc.Arbitrary<[T[], T[]]> {
  return list.chain((items) =>
    fc.tuple(fc.constant(items), fc.shuffledSubarray(items, { minLength: items.length, maxLength: items.length }))
  );
}
