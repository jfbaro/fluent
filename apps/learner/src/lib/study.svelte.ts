/**
 * The study session: today's plan, the visible card and face, transactional ratings, hiding and Undo.
 * Every rating writes the card state, the review event and the learner's level in one IndexedDB transaction before
 * the session advances (study-writes.ts), and queues it for progress sync in the same one. A failed write keeps the
 * answer on screen for retry. Another phone's progress merged into a card (decision 0115) makes a write that read the
 * card before it start again from the merged card.
 */
import type { Topic } from '@fluent/shared/catalog';
import { OUTCOMES, SCHEDULER_DEFAULTS, type Outcome } from '@fluent/shared/fsrs-settings';
import type { CardState, MemoryState, PersonalExpression, ReviewRecord, UserDb } from './db.ts';
import { card as contentCard, catalogCards } from './content.ts';
import { LEVEL_KEY, levelAfterRating, levelFromHistory, START_LEVEL, type Level } from './level.ts';
import { catalogGraded, chooseNewCards } from './new-card-choice.ts';
import { cardVersion, hashOf, queued } from './progress-log.ts';
import { CardMoved, saveCard, saveRating, saveSnapshot, saveUndoRating } from './study-writes.ts';
import {
  answeredToday,
  buildPlan,
  countProgress,
  dayKey,
  extendPlan,
  whenNextDue,
  nextNewCards,
  pickNext,
  retrievability,
  review,
  studyContext
} from './scheduler.ts';
import { settings } from './settings.svelte.ts';
import { usage } from './usage.ts';

export type Face = 'question' | 'answer';
export type StudyStatus = 'loading' | 'card' | 'done' | 'empty';

/**
 * What Undo takes back, with what it restores: the card's state, the face it was on (a rating can come from either
 * face, decision 0059), whether its back had been seen, and whether it was being reviewed early
 */
type Action =
  | {
      kind: 'rate';
      cardId: string;
      before: CardState | undefined;
      /** The card as the action saved it (cardVersion): Undo writes over that only */
      version: string;
      reviewId: number;
      at: number;
      outcome: Outcome;
      face: Face;
      checked: boolean;
      early: boolean;
      /** The learner's level before this rating, when it was the card's first answer and moved the level */
      level: Level | null;
    }
  | {
      kind: 'hide';
      cardId: string;
      before: CardState | undefined;
      version: string;
      face: Face;
      checked: boolean;
      early: boolean;
    };

/** A write tries again from the card as saved this many times when merges keep changing it */
const WRITE_TRIES = 3;

interface Plan {
  day: string;
  ids: string[];
  /** New cards added today with Learn more, beyond the daily limit */
  more?: number;
}

class Study {
  status = $state<StudyStatus>('loading');
  currentId = $state<string | null>(null);
  face = $state<Face>('question');
  early = $state(false);
  /** Whether the card on screen has shown its back since it came up */
  checked = $state(false);
  /** Cards of today's plan rated today, of them all, and how many of those come back today (decision 0070) */
  progress = $state({ done: 0, total: 0, again: 0 });
  nextDueAt = $state<number | null>(null);
  /** Whether Learn more on All done has new cards left to add */
  canLearnMore = $state(false);
  canUndo = $state(false);
  /** Bumped on every state change so views can react to card-state edits */
  revision = $state(0);
  /** The learner's level, which the first answer to each graded catalog card moves (decision 0082) */
  level = $state<Level>({ ...START_LEVEL });

  states = new Map<string, CardState>();
  private db: UserDb | null = null;
  private plan: Plan = { day: '', ids: [] };
  private undoStack: Action[] = [];
  /** Today's ratings, oldest first: which card came when, for the cards that come back (decision 0070) */
  private rated: string[] = [];
  private ratedDay = '';
  /** Whose order new cards come in: the account (decision 0070) */
  private orderSeed = '';
  private shownAt = 0;
  private revealedAt = 0;
  private snapshotTimer: ReturnType<typeof setTimeout> | null = null;
  private busy = false;
  private hiddenSince = 0;
  private doneCountedFor = '';
  /** A merge changed cards or personal expressions while a card was on screen: the plan is made again once it goes */
  private planStale = false;
  /** Ratings saved since the session opened, so a level worked out meanwhile is not taken over a newer one */
  private ratingsSaved = 0;

