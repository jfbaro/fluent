/**
 * The study session: today's plan, the visible card and face, transactional ratings, hiding and Undo.
 * Every rating writes the card state, the review event and the learner's level in one IndexedDB transaction before
 * the session advances (study-writes.ts); progress sync sends it from there. A failed write keeps the answer on
 * screen for retry. Cards that another phone's progress changed (decision 0115) are read again from disk.
 */
import { pause } from '@fluent/shared/time';
import { UNDO_DEPTH } from '@fluent/shared/study-limits';
import type { TopicChoice } from '@fluent/shared/catalog';
import { OUTCOMES, SCHEDULER_DEFAULTS, type Outcome } from '@fluent/shared/fsrs-settings';
import { transactionDone } from '../storage/idb.ts';
import { type CardState, type PersonalExpression, type ReviewRecord, type UserDb } from '../storage/db.ts';
import { connection } from '../platform/connection.ts';
import { card as contentCard, catalogCards } from './content.ts';
import { LEVEL_KEY, levelAfterRating, levelFromHistory, START_LEVEL, type Level } from './level.ts';
import { catalogGraded, chooseNewCards } from './new-card-choice.ts';
import { queued } from '../progress/progress-log.ts';
import { saveRating, saveSnapshot, saveUndoRating, saveVisibility } from './study-writes.ts';
import {
  answeredToday,
  buildPlan,
  countProgress,
  extendPlan,
  isDoneToday,
  missedToReview,
  whenNextDue,
  nextNewCards,
  pickNext,
  retrievability,
  review,
  roomForMore,
  studyContext,
  type Next
} from './scheduler.ts';
import { dayKey, startOfDay } from '../local-day.ts';
import { settings } from '../settings.svelte.ts';
import { SMART_CARDS } from '../release/sw-protocol.ts';
import { usage } from '../usage/usage.ts';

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
      /** The rating's time as saved: Undo takes out the card's rating with this time */
      at: number;
      outcome: Outcome;
      face: Face;
      checked: boolean;
      early: boolean;
      /** The learner's level before this rating, when it was the card's first answer and moved the level */
      level: Level | null;
      /** Levels worked out from the history so far: after another one, Undo works the level out again too */
      relevels: number;
    }
  // Hiding another expression in Library leaves the open card in place. There is no face to bring back.
  | { kind: 'hide'; cardId: string; at: number | undefined; face: Face | null; checked: boolean; early: boolean };

/** Tries at a read from disk that ratings saved meanwhile keep overtaking (adopt, relevel) */
const READ_TRIES = 3;
/** How long a read that a rating overtook waits before it reads the history again */
const READ_AGAIN_MS = 500;

interface Forecast {
  topics: string;
  upcoming: string[];
}

interface Plan {
  day: string;
  ids: string[];
  /** New cards added today beyond the daily limit, after the plan was done (decisions 0057 and 0110) */
  more?: number;
  /** The learner chose Keep going today: rounds of new cards then come on their own while there is room (0110) */
  extra?: boolean;
  /** The size of the completed plan before the first voluntary round (0426). */
  goal?: number;
}

/** Today's answers by what they did, in the plan and the round summary (0426): each answer counts, each hide too */
export type Answers = Record<Outcome | 'hide', number>;

const NO_ANSWERS: Answers = { missed: 0, knew: 0, known: 0, hide: 0 };

