/**
 * The study session: today's plan, the visible card and face, transactional ratings, hiding and Undo.
 * Every rating writes the card state, the review event and the learner's level in one IndexedDB transaction before
 * the session advances. A failed write keeps the answer on screen for retry.
 */
import type { Topic } from '@fluent/shared/catalog';
import { OUTCOMES, SCHEDULER_DEFAULTS, type Outcome } from '@fluent/shared/fsrs-settings';
import { done as txDone, type CardState, type PersonalExpression, type ReviewRecord, type UserDb } from './db.ts';
import { card as contentCard, catalogCards } from './content.ts';
import { LEVEL_KEY, levelAfterRating, levelFromHistory, START_LEVEL, type Level } from './level.ts';
import { catalogGraded, chooseNewCards } from './new-card-choice.ts';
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
  roomForMore,
  startOfDay,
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
      reviewId: number;
      outcome: Outcome;
      face: Face;
      checked: boolean;
      early: boolean;
      /** The learner's level before this rating, when it was the card's first answer and moved the level */
      level: Level | null;
    }
  | { kind: 'hide'; cardId: string; before: CardState | undefined; face: Face; checked: boolean; early: boolean };

interface Plan {
  day: string;
  ids: string[];
  /** New cards added today beyond the daily limit, after the plan was done (decisions 0057 and 0110) */
  more?: number;
  /** The learner chose Keep going today: rounds of new cards then come on their own while there is room (0110) */
  extra?: boolean;
}

/** Today's answers by what they did, for the counter at the top (decision 0111): each answer counts, each hide too */
export type Answers = Record<Outcome | 'hide', number>;

const NO_ANSWERS: Answers = { missed: 0, knew: 0, known: 0, hide: 0 };

/** The rating a saved grade stands for: 2 (Hard, never offered) counts as Knew it, 4 as Know it by heart */
const outcomeOf = (grade: number): Outcome => (grade <= 1 ? 'missed' : grade >= 4 ? 'known' : 'knew');

class Study {
  status = $state<StudyStatus>('loading');
  currentId = $state<string | null>(null);
  face = $state<Face>('question');
  early = $state(false);
  /** Whether the card on screen has shown its back since it came up */
  checked = $state(false);
  /** Cards of today's plan rated today, of them all, and how many of those come back today (decision 0070) */
  progress = $state({ done: 0, total: 0, again: 0 });
  /** Today's answers and hides, by what they did (decision 0111) */
  answers = $state<Answers>({ ...NO_ANSWERS });
  /** Today's plan is done: every card answered and none left to come back, or Keep going chosen (decision 0110) */
  planDone = $state(false);
  nextDueAt = $state<number | null>(null);
  /** Whether Keep going on All done has new cards to bring, with room for them (decision 0110) */
  canKeepGoing = $state(false);
  /** New cards are left, but the next days have no room for their reviews (decision 0110) */
  noRoom = $state(false);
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
  /** The grade of each of today's ratings, in the order of `rated` */
  private grades: number[] = [];
  private ratedDay = '';
  /** Whose order new cards come in: the account (decision 0070) */
  private orderSeed = '';
  private shownAt = 0;
  private revealedAt = 0;
  private snapshotTimer: ReturnType<typeof setTimeout> | null = null;
  private busy = false;
  private hiddenSince = 0;
  private doneCountedFor = '';

