import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MemoryState, ReviewRecord, UserDb } from './storage/db.ts';

vi.mock('./usage/usage.ts', () => ({ usage: { count: () => undefined } }));
const { invitationDue, markInvited, strongDay, INVITATION_MIN_RATINGS, INVITATION_MIN_SEEN } =
  await import('./share-invitation.ts');

const TODAY = '2026-12-13';

function memory(state: MemoryState['state']): MemoryState {
  return {
    stability: 5,
    difficulty: 5,
    dueAt: new Date(0),
    lastReviewAt: new Date(0),
    state,
    scheduleStatus: state === 2 ? 'review' : 'learning',
    cardId: 'c',
    reps: 2,
    lapses: 0,
    scheduledDays: 5,
    learningStep: 0
  };
}

/** `n` ratings on `day`: `kind` new is a first sighting, seen a card met before */
function ratings(
  n: number,
  { day = TODAY, kind = 'seen', grade = 3 }: Partial<{ day: string; kind: 'new' | 'seen'; grade: 1 | 3 | 4 }> = {}
): ReviewRecord[] {
  return Array.from({ length: n }, (_, i) => ({
    cardId: `card-${day}-${kind}-${i}`,
    grade,
    at: 0,
    day,
    before: kind === 'new' ? null : memory(2),
    early: false,
    durationMs: 3000
  }));
}

/** Two earlier study days, so only today decides */
const EARLIER = [...ratings(4, { day: '2026-12-10' }), ...ratings(4, { day: '2026-12-12' })];

describe('a strong day for the invitation to share', () => {
  it('is a full session with at least four in five seen cards right, after two earlier study days', () => {
    expect(strongDay([...EARLIER, ...ratings(24), ...ratings(6, { grade: 1 })], TODAY)).toBe(true);
  });

  it('is not a day with more than one in five seen cards missed', () => {
    expect(strongDay([...EARLIER, ...ratings(23), ...ratings(7, { grade: 1 })], TODAY)).toBe(false);
  });

  it('needs a full session', () => {
    expect(strongDay([...EARLIER, ...ratings(INVITATION_MIN_RATINGS - 1)], TODAY)).toBe(false);
    expect(strongDay([...EARLIER, ...ratings(INVITATION_MIN_RATINGS)], TODAY)).toBe(true);
  });

  it('does not count first sightings as right or wrong', () => {
    // 25 new cards missed at first sight, 10 seen cards all right: still a strong day.
    expect(strongDay([...EARLIER, ...ratings(25, { kind: 'new', grade: 1 }), ...ratings(10)], TODAY)).toBe(true);
    // Mostly new cards: too few seen ratings to say the learner got most right.
    expect(strongDay([...EARLIER, ...ratings(30, { kind: 'new' }), ...ratings(INVITATION_MIN_SEEN - 1)], TODAY)).toBe(
      false
    );
  });

  it('waits for the third day the learner studies', () => {
    const today = ratings(40);
    expect(strongDay(today, TODAY)).toBe(false);
    expect(strongDay([...ratings(3, { day: '2026-12-12' }), ...today], TODAY)).toBe(false);
    expect(strongDay([...EARLIER, ...today], TODAY)).toBe(true);
  });

  it('looks only at today', () => {
    expect(strongDay([...EARLIER, ...ratings(40, { day: '2026-12-12' })], TODAY)).toBe(false);
  });

  it('counts both right grades, Effortless and Recalled (Knew it)', () => {
    expect(strongDay([...EARLIER, ...ratings(15, { grade: 4 }), ...ratings(15, { grade: 3 })], TODAY)).toBe(true);
  });
});

describe('when the invitation is due', () => {
  const NOON = new Date(2026, 11, 13, 12).getTime();
  const strong = [...EARLIER, ...ratings(30)];
  const db = (reviews: ReviewRecord[]) => ({ allReviews: vi.fn(async () => reviews) });

  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v)
    });
  });

  it('comes right after the learner finishes a strong day', async () => {
    const log = db(strong);
    expect(await invitationDue(log as unknown as UserDb, { finishedHere: true, otherOffer: false }, NOON)).toBe(true);
  });

  it('never comes back once shown on this phone', async () => {
    markInvited();
    const log = db(strong);
    expect(await invitationDue(log as unknown as UserDb, { finishedHere: true, otherOffer: false }, NOON)).toBe(false);
    expect(log.allReviews).not.toHaveBeenCalled();
  });

  it('waits when the plan was already done on opening, or another note or offer is on screen', async () => {
    const log = db(strong);
    expect(await invitationDue(log as unknown as UserDb, { finishedHere: false, otherOffer: false }, NOON)).toBe(false);
    expect(await invitationDue(log as unknown as UserDb, { finishedHere: true, otherOffer: true }, NOON)).toBe(false);
    expect(log.allReviews).not.toHaveBeenCalled();
  });
});