  async init(db: UserDb, accountId: string): Promise<void> {
    this.db = db;
    this.orderSeed = accountId;
    this.ratedDay = '';
    const [states, plan, level] = await Promise.all([
      db.all<CardState>('cards'),
      db.meta<Plan>('plan'),
      db.meta<Level>(LEVEL_KEY)
    ]);
    // A card this release has no words for (another phone's newer catalog, a deleted expression) never comes up
    this.states = new Map(states.filter((s) => contentCard(s.id)).map((s) => [s.id, s]));
    this.plan = plan ?? { day: '', ids: [] };
    this.level = level ?? (await this.levelFromHistory(db));
    await this.ensurePlan();
    this.advance();
    this.scheduleSnapshot(0);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  dispose(): void {
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.db = null;
    this.planStale = false;
    this.states.clear();
    this.undoStack = [];
    this.rated = [];
    this.ratedDay = '';
    this.level = { ...START_LEVEL };
    this.status = 'loading';
    this.currentId = null;
  }

  private heldAt = 0;

  /**
   * Listen is open (decision 0050): time spent there is not time spent on the card waiting in Study, so the card's
   * think time and rating duration continue from where they were when the learner comes back.
   */
  holdClock(on: boolean): void {
    if (on === !!this.heldAt) return;
    if (on) {
      this.heldAt = Date.now();
      return;
    }
    const away = Date.now() - this.heldAt;
    this.heldAt = 0;
    if (this.shownAt) this.shownAt += away;
    if (this.revealedAt) this.revealedAt += away;
  }

  private onVisibility = (): void => {
    if (document.visibilityState === 'hidden') {
      this.hiddenSince = Date.now();
      return;
    }
    const away = this.hiddenSince ? Date.now() - this.hiddenSince : 0;
    this.hiddenSince = 0;
    void this.ensurePlan().then(() => {
      // After a long interruption return to recall, as the product guide requires.
      if (away > SCHEDULER_DEFAULTS.resumeToRecallAfterMs && this.face === 'answer') this.face = 'question';
      if (this.status !== 'card') this.advance();
    });
  };

  /**
   * The level the saved ratings give, for a learner without a saved level: one who studied before levels existed, or
   * restored a backup. Saved once the catalog grades its cards, so it is worked out only once (decision 0082).
   */
  private async levelFromHistory(db: UserDb): Promise<Level> {
    if (!catalogGraded(catalogCards())) return { ...START_LEVEL };
    const level = levelFromHistory(await db.all<ReviewRecord>('reviews'), (id) => contentCard(id)?.d);
    await db.setMeta(LEVEL_KEY, level);
    return level;
  }

  /** Personal expressions with a meaning, oldest first: they come before catalog cards */
  private async personalOrder(): Promise<string[]> {
    const expressions = this.db ? await this.db.all<PersonalExpression>('personal') : [];
    return expressions
      .filter((m) => m.meaning.trim())
      .sort((a, b) => a.createdAt - b.createdAt)
      .map((m) => m.id);
  }

  /**
   * The next `count` new cards, leaving out those in `skip`: personal expressions in `personal` first, then catalog
   * cards at the learner's level from the topics they chose (decision 0082)
   */
  private chooseNew(personal: readonly string[], count: number, skip?: ReadonlySet<string>): string[] {
    const mine = nextNewCards(personal, this.states, count, skip);
    const catalog = chooseNewCards({
      cards: catalogCards(),
      seed: this.orderSeed,
      level: this.level,
      topics: settings.prefs.topics,
      states: this.states,
      count: count - mine.length,
      skip
    });
    return [...mine, ...catalog];
  }

  /**
   * Today's plan with the catalog cards not yet shown chosen again, after an answer moved the learner's level, so the
   * next new card is the right one for the level now (decision 0082). The plan keeps its length.
   */
  private rechooseNew(): string[] {
    const waiting = (id: string) => {
      const s = this.states.get(id);
      return !s?.memory && !s?.hidden && !contentCard(id)?.personal;
    };
    const kept = this.plan.ids.filter((id) => !waiting(id));
    const count = this.plan.ids.length - kept.length;
    return count ? [...kept, ...this.chooseNew([], count, new Set(kept))] : this.plan.ids;
  }

  /**
   * Makes today's plan on a new day, or again when `rebuild` asks (a setting changed). Made again on the same day, the
   * plan keeps the cards already answered and the rounds of Learn more, so its count never goes back. Reads today's
   * ratings once a day, for the cards that come back.
   */
  private async ensurePlan(rebuild = false): Promise<void> {
    if (!this.db) return;
    const now = Date.now();
    const day = dayKey(now);
    const todays = rebuild || this.plan.day !== day || this.ratedDay !== day ? await this.db.reviewsOn(day) : null;
    if (todays) {
      this.rated = todays.sort((a, b) => a.at - b.at).map((r) => r.cardId);
      this.ratedDay = day;
    }
    if (todays && (rebuild || this.plan.day !== day)) {
      const sameDay = this.plan.day === day;
      const more = sameDay ? (this.plan.more ?? 0) : 0;
      // Cards answered today stay in a plan made again, so its count never goes back
      const finished = sameDay ? this.plan.ids.filter((id) => answeredToday(this.states.get(id), now)) : [];
      const introduced = new Set(todays.filter((r) => !r.before || r.before.state === 0).map((r) => r.cardId)).size;
      const personal = await this.personalOrder();
      const planned = buildPlan({
        states: this.states,
        newCards: (count) => this.chooseNew(personal, count),
        newPerDay: settings.prefs.newPerDay,
        introducedToday: introduced,
        now,
        more
      });
      this.plan = { day, ids: [...new Set([...finished, ...planned])], more };
    } else {
      this.plan = { ...this.plan, ids: extendPlan(this.plan.ids, this.states, now) };
    }
    await this.db.setMeta('plan', $state.snapshot(this.plan));
    usage.studied(studyContext(this.plan.ids, this.states, now));
  }

  /** Changes the new-card limit and rebuilds today's plan with it */
  async setNewPerDay(n: number): Promise<void> {
    await settings.set('newPerDay', n);
    await this.replan();
  }

  /** Changes the topics new cards come from and chooses today's new cards again (decision 0082) */
  async setTopics(topics: Topic[]): Promise<void> {
    await settings.set('topics', topics);
    await this.replan();
  }

  /** Rebuild today's plan, for example after the new-card limit changes. */
  async replan(): Promise<void> {
    await this.ensurePlan(true);
    this.advance();
  }

  /**
   * Learn more on All done: another round of new cards for today, for a learner who wants to keep going. The daily
   * limit is a goal, not a wall (decision 0057).
   */
  async learnMore(): Promise<void> {
    if (!this.db || this.status !== 'done') return;
    const day = this.plan.day;
    await this.ensurePlan();
    // Past midnight the new day's plan is the next round
    const fresh =
      this.plan.day !== day
        ? []
        : this.chooseNew(await this.personalOrder(), SCHEDULER_DEFAULTS.moreNewCards, new Set(this.plan.ids));
    if (fresh.length) {
      this.plan = { ...this.plan, ids: [...this.plan.ids, ...fresh], more: (this.plan.more ?? 0) + fresh.length };
      await this.db.setMeta('plan', $state.snapshot(this.plan));
      usage.count('study.more');
    }
    this.advance();
  }

  private advance(): void {
    const now = Date.now();
    const progress = countProgress(this.plan.ids, this.states, now, this.rated);
    usage.studied({ planDone: progress.done, planTotal: progress.total });
    const next = pickNext(this.plan.ids, this.states, now, this.rated);
    this.early = next.kind === 'card' && next.early;
    // A missed card that cannot come back yet waits for a later visit, so All done never shows cards to come back
    this.progress = next.kind === 'card' ? progress : { ...progress, again: 0 };
    if (next.kind === 'card') {
      if (this.currentId !== next.id) {
        this.currentId = next.id;
        this.face = 'question';
        this.checked = false;
        this.shownAt = now;
      }
      this.status = 'card';
    } else {
      this.currentId = null;
      this.status = next.kind;
      if (next.kind === 'done') {
        this.nextDueAt = whenNextDue(this.states, now, this.rated);
        void this.personalOrder().then((personal) => (this.canLearnMore = this.chooseNew(personal, 1).length > 0));
        if (this.progress.total > 0 && this.doneCountedFor !== this.plan.day) {
          this.doneCountedFor = this.plan.day;
          usage.count('study.done');
        }
      }
    }
    this.revision++;
  }

  /** The current card plus the next two likely cards, for audio lookahead (spec section 9.3). */
  lookahead(): string[] {
    const now = Date.now();
    const ids: string[] = [];
    const exclude = new Set<string>();
    if (this.currentId) {
      ids.push(this.currentId);
      exclude.add(this.currentId);
    }
    for (let i = 0; i < 2; i++) {
      const n = pickNext(this.plan.ids, this.states, now, [...this.rated, ...ids], exclude);
      if (n.kind !== 'card') break;
      ids.push(n.id);
      exclude.add(n.id);
    }
    return ids;
  }

  /** Turns the card to its back. The first time for a card it counts as checking it, with its think time. */
  reveal(): void {
    if (this.status !== 'card' || this.face === 'answer') return;
    this.face = 'answer';
    if (this.checked) return;
    this.checked = true;
    this.revealedAt = Date.now();
    usage.count('study.reveal');
    usage.thought(this.revealedAt - this.shownAt);
  }

  /** Turns the card back to its front, the expression (decision 0059) */
  showQuestion(): void {
    if (this.status !== 'card' || this.face === 'question') return;
    this.face = 'question';
  }

  /** FSRS with this phone's study settings: a rating worked out again from another memory (decision 0115) */
  readonly replay = (
    before: MemoryState | null,
    card: string,
    grade: ReviewRecord['grade'],
    at: number
  ): Promise<MemoryState> => review(before, card, grade, at, settings.prefs.retention, settings.prefs.maxInterval);

  /** The card as saved now, read again after a merge changed it under a write */
  private async reload(id: string): Promise<CardState | undefined> {
    const saved = await this.db?.get<CardState>('cards', id);
    if (saved && contentCard(id)) this.states.set(id, saved);
    else this.states.delete(id);
    return saved;
  }

  /**
   * Records a rating for the visible card, from either face (decision 0059). Returns false if the write failed;
   * nothing changes then.
   */
  async rate(outcome: Outcome): Promise<boolean> {
    const id = this.currentId;
    if (!this.db || !id || this.busy) return false;
    this.busy = true;
    try {
      const grade = OUTCOMES[outcome];
      const shownFor = this.checked ? this.revealedAt : this.shownAt;
      let saved: { before: CardState | undefined; after: CardState; reviewId: number; at: number } | null = null;
      let level: Level | null = null;
      for (let attempt = 1; !saved; attempt++) {
        const now = Date.now();
        const before = this.states.get(id);
        // Never before the card's last rating, even one from a phone whose clock runs ahead: ratings stay in order
        const at = Math.max(now, (before?.memory?.lastReviewAt?.getTime() ?? 0) + 1);
        const memory = await review(
          before?.memory ?? null,
          id,
          grade,
          at,
          settings.prefs.retention,
          settings.prefs.maxInterval
        );
        const after: CardState = {
          id,
          memory,
          hidden: before?.hidden ?? false,
          ...(before?.hiddenAt ? { hiddenAt: before.hiddenAt } : {}),
          updatedAt: now
        };
        // Only a card's first answer moves the level; the scheduler alone decides when cards come back (0082)
        level = levelAfterRating(this.level, before?.memory, contentCard(id)?.d, grade, at);
        const record: ReviewRecord = {
          cardId: id,
          grade,
          at,
          day: dayKey(now),
          before: before?.memory ?? null,
          early: this.early,
          durationMs: Math.min(120_000, Math.max(0, now - shownFor)),
          after: memory,
          b: hashOf(before?.memory)
        };
        const saveStarted = performance.now();
        try {
          const reviewId = await saveRating(this.db, before, after, record, level);
          usage.timing('saveMs', performance.now() - saveStarted);
          saved = { before, after, reviewId, at };
        } catch (err) {
          // Another phone's progress was merged into this card meanwhile: rated again from the card as it is now
          if (!(err instanceof CardMoved) || attempt === WRITE_TRIES) throw err;
          await this.reload(id);
        }
      }
      this.ratingsSaved++;
      queued();
      const { before, after } = saved;
      usage.count(`rate.${outcome}`);
      if (!before?.memory || before.memory.state === 0) usage.count('rate.new');
      if (this.face === 'question') usage.count('rate.front');
      if (this.early) usage.count('rate.early');
      else if (before?.memory?.state === 2) usage.recalled(grade === 1);
      this.states.set(id, after);
      this.rated.push(id);
      this.push({
        kind: 'rate',
        cardId: id,
        before,
        version: cardVersion(after),
        reviewId: saved.reviewId,
        at: saved.at,
        outcome,
        face: this.face,
        checked: this.checked,
        early: this.early,
        level: level ? $state.snapshot(this.level) : null
      });
      if (level) {
        this.level = level;
        this.plan = { ...this.plan, ids: this.rechooseNew() };
        void this.db.setMeta('plan', $state.snapshot(this.plan)).catch(() => usage.count('error.save'));
      }
      if (this.planStale) await this.refreshPlan();
      this.currentId = null;
      this.advance();
      this.scheduleSnapshot();
      return true;
    } catch (err) {
      console.error('rate failed', err);
      usage.count('error.save');
      return false;
    } finally {
      this.busy = false;
    }
  }

  /** Hides a card without grading it. Allowed on either face. */
  async hide(id = this.currentId): Promise<boolean> {
    if (!this.db || !id || this.busy) return false;
    this.busy = true;
    try {
      let before = this.states.get(id);
      let after: CardState | null = null;
      for (let attempt = 1; !after; attempt++) {
        const at = Date.now();
        const next: CardState = { id, memory: before?.memory ?? null, hidden: true, hiddenAt: at, updatedAt: at };
        try {
          await saveCard(this.db, id, cardVersion(before), next, { hidden: true, at });
          after = next;
        } catch (err) {
          if (!(err instanceof CardMoved) || attempt === WRITE_TRIES) throw err;
          before = await this.reload(id);
        }
      }
      queued();
      this.states.set(id, after);
      const onScreen = id === this.currentId;
      this.push({
        kind: 'hide',
        cardId: id,
        before,
        version: cardVersion(after),
        face: this.face,
        checked: onScreen && this.checked,
        early: onScreen && this.early
      });
      usage.count('hide.count');
      if (id === this.currentId) this.currentId = null;
      if (this.planStale) await this.refreshPlan();
      this.advance();
      return true;
    } catch {
      usage.count('error.save');
      return false;
    } finally {
      this.busy = false;
    }
  }

  async restore(id: string): Promise<void> {
    if (!this.db) return;
    let before = this.states.get(id);
    for (let attempt = 1; before?.hidden; attempt++) {
      const at = Date.now();
      const after: CardState = { ...before, hidden: false, hiddenAt: undefined, updatedAt: at };
      try {
        await saveCard(this.db, id, cardVersion(before), after, { hidden: false, at });
        this.states.set(id, after);
        queued();
        break;
      } catch (err) {
        if (!(err instanceof CardMoved) || attempt === WRITE_TRIES) throw err;
        before = await this.reload(id);
      }
    }
    this.plan.ids = extendPlan(this.plan.ids, this.states, Date.now());
    if (this.status !== 'card') this.advance();
    else this.revision++;
  }

  private push(action: Action): void {
    this.undoStack.push(action);
    if (this.undoStack.length > 20) this.undoStack.shift();
    this.canUndo = true;
  }

  private undoing = false;

  /**
   * Restores the preceding face, schedule and reporting state. The action leaves the Undo history only once its
   * restoration is on disk, so a failed Undo can be tried again; a second Undo while one runs is ignored.
   * Returns what it took back: the rating, or 'hide'. Throws when the restoration could not be saved.
   */
  async undo(): Promise<Outcome | 'hide' | null> {
    const action = this.undoStack.at(-1);
    if (!this.db || !action || this.undoing) return null;
    this.undoing = true;
    let undone: { state: CardState | undefined; moved: boolean };
    try {
      try {
        undone = await this.saveUndo(this.db, action);
      } catch (err) {
        usage.count('error.save');
        throw err;
      }
      this.undoStack.pop();
      this.canUndo = this.undoStack.length > 0;
    } finally {
      this.undoing = false;
    }
    queued();
    usage.count('undo.count');
    if (undone.state && contentCard(action.cardId)) this.states.set(action.cardId, undone.state);
    else this.states.delete(action.cardId);
    if (action.kind === 'rate') {
      const at = this.rated.lastIndexOf(action.cardId);
      if (at >= 0) this.rated.splice(at, 1);
      // After a merge the level before this rating may be out of date: it is worked out from the history instead
      if (action.level && undone.moved && this.db) void this.relevel(this.db);
      else if (action.level) this.level = action.level;
    }
    if (!this.plan.ids.includes(action.cardId)) this.plan.ids.push(action.cardId);
    this.progress = countProgress(this.plan.ids, this.states, Date.now(), this.rated);
    this.currentId = action.cardId;
    this.face = action.face;
    this.checked = action.checked;
    this.status = 'card';
    // The card stays on screen until it is rated, and a rating given again counts as early when the first one did.
    this.early = action.early;
    this.shownAt = this.revealedAt = Date.now();
    this.revision++;
    this.scheduleSnapshot();
    return action.kind === 'rate' ? action.outcome : 'hide';
  }

  /**
   * Saves an Undo over the card as the action saved it. When a merge of another phone's progress changed the card
   * since (decision 0115), a rating is taken out of the history and the card worked out again from the ratings left,
   * and a hide is undone by showing the card. Returns the card's state after it.
   */
  private async saveUndo(db: UserDb, action: Action): Promise<{ state: CardState | undefined; moved: boolean }> {
    try {
      if (action.kind === 'rate')
        await saveUndoRating(
          db,
          { id: action.reviewId, cardId: action.cardId, at: action.at },
          action.version,
          action.before,
          action.level
        );
      else
        await saveCard(db, action.cardId, action.version, action.before ?? null, {
          hidden: action.before?.hidden ?? false,
          at: Date.now()
        });
      return { state: action.before, moved: false };
    } catch (err) {
      if (!(err instanceof CardMoved)) throw err;
    }
    if (action.kind === 'rate') {
      const { undoMovedRating } = await import('./progress-merge.ts');
      const merged = await undoMovedRating(db, { cardId: action.cardId, at: action.at }, this.replay);
      const state = merged.changed.has(action.cardId)
        ? (merged.changed.get(action.cardId) ?? undefined)
        : await db.get<CardState>('cards', action.cardId);
      return { state, moved: true };
    }
    const now = await db.get<CardState>('cards', action.cardId);
    if (!now?.hidden) return { state: now, moved: true };
    const at = Date.now();
    const shown: CardState = { ...now, hidden: false, hiddenAt: undefined, updatedAt: at };
    await saveCard(db, action.cardId, cardVersion(now), shown, { hidden: false, at });
    return { state: shown, moved: true };
  }

  /**
   * Card states a merge of another phone's progress changed, once they are saved (decision 0115). The card on screen
   * stays: the learner may be holding it.
   */
  adopt(db: UserDb, changed: ReadonlyMap<string, CardState | null>): void {
    if (this.db !== db) return;
    for (const [id, state] of changed) {
      if (state && contentCard(id)) this.states.set(id, state);
      else this.states.delete(id);
    }
    // Today's ratings are read again, with those from other phones
    this.ratedDay = '';
    this.planChanged();
  }

  /**
   * Something the plan is made from changed outside Study (a merge, personal expressions from another phone): the
   * plan is made again at once, or when the card on screen goes
   */
  planChanged(): void {
    if (!this.db) return;
    if (this.status === 'card') {
      this.planStale = true;
      this.progress = countProgress(this.plan.ids, this.states, Date.now(), this.rated);
      this.revision++;
      return;
    }
    void this.refreshPlan().then(() => this.advance());
  }

  private async refreshPlan(): Promise<void> {
    this.planStale = false;
    await this.ensurePlan(true).catch((err) => console.warn('plan failed', err));
  }

  /**
   * The level from the whole history again, after a merge brought, took or changed a card's first answer (decision
   * 0082). A rating saved meanwhile moves the level itself, so the history is read again after it.
   */
  async relevel(db: UserDb): Promise<void> {
    if (this.db !== db || !catalogGraded(catalogCards())) return;
    const { levelFromStore } = await import('./progress-merge.ts');
    for (let attempt = 0; attempt < WRITE_TRIES; attempt++) {
      const ratings = this.ratingsSaved;
      const level = await levelFromStore(db, (id) => contentCard(id)?.d);
      if (this.db !== db) return;
      if (this.busy || ratings !== this.ratingsSaved) {
        await new Promise((resolve) => setTimeout(resolve, 500));
        continue;
      }
      this.level = level;
      await db.setMeta(LEVEL_KEY, level);
      this.planChanged();
      return;
    }
  }

  /**
   * Undo for a hide made outside Study (an expression's page). When that hide is still the latest action it is
   * taken back through the Undo history, so Study's Undo cannot offer it a second time; otherwise the card is
   * simply restored. Throws when the change could not be saved.
   */
  async undoHide(id: string): Promise<void> {
    const top = this.undoStack.at(-1);
    if (top?.kind === 'hide' && top.cardId === id) {
      await this.undo();
      return;
    }
    await this.restore(id);
  }

  card(id: string): CardState | undefined {
    return this.states.get(id);
  }

  /** Persists today's recall estimate so Progress can show its change over time. */
  scheduleSnapshot(delay = 3000): void {
    if (this.snapshotTimer) clearTimeout(this.snapshotTimer);
    this.snapshotTimer = setTimeout(() => void this.writeSnapshot(), delay);
  }

  async estimate(now = Date.now()): Promise<{ estimate: number; studied: number }> {
    let estimate = 0;
    let studied = 0;
    for (const s of this.states.values()) {
      if (s.hidden || !s.memory || s.memory.state === 0) continue;
      studied++;
      estimate += await retrievability(s.memory, now, settings.prefs.retention, settings.prefs.maxInterval);
    }
    return { estimate, studied };
  }

  private async writeSnapshot(): Promise<void> {
    if (!this.db) return;
    const now = Date.now();
    const { estimate, studied } = await this.estimate(now);
    if (studied === 0) return;
    await saveSnapshot(this.db, { day: dayKey(now), estimate, studied, at: now });
    queued();
  }
}

export const study = new Study();