/** The rating a saved grade stands for: 2 (Hard, never offered) counts as Knew it, 4 as Mastered */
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
  /** Older plans stored the number of extra cards but did not keep the original target. */
  get goal(): number {
    const { total } = this.progress;
    return this.plan.goal ?? Math.max(0, total - (this.plan.more ?? 0));
  }
  nextDueAt = $state<number | null>(null);
  /** Whether another round can bring a new card (0148) */
  canKeepGoing = $state(false);
  /** Missed cards the learner can review now, at the end of a round (decision 0370); 0 on a card */
  missed = $state(0);
  /** The missed cards the learner asked to review, each once, in order (decision 0370) */
  private reviewing: string[] = [];
  private preview: string[] = [];
  private pausedDay = '';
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
  /** A merge changed cards or personal expressions while a card was on screen: the plan is made again once it goes */
  private planStale = false;
  /** Ratings saved since the session opened, so a level worked out meanwhile is not taken over a newer one */
  private ratingsSaved = 0;
  /** Cards written here since the session opened, so a card read meanwhile is not taken over a newer one */
  private writes = 0;
  private relevels = 0;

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
    await this.moreIfDone();
    this.advance();
    this.scheduleSnapshot(0);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  dispose(): void {
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.db = null;
    this.planStale = false;
    this.states.clear();
    this.preview = [];
    this.undoStack = [];
    this.rated = [];
    this.grades = [];
    this.reviewing = [];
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
    const level = levelFromHistory(await db.allReviews(), (id) => contentCard(id)?.d);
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
  private chooseNew(
    personal: readonly string[],
    count: number,
    skip?: ReadonlySet<string>,
    extra = !!this.plan.extra
  ): string[] {
    const mine = nextNewCards(personal, this.states, count, skip);
    const catalog = chooseNewCards({
      cards: catalogCards(),
      seed: this.orderSeed,
      level: this.level,
      topics: settings.prefs.topics,
      states: this.states,
      count: count - mine.length,
      // Offline, the preferred order can already include catalog cards. Never draw one of them again.
      skip: mine.length ? new Set([...(skip ?? []), ...mine]) : skip,
      extra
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

  private answeredHere(id: string, now: number) {
    const state = this.states.get(id);
    return !!state && !state.hidden && answeredToday(state, now);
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
      // The other phone can have answered a different selection. Those
      // cards need not be due again today, so extendPlan would miss them.
      if (!rebuild && this.plan.day === day) {
        const planned = new Set(this.plan.ids);
        rebuild = this.rated.some((id) => !planned.has(id) && this.answeredHere(id, now));
      }
    }
    if (todays && (rebuild || this.plan.day !== day)) {
      const sameDay = this.plan.day === day;
      if (!sameDay) this.reviewing = [];
      const more = sameDay ? (this.plan.more ?? 0) : 0;
      const extra = sameDay && !!this.plan.extra;
      // Cards answered today stay in a plan made again, so its count never goes back
      const finished = [...(sameDay ? this.plan.ids : []), ...this.rated].filter((id) => this.answeredHere(id, now));
      const introduced = new Set(todays.filter((r) => !r.before || r.before.state === 0).map((r) => r.cardId)).size;
      const personal = await this.personalOrder();
      const planned = buildPlan({
        states: this.states,
        newCards: (count) => this.chooseNew(personal, count, undefined, extra),
        newPerDay: settings.prefs.newPerDay,
        introducedToday: introduced,
        now,
        more
      });
      this.plan = { day, ids: [...new Set([...finished, ...planned])], more, ...(extra && { extra, goal: this.goal }) };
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
  async setTopics(topics: TopicChoice[]): Promise<void> {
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
    if (!this.db || this.busy || this.status !== 'done') return;
    this.busy = true;
    try {
      const day = this.plan.day;
      await this.ensurePlan();
      if (this.plan.day === day && (await this.addRound())) usage.count('study.more');
      this.advance();
    } finally {
      this.busy = false;
    }
  }

  /** A manual request can always add a round, even in a busy week (0148). */
  private async addRound(): Promise<boolean> {
    if (!this.db) return false;
    const skip = new Set(this.plan.ids);
    const personal = await this.personalOrder();
    // If the connection dropped, prefer the batch we asked the worker to cache before the last answer.
    const order = [...personal];
    if (!connection.online) {
      const forecast = await this.db.meta<Forecast>('smartForecast').catch(() => undefined);
      const upcoming =
        forecast?.topics === settings.prefs.topics.join() && Array.isArray(forecast.upcoming)
          ? forecast.upcoming.slice(0, SMART_CARDS)
          : [];
      order.push(...new Set([...this.preview, ...upcoming.filter((id) => contentCard(id))]));
    }
    const fresh = this.chooseNew(order, SCHEDULER_DEFAULTS.moreNewCards, skip, true);
    if (!fresh.length) return false;
    this.plan = {
      ...this.plan,
      extra: true,
      goal: this.goal,
      ids: [...this.plan.ids, ...fresh],
      more: (this.plan.more ?? 0) + fresh.length
    };
    await this.db.setMeta('plan', $state.snapshot(this.plan));
    return true;
  }

  /**
   * Review the ones you missed, at the end of a round (decision 0370): each missed card that may still come back today
   * comes once, oldest miss first. Those missed again wait for the next ask.
   */
  reviewMissed(): void {
    if (!this.db || this.busy || this.status !== 'done') return;
    this.reviewing = missedToReview(this.plan.ids, this.states, Date.now(), this.rated);
    if (!this.reviewing.length) return;
    usage.count('study.reviewMissed');
    this.advance();
  }

  /** The next card of the review the learner asked for, while it is still a missed card that may come back */
  private nextReviewing(now: number): string | null {
    const waiting = new Set(missedToReview(this.plan.ids, this.states, now, this.rated));
    this.reviewing = this.reviewing.filter((id) => waiting.has(id));
    return this.reviewing[0] ?? null;
  }

  /**
   * After Keep going, the next round comes on its own when the plan runs out, before All done could show (decision
   * 0110). Called before advance() wherever the plan may have run out.
   */
  private async moreIfDone(): Promise<void> {
    if (!this.plan.extra || this.plan.day !== dayKey(Date.now())) return;
    if (pickNext(this.plan.ids, this.states, Date.now(), this.rated).kind !== 'done') return;
    if (!roomForMore(this.states, Date.now())) {
      if (this.pausedDay !== this.plan.day) usage.count('study.noRoom');
      this.pausedDay = this.plan.day;
      return;
    }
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

  /** Update today's totals without choosing a different card or restarting its clock. */
  private refreshCounts(): void {
    const now = Date.now();
    this.progress = countProgress(this.plan.ids, this.states, now, this.rated);
    this.answers = this.countAnswers(now);
    this.revision++;
  }

  private advance(): void {
    const now = Date.now();
    const progress = countProgress(this.plan.ids, this.states, now, this.rated);
    usage.studied({ planDone: progress.done, planTotal: progress.total });
    const reviewing = this.nextReviewing(now);
    // The round ends before the missed cards: they come back when the learner asks (decision 0370)
    const next: Next = reviewing
      ? { kind: 'card', id: reviewing, early: this.states.get(reviewing)!.memory!.dueAt.getTime() > now }
      : pickNext(this.plan.ids, this.states, now, this.rated, undefined, { comeBack: false });
    this.early = next.kind === 'card' && next.early;
    this.missed = next.kind === 'card' ? 0 : missedToReview(this.plan.ids, this.states, now, this.rated).length;
    // A missed card that cannot come back yet waits for a later visit, so All done never shows cards to come back
    this.progress = next.kind === 'card' ? progress : { ...progress, again: 0 };
    this.answers = this.countAnswers(now);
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
      // Restored answers consume the allowance even when this phone has no local plan IDs (R170).
      this.nextDueAt = whenNextDue(this.states, now, this.rated);
      const skip = new Set(this.plan.ids);
      this.canKeepGoing = this.chooseNew([], 1, skip, true).length > 0;
      this.status = this.canKeepGoing ? 'done' : next.kind;
      if (!this.canKeepGoing) {
        const plan = this.plan;
        void this.personalOrder().then((personal) => {
          if (plan === this.plan && this.db && nextNewCards(personal, this.states, 1, skip).length) {
            this.canKeepGoing = true;
            this.status = 'done';
          }
        });
      }
      if (next.kind === 'done') {
        if (this.progress.total > 0 && this.doneCountedFor !== this.plan.day) {
          this.doneCountedFor = this.plan.day;
          usage.count('study.done');
        }
      }
    }
    this.revision++;
  }

  /** A disposable prediction for offline rounds. The plan, the scheduler and the daily goal are untouched. */
  smartDay(): string[] {
    const now = Date.now();
    const pending = this.plan.ids
      .filter((id) => {
        const state = this.states.get(id);
        return !state?.hidden && !isDoneToday(state, now) && contentCard(id);
      })
      .slice(0, SMART_CARDS);
    const upcoming = this.chooseNew([], SMART_CARDS - pending.length, new Set(this.plan.ids), true);
    const forecast: Forecast = { topics: settings.prefs.topics.join(), upcoming };
    void this.db?.setMeta('smartForecast', forecast).catch(() => undefined);
    return [...pending, ...upcoming];
  }

  /** One round ahead, including the next batch before this one runs out (0148). */
  lookahead(): string[] {
    const now = Date.now();
    const ids: string[] = [];
    const exclude = new Set<string>();
    if (this.currentId) {
      ids.push(this.currentId);
      exclude.add(this.currentId);
    }
    for (let i = 0; i < SCHEDULER_DEFAULTS.moreNewCards; i++) {
      const n = pickNext(this.plan.ids, this.states, now, [...this.rated, ...ids], exclude);
      if (n.kind !== 'card') break;
      ids.push(n.id);
      exclude.add(n.id);
    }
    if (ids.length <= 3 && connection.online) {
      this.preview = this.chooseNew([], SCHEDULER_DEFAULTS.moreNewCards, new Set(this.plan.ids), true);
      ids.push(...this.preview);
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
      // Never before the card's last rating, even one from a phone whose clock runs ahead: ratings stay in order
      const at = Math.max(now, (before?.memory?.lastReviewAt?.getTime() ?? 0) + 1);
      const memory = review(
        before?.memory ?? null,
        id,
        grade,
        at,
        settings.prefs.retention,
        settings.prefs.maxInterval
      );
      // Only a card's first answer moves the level; the scheduler alone decides when cards come back (decision 0082)
      const level = levelAfterRating(this.level, before?.memory, contentCard(id)?.d, grade, at);
      const record: ReviewRecord & { after: typeof memory } = {
        cardId: id,
        grade,
        at,
        day: dayKey(now),
        before: before?.memory ?? null,
        early: this.early,
        durationMs: Math.min(120_000, Math.max(0, now - (this.checked ? this.revealedAt : this.shownAt))),
        after: memory
      };
      const saveStarted = performance.now();
      const saved = await saveRating(this.db, record, level);
      usage.timing('saveMs', performance.now() - saveStarted);
      this.ratingsSaved++;
      this.writes++;
      queued();
      usage.count(`rate.${outcome}`);
      if (!before?.memory || before.memory.state === 0) usage.count('rate.new');
      if (this.face === 'question') usage.count('rate.front');
      if (this.early) usage.count('rate.early');
      else if (before?.memory?.state === 2) usage.recalled(grade === 1);
      if (saved.card) this.states.set(id, saved.card);
      else this.states.delete(id);
      this.rated.push(id);
      this.grades.push(grade);
      this.reviewing = this.reviewing.filter((r) => r !== id);
      this.push({
        kind: 'rate',
        cardId: id,
        before,
        at: saved.at,
        outcome,
        face: this.face,
        checked: this.checked,
        early: record.early,
        level: level ? $state.snapshot(this.level) : null,
        relevels: this.relevels
      });
      if (level) {
        this.level = level;
        this.plan = { ...this.plan, ids: connection.online ? this.rechooseNew() : this.plan.ids };
        void this.db.setMeta('plan', $state.snapshot(this.plan)).catch((err) => usage.fault('save', err, 'plan'));
      }
      if (this.planStale) await this.refreshPlan();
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
      const after = await saveVisibility(this.db, id, true, Date.now());
      this.writes++;
      queued();
      if (after) this.states.set(id, after);
      const onScreen = id === this.currentId;
      this.push({
        kind: 'hide',
        cardId: id,
        at: after?.hiddenAt,
        face: onScreen ? this.face : null,
        checked: onScreen && this.checked,
        early: onScreen && this.early
      });
      usage.count('hide.count');
      if (!onScreen && this.status === 'card') {
        this.refreshCounts();
        return true;
      }
      this.currentId = null;
      if (this.planStale) await this.refreshPlan();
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
    if (!this.db || !this.states.get(id)?.hidden) return;
    const after = await saveVisibility(this.db, id, false, Date.now());
    this.writes++;
    queued();
    if (after) this.states.set(id, after);
    else this.states.delete(id);
    this.afterRestore();
  }

  private afterRestore(): void {
    this.plan.ids = extendPlan(this.plan.ids, this.states, Date.now());
    if (this.status === 'card') this.refreshCounts();
    else this.advance();
    this.scheduleSnapshot();
  }

  private push(action: Action): void {
    this.undoStack.push(action);
    if (this.undoStack.length > UNDO_DEPTH) this.undoStack.shift();
  }

  /** A deleted expression or a hide already reversed in Library or on another phone no longer has an Undo. */
  private get lastAction(): Action | undefined {
    void this.revision;
    return this.undoStack.findLast((action) => {
      if (!contentCard(action.cardId)) return false;
      if (action.kind === 'rate') return true;
      const state = this.states.get(action.cardId);
      return state?.hidden && state.hiddenAt === action.at;
    });
  }

  get canUndo(): boolean {
    return !!this.lastAction;
  }

  private undoing = false;

  /**
   * Restores the preceding face, schedule and reporting state. The action leaves the Undo history only once its
   * restoration is on disk, so a failed Undo can be tried again; a second Undo while one runs is ignored.
   * Returns the rating or hide to slide back, or 'restore' when the open card stays put.
   * Throws when the restoration could not be saved.
   */
  async undo(): Promise<Outcome | 'hide' | 'restore' | null> {
    const action = this.lastAction;
    if (!this.db || !action || this.undoing) return null;
    this.undoing = true;
    // The level before the rating, unless the level has been worked out from the history since (a merge)
    const level = action.kind === 'rate' && action.relevels === this.relevels ? action.level : null;
    let state: CardState | undefined;
    try {
      try {
        state =
          action.kind === 'rate'
            ? await saveUndoRating(this.db, action, action.before?.memory ?? null, level)
            : await saveVisibility(this.db, action.cardId, false, Date.now());
      } catch (err) {
        usage.fault('save', err, 'undo');
        throw err;
      }
      this.undoStack = this.undoStack.filter((item) => item !== action);
    } finally {
      this.undoing = false;
    }
    this.writes++;
    queued();
    usage.count('undo.count');
    if (state && contentCard(action.cardId)) this.states.set(action.cardId, state);
    else this.states.delete(action.cardId);
    if (action.face === null) {
      this.afterRestore();
      return 'restore';
    }
    if (action.kind === 'rate') {
      const at = this.rated.lastIndexOf(action.cardId);
      if (at >= 0) {
        this.rated.splice(at, 1);
        this.grades.splice(at, 1);
      }
      if (level) this.level = level;
      else if (action.level) void this.relevel(this.db);
    }
    if (!this.plan.ids.includes(action.cardId)) this.plan.ids.push(action.cardId);
    this.currentId = action.cardId;
    this.face = action.face;
    this.checked = action.checked;
    this.status = 'card';
    // The card stays on screen until it is rated, and a rating given again counts as early when the first one did.
    this.early = action.early;
    this.shownAt = this.revealedAt = Date.now();
    this.refreshCounts();
    this.scheduleSnapshot();
    return action.kind === 'rate' ? action.outcome : 'hide';
  }

  /**
   * Cards a merge of another phone's progress changed or removed (decision 0115), read again from disk. A card written
   * here while they were read is read again, so the newest state stays.
   */
  async adopt(db: UserDb, ids: readonly string[]): Promise<void> {
    for (let attempt = 0; attempt < READ_TRIES && this.db === db && ids.length; attempt++) {
      const writes = this.writes;
      const tx = db.tx(['cards']);
      const reads = ids.map((id) => [id, tx.objectStore('cards').get(id)] as const);
      await transactionDone(tx);
      if (this.db !== db || writes !== this.writes) continue;
      for (const [id, read] of reads) {
        const state = read.result as CardState | undefined;
        if (state && contentCard(id)) this.states.set(id, state);
        else this.states.delete(id);
      }
      // Today's ratings are read again, with those from other phones
      this.ratedDay = '';
      this.planChanged();
      return;
    }
  }

  /**
   * Something the plan is made from changed outside Study (a merge, personal expressions from another phone): the
   * plan is made again at once, or when the card on screen goes
   */
  planChanged(): void {
    if (!this.db) return;
    if (this.status === 'card') {
      this.planStale = true;
      this.refreshCounts();
      return;
    }
    void this.refreshPlan()
      .then(() => this.moreIfDone())
      .then(() => this.advance());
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
    const { levelFromStore } = await import('../progress/progress-sync.ts');
    for (let attempt = 0; attempt < READ_TRIES; attempt++) {
      const ratings = this.ratingsSaved;
      const level = await levelFromStore(db, (id) => contentCard(id)?.d);
      if (this.db !== db) return;
      if (this.busy || ratings !== this.ratingsSaved) {
        await pause(READ_AGAIN_MS);
        continue;
      }
      this.level = level;
      this.relevels++;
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
    const top = this.lastAction;
    if (top?.kind === 'hide' && top.cardId === id) {
      await this.undo();
      return;
    }
    await this.restore(id);
  }

  card(id: string): CardState | undefined {
    return this.states.get(id);
  }

  /** How many cards are hidden from study, read when a screen draws (the states are not reactive) */
  get hiddenCount(): number {
    let n = 0;
    for (const s of this.states.values()) if (s.hidden) n++;
    return n;
  }

  /** Persists today's recall estimate so Progress can show its change over time. */
  scheduleSnapshot(delay = 3000): void {
    if (this.snapshotTimer) clearTimeout(this.snapshotTimer);
    this.snapshotTimer = setTimeout(() => void this.writeSnapshot(), delay);
  }

  estimate(now = Date.now()): { estimate: number; studied: number } {
    let estimate = 0;
    let studied = 0;
    for (const s of this.states.values()) {
      if (s.hidden || !s.memory || s.memory.state === 0) continue;
      studied++;
      estimate += retrievability(s.memory, now, settings.prefs.retention, settings.prefs.maxInterval);
    }
    return { estimate, studied };
  }

  private async writeSnapshot(): Promise<void> {
    if (!this.db) return;
    const now = Date.now();
    const { estimate, studied } = this.estimate(now);
    if (studied === 0) return;
    await saveSnapshot(this.db, { day: dayKey(now), estimate, studied, at: now });
    queued();
  }
}

export const study = new Study();