  async init(db: UserDb, accountId: string): Promise<void> {
    this.db = db;
    this.orderSeed = accountId;
    this.ratedDay = '';
    const [states, plan, level] = await Promise.all([
      db.all<CardState>('cards'),
      db.meta<Plan>('plan'),
      db.meta<Level>(LEVEL_KEY)
    ]);
    this.states = new Map(states.map((s) => [s.id, s]));
    this.plan = plan ?? { day: '', ids: [] };
    this.level = level ?? (await this.levelFromHistory(db));
    await this.ensurePlan();
    await this.moreIfDone();
    this.advance();
    this.scheduleSnapshot(0);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  dispose(): void {
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.db = null;
    this.states.clear();
    this.undoStack = [];
    this.rated = [];
    this.grades = [];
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
    void this.ensurePlan().then(async () => {
      // After a long interruption return to recall, as the product guide requires.
      if (away > SCHEDULER_DEFAULTS.resumeToRecallAfterMs && this.face === 'answer') this.face = 'question';
      if (this.status === 'card') return;
      await this.moreIfDone();
      this.advance();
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
      todays.sort((a, b) => a.at - b.at);
      this.rated = todays.map((r) => r.cardId);
      this.grades = todays.map((r) => r.grade);
      this.ratedDay = day;
    }
    if (todays && (rebuild || this.plan.day !== day)) {
      const sameDay = this.plan.day === day;
      const more = sameDay ? (this.plan.more ?? 0) : 0;
      const extra = sameDay && !!this.plan.extra;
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
      this.plan = { day, ids: [...new Set([...finished, ...planned])], more, ...(extra && { extra }) };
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
    await this.moreIfDone();
    this.advance();
  }

  /**
   * Keep going on All done: the daily limit is a goal, not a wall (decision 0057). A round of new cards comes now, and
   * after it the next rounds come on their own, without stopping at All done, while the days ahead have room for
   * their reviews (decision 0110).
   */
  async keepGoing(): Promise<void> {
    if (!this.db || this.status !== 'done') return;
    const day = this.plan.day;
    await this.ensurePlan();
    // Past midnight the new day's plan comes first
    if (this.plan.day === day) {
      this.plan = { ...this.plan, extra: true };
      if (await this.addRound()) usage.count('study.more');
    }
    this.advance();
  }

  /**
   * Adds a round of new cards to today's plan when there is room for it (decision 0110). Returns whether any came;
   * none come when the catalog has no more for this learner.
   */
  private async addRound(): Promise<boolean> {
    if (!this.db || !roomForMore(this.states, Date.now())) return false;
    const fresh = this.chooseNew(await this.personalOrder(), SCHEDULER_DEFAULTS.moreNewCards, new Set(this.plan.ids));
    if (!fresh.length) return false;
    this.plan = { ...this.plan, ids: [...this.plan.ids, ...fresh], more: (this.plan.more ?? 0) + fresh.length };
    await this.db.setMeta('plan', $state.snapshot(this.plan));
    return true;
  }

  /**
   * After Keep going, the next round comes on its own when the plan runs out, before All done could show (decision
   * 0110). Called before advance() wherever the plan may have run out.
   */
  private async moreIfDone(): Promise<void> {
    if (!this.plan.extra || this.plan.day !== dayKey(Date.now())) return;
    if (pickNext(this.plan.ids, this.states, Date.now(), this.rated).kind !== 'done') return;
    if (await this.addRound()) usage.count('study.round');
  }

  /** Today's answers by what they did, and today's hides, for the counter (decision 0111) */
  private countAnswers(now: number): Answers {
    const answers = { ...NO_ANSWERS };
    for (const grade of this.grades) answers[outcomeOf(grade)]++;
    const today = startOfDay(now);
    for (const s of this.states.values()) if (s.hidden && (s.hiddenAt ?? 0) >= today) answers.hide++;
    return answers;
  }

  private advance(): void {
    const now = Date.now();
    const progress = countProgress(this.plan.ids, this.states, now, this.rated);
    usage.studied({ planDone: progress.done, planTotal: progress.total });
    const next = pickNext(this.plan.ids, this.states, now, this.rated);
    this.early = next.kind === 'card' && next.early;
    // A missed card that cannot come back yet waits for a later visit, so All done never shows cards to come back
    this.progress = next.kind === 'card' ? progress : { ...progress, again: 0 };
    this.answers = this.countAnswers(now);
    this.planDone = !!this.plan.extra || (next.kind === 'done' && progress.total > 0);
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
        void this.personalOrder().then((personal) => {
          const left = this.chooseNew(personal, 1, new Set(this.plan.ids)).length > 0;
          const room = roomForMore(this.states, Date.now());
          this.canKeepGoing = left && room;
          if (left && !room && !this.noRoom && this.plan.extra) usage.count('study.noRoom');
          this.noRoom = left && !room;
        });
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

  /**
   * Records a rating for the visible card, from either face (decision 0059). Returns false if the write failed;
   * nothing changes then.
   */
  async rate(outcome: Outcome): Promise<boolean> {
    const id = this.currentId;
    if (!this.db || !id || this.busy) return false;
    this.busy = true;
    try {
      const now = Date.now();
      const before = this.states.get(id);
      const grade = OUTCOMES[outcome];
      const memory = await review(
        before?.memory ?? null,
        id,
        grade,
        now,
        settings.prefs.retention,
        settings.prefs.maxInterval
      );
      const after: CardState = { id, memory, hidden: false, updatedAt: now };
      // Only a card's first answer moves the level; the scheduler alone decides when cards come back (decision 0082)
      const level = levelAfterRating(this.level, before?.memory, contentCard(id)?.d, grade, now);
      const record: ReviewRecord = {
        cardId: id,
        grade,
        at: now,
        day: dayKey(now),
        before: before?.memory ?? null,
        early: this.early,
        durationMs: Math.min(120_000, Math.max(0, now - (this.checked ? this.revealedAt : this.shownAt)))
      };
      const saveStarted = performance.now();
      const tx = this.db.tx(['cards', 'reviews', 'meta'], 'readwrite');
      tx.objectStore('cards').put(after);
      const keyReq = tx.objectStore('reviews').add(record);
      if (level) tx.objectStore('meta').put(level, LEVEL_KEY);
      await txDone(tx);
      usage.timing('saveMs', performance.now() - saveStarted);
      usage.count(`rate.${outcome}`);
      if (!before?.memory || before.memory.state === 0) usage.count('rate.new');
      if (this.face === 'question') usage.count('rate.front');
      if (this.early) usage.count('rate.early');
      else if (before?.memory?.state === 2) usage.recalled(grade === 1);
      this.states.set(id, after);
      this.rated.push(id);
      this.grades.push(grade);
      this.push({
        kind: 'rate',
        cardId: id,
        before,
        reviewId: keyReq.result as number,
        outcome,
        face: this.face,
        checked: this.checked,
        early: record.early,
        level: level ? $state.snapshot(this.level) : null
      });
      if (level) {
        this.level = level;
        this.plan = { ...this.plan, ids: this.rechooseNew() };
        void this.db.setMeta('plan', $state.snapshot(this.plan)).catch((err) => usage.fault('save', err, 'plan'));
      }
      this.currentId = null;
      await this.moreIfDone();
      this.advance();
      this.scheduleSnapshot();
      return true;
    } catch (err) {
      console.error('rate failed', err);
      usage.fault('save', err, 'rate');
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
      const before = this.states.get(id);
      const after: CardState = {
        id,
        memory: before?.memory ?? null,
        hidden: true,
        hiddenAt: Date.now(),
        updatedAt: Date.now()
      };
      await this.db.put('cards', after);
      this.states.set(id, after);
      const onScreen = id === this.currentId;
      this.push({
        kind: 'hide',
        cardId: id,
        before,
        face: this.face,
        checked: onScreen && this.checked,
        early: onScreen && this.early
      });
      usage.count('hide.count');
      if (id === this.currentId) this.currentId = null;
      await this.moreIfDone();
      this.advance();
      return true;
    } catch (err) {
      usage.fault('save', err, 'hide');
      return false;
    } finally {
      this.busy = false;
    }
  }

  async restore(id: string): Promise<void> {
    if (!this.db) return;
    const before = this.states.get(id);
    if (!before?.hidden) return;
    const after: CardState = { ...before, hidden: false, hiddenAt: undefined, updatedAt: Date.now() };
    await this.db.put('cards', after);
    this.states.set(id, after);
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
    try {
      const tx = this.db.tx(['cards', 'reviews', 'meta'], 'readwrite');
      if (action.before) tx.objectStore('cards').put(action.before);
      else tx.objectStore('cards').delete(action.cardId);
      if (action.kind === 'rate') tx.objectStore('reviews').delete(action.reviewId);
      if (action.kind === 'rate' && action.level) tx.objectStore('meta').put(action.level, LEVEL_KEY);
      try {
        await txDone(tx);
      } catch (err) {
        usage.fault('save', err, 'undo');
        throw err;
      }
      this.undoStack.pop();
      this.canUndo = this.undoStack.length > 0;
    } finally {
      this.undoing = false;
    }
    usage.count('undo.count');
    if (action.before) this.states.set(action.cardId, action.before);
    else this.states.delete(action.cardId);
    if (action.kind === 'rate') {
      const at = this.rated.lastIndexOf(action.cardId);
      if (at >= 0) {
        this.rated.splice(at, 1);
        this.grades.splice(at, 1);
      }
      if (action.level) this.level = action.level;
    }
    if (!this.plan.ids.includes(action.cardId)) this.plan.ids.push(action.cardId);
    this.progress = countProgress(this.plan.ids, this.states, Date.now(), this.rated);
    this.answers = this.countAnswers(Date.now());
    this.planDone = !!this.plan.extra;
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
    await this.db.put('snapshots', { day: dayKey(now), estimate, studied });
  }
}

export const study = new Study();
