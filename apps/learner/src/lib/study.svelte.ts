/**
 * The study session: today's plan, the visible card and face, transactional ratings, hiding and Undo.
 * Every rating writes the card state and the review event in one IndexedDB transaction before the
 * session advances. A failed write keeps the answer on screen for retry.
 */
import { OUTCOMES, SCHEDULER_DEFAULTS, type Outcome } from '@fluent/shared/fsrs-settings';
import { done as txDone, type CardState, type PersonalExpression, type ReviewRecord, type UserDb } from './db.ts';
import { catalogCards, type Card } from './content.ts';
import { newCardOrder } from './new-card-order.ts';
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
      reviewId: number;
      outcome: Outcome;
      face: Face;
      checked: boolean;
      early: boolean;
    }
  | { kind: 'hide'; cardId: string; before: CardState | undefined; face: Face; checked: boolean; early: boolean };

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

  states = new Map<string, CardState>();
  private db: UserDb | null = null;
  private plan: Plan = { day: '', ids: [] };
  private undoStack: Action[] = [];
  /** Today's ratings, oldest first: which card came when, for the cards that come back (decision 0070) */
  private rated: string[] = [];
  private ratedDay = '';
  /** Whose order new cards come in: the account (decision 0070) */
  private orderSeed = '';
  private catalogOrder: { cards: readonly Card[]; ids: string[] } | null = null;
  private shownAt = 0;
  private revealedAt = 0;
  private snapshotTimer: ReturnType<typeof setTimeout> | null = null;
  private busy = false;
  private hiddenSince = 0;
  private doneCountedFor = '';

  async init(db: UserDb, accountId: string): Promise<void> {
    this.db = db;
    this.orderSeed = accountId;
    this.catalogOrder = null;
    this.ratedDay = '';
    const states = await db.all<CardState>('cards');
    this.states = new Map(states.map((s) => [s.id, s]));
    this.plan = (await db.meta<Plan>('plan')) ?? { day: '', ids: [] };
    await this.ensurePlan();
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
    this.ratedDay = '';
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

  /** New-card order: personal expressions with a meaning first, then the catalog in this learner's order. */
  private async newOrder(): Promise<string[]> {
    const expressions = this.db ? await this.db.all<PersonalExpression>('personal') : [];
    const personal = expressions
      .filter((m) => m.meaning.trim())
      .sort((a, b) => a.createdAt - b.createdAt)
      .map((m) => m.id);
    const cards = catalogCards();
    if (this.catalogOrder?.cards !== cards) this.catalogOrder = { cards, ids: newCardOrder(cards, this.orderSeed) };
    return [...personal, ...this.catalogOrder.ids];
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
      const planned = buildPlan({
        states: this.states,
        newOrder: await this.newOrder(),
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
        : nextNewCards(await this.newOrder(), this.states, SCHEDULER_DEFAULTS.moreNewCards, new Set(this.plan.ids));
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
        void this.newOrder().then((order) => (this.canLearnMore = nextNewCards(order, this.states, 1).length > 0));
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
      const tx = this.db.tx(['cards', 'reviews'], 'readwrite');
      tx.objectStore('cards').put(after);
      const keyReq = tx.objectStore('reviews').add(record);
      await txDone(tx);
      usage.timing('saveMs', performance.now() - saveStarted);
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
        reviewId: keyReq.result as number,
        outcome,
        face: this.face,
        checked: this.checked,
        early: record.early
      });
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
      const tx = this.db.tx(['cards', 'reviews'], 'readwrite');
      if (action.before) tx.objectStore('cards').put(action.before);
      else tx.objectStore('cards').delete(action.cardId);
      if (action.kind === 'rate') tx.objectStore('reviews').delete(action.reviewId);
      try {
        await txDone(tx);
      } catch (err) {
        usage.count('error.save');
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
      if (at >= 0) this.rated.splice(at, 1);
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
