/**
 * Listen's player (decisions 0050, 0051, 0071 and 0099). Plays the pass hands-free in one long-lived audio element, so
 * it keeps going with the screen locked, as a chain of recordings a few minutes long that the phone assembles while it
 * plays.
 *
 * Opening: `show` puts the pass on the screen, silent, on the expression it stopped on (decision 0533). It prepares the
 * first recordings and nothing else: only the pass's own sound marks the first listening, takes the place of the saved
 * one, counts, and starts the downloads ahead (`firstSound`).
 *
 * Starting: the first recording holds the opening and the first expression only, so it plays about a second after the
 * tap, or at once when its files are already on the phone.
 *
 * Playing: a source is the script of one block of the pass (listen-script.ts), laid out (listen-timeline.ts) and
 * assembled (listen-media.ts). While it plays, the next block is downloaded, decoded and assembled; the player swaps
 * to it in the silence that ends the block's last expression, the moment a changed choice (time to think, speed,
 * guidance, Shuffle) also takes effect. A new speed applies at once: the playing block is laid out again at that
 * speed and plays on from the same moment. Previous, Next and the list sheet build a block from there; Hear meaning
 * now and Skip intro move within it. The end of a pass starts the next one. Files up to about an hour ahead are
 * downloaded a few at a time, so the pass plays on where there is no signal.
 *
 * Privacy: the requests are the same static files Study reads. The narration is fetched as one set, the clips ahead in
 * batches of ten in digest order. Which expressions were heard in full is kept in memory only, for the spoken summary;
 * the place in the pass, with when each expression was last heard, stays in the account's own database on the phone.
 * Nothing here becomes a rating, a review or a statistic.
 */
import { pause } from '@fluent/shared/time';
import type { ClipRef } from '@fluent/shared/catalog';
import type { ListenLocale } from '@fluent/shared/release';
import { app } from '../app.svelte.ts';
import { keepPitch, player as studyPlayer } from '../audio.svelte.ts';
import { connection } from '../platform/connection.ts';
import { card } from '../study/content.ts';
import { uiLanguage, t } from '../i18n/i18n.svelte.ts';
import { DEFAULT_THINK, guidanceFor, type Guidance, type ListenSpeed, type ThinkSeconds } from './listen-choices.ts';
import { addHeard, HeardSpans } from './listen-count.ts';
import { listenAudio, whenListenEnds } from './listen-entry.ts';
import { nowPlaying } from './listen-lock-screen.ts';
import { assemble, estimatedSamples, ListenProblem, SAMPLE_RATE, toInt16, type Samples } from './listen-media.ts';
import { markHeard, newPlace, newSeed, placeOf, validPlace, type PassOrder, type PassPlace } from './listen-pass.ts';
import { Recordings } from './listen-recordings.ts';
import type { Problem } from './problem-text.ts';
import { buildScript, type Opening, type Phase, type Piece, type Script } from './listen-script.ts';
import { synthesize } from './listen-sounds.ts';
import {
  layout,
  phaseAt,
  samePlace,
  secondsToMeaning,
  trackAt,
  trackStarts,
  type Timeline
} from './listen-timeline.ts';
import { settings } from '../settings.svelte.ts';
import { usage } from '../usage/usage.ts';
import { mediaFault } from '../usage/faults.ts';
import { unlockAudio } from './wav.ts';

/** `ready`: the pass is on the screen and nothing of it has sounded in this visit; Play starts it (decision 0533) */
export type Stage = 'idle' | 'ready' | 'starting' | 'playing' | 'paused';

/** What a change of Shuffle did (decision 0187) */
export type OrderChange = 'next' | 'kept' | 'nothing';

interface Choices {
  think: ThinkSeconds;
  speed: ListenSpeed;
  guidance: Guidance;
}

interface Source extends Choices {
  script: Script;
  timeline: Timeline;
  /** The pass this block belongs to, in playing order, which pass of this visit it is, and its saved place */
  cards: readonly string[];
  pass: number;
  place: PassPlace;
  /** Which order of the pass it was built from: Shuffle changes the order of what is left (decision 0099) */
  listNo: number;
  /** Tracks from `from` to `to` (exclusive) */
  from: number;
  to: number;
  opening: Opening;
  spans: HeardSpans;
}

/** Which pass of this visit a block belongs to, and that pass's saved place */
interface PassOf {
  pass: number;
  place: PassPlace;
}

/** The next block, assembled while the current one plays */
interface Upcoming {
  source: Source;
  wav: Blob;
  url: string;
}

const PLACE = 'listenPass';
/** The place format before decision 0071; read never, removed when a pass saves its own */
const OLD_CHECKPOINT = 'listenCheckpoint';
/** Expressions in the first recording (so it starts fast) and in each one after it (two to three minutes) */
const FIRST_BLOCK = 1;
const BLOCK = 6;
/**
 * Expressions downloaded per batch; how far ahead the pass downloads even where mobile data is not allowed; and how far
 * ahead it ever downloads, about an hour of listening (decision 0099), so a pass of the whole catalog never fills the
 * phone
 */
const BATCH = 10;
const AHEAD_ALWAYS = 20;
const AHEAD_MOST = 150;
/** How far apart two media positions may be and still be the same moment (60 ms) */
const SAME_MOMENT = Math.round(0.06 * SAMPLE_RATE);
/**
 * Tries at a new recording. Safari sometimes refuses one that was made a moment ago (MEDIA_ERR_SRC_NOT_SUPPORTED
 * before its metadata) and takes the same bytes when asked again: after 100, 200 and 400 ms.
 */
const LOAD_ATTEMPTS = 4;
const LOAD_RETRY_MS = 100;
/**
 * How far before its end a recording may stop and still count as played to the end (half a second). Safari sometimes
 * ends a recording made a moment ago long before that, even at its very start (R49).
 */
const END_SLACK = Math.round(0.5 * SAMPLE_RATE);

const SOUND_IDS = ['open', 'new', 'reveal', 'example', 'finish'] as const;

class ListenPlayer {
  private current = $state<Stage>('idle');
  /** When the player last began to play, while it plays */
  private playingSince = 0;

  /** Where the player is. Every change passes here, so the time spent playing is counted once (decision 0064). */
  get stage(): Stage {
    return this.current;
  }

  set stage(next: Stage) {
    if (next === this.current) return;
    const now = Date.now();
    if (this.current === 'playing') usage.listen('playMs', now - this.playingSince);
    else if (next === 'playing') this.playingSince = now;
    this.current = next;
  }

  /** Why the pass cannot start, while stage is 'ready'; Play tries again */
  problem = $state<Problem | null>(null);
  /** The pass, in playing order */
  list = $state.raw<string[]>([]);
  /** Expressions of the pass before this index have played or were passed */
  furthest = $state(0);
  /** Index in the list of the expression on the screen; -1 before a new pass begins and during its introduction */
  track = $state(-1);
  /** The expression on the screen is the one the pass stopped on, in an earlier visit */
  resuming = $state(false);
  /** Missed expressions at the front of a pass that began in this visit or has not begun */
  missed = $state(0);
  /** The track the saved place and `furthest` last took in; Previous, Next and the list show theirs at once */
  private notedTrack: number | null = null;
  phase = $state<Phase>('opening');
  /** Whole seconds before the meaning, during the wait */
  countdown = $state<number | null>(null);
  /** The wait of the expression playing, in seconds */
  wait = $state<ThinkSeconds>(DEFAULT_THINK);
  /** Playback stopped without the learner (a call, another app); Resume and Restart expression are offered */
  interrupted = $state(false);
  /** The phone refused to play without a fresh tap */
  needsTap = $state(false);
  /** The next expressions are not on the phone and cannot be downloaded now; Resume tries again */
  waiting = $state(false);
  /** A choice changed (time to think, guidance, Shuffle) and applies from the next expression */
  pending = $state(false);
  /**
   * What the last change of Shuffle did, for the expression it was made on (decision 0187): a new order from the next
   * expression, the order kept because the new one could not be made, or nothing left to shuffle
   */
  orderChange = $state<{ kind: OrderChange; track: number } | null>(null);

  private el: HTMLAudioElement | null = null;
  private url: string | null = null;
  /** The sample of the source where the element's own time 0 is (see load) */
  private base = 0;
  private source: Source | null = null;
  private upcoming: Upcoming | null = null;
  private preparing: Promise<void> | null = null;
  private loadGeneration = 0;
  /** Counts the learner's moves, so a block built for an older one is dropped */
  private moves = 0;
  /** The next pause event is one this player asked for. A new source cancels a pause event still queued. */
  private pausing = false;
  /** A source is loading: its errors are retried there, not shown */
  private loading = false;
  private swapping = false;
  private downloading = false;
  /** A jump is building its block: the screen already shows where it goes */
  private moving = false;
  /** Where the element last ended a recording before its end, and how many times in a row there (R49) */
  private shortEnd: { at: number; times: number } | null = null;
  private frame = 0;
  /** Lives as long as the pass plays: ends block building and downloads ahead */
  private abort: AbortController | null = null;
  /** Prepares the first block while the pass waits for Play */
  private warmup: AbortController | null = null;
  private recordings = new Recordings();
  private sounds = new Map<string, Samples>();
  /** Gives the pass of now for a place: for the next pass, and after Shuffle changes */
  private rank: (place: PassPlace) => Promise<PassOrder | null> = async () => null;
  /**
   * Nothing of the pass has sounded since `show` or the last start. Until its own recording plays, the saved place
   * stays (decision 0161), and nothing is marked, counted or downloaded ahead (decision 0533).
   */
  private silent = true;
  /** When the learner asked for the sound, to time how long it took (decision 0128); 0 once it needs another tap */
  private tapped = 0;
  /** What the pass on the screen says first once it plays, and whether it is a new one */
  private opening: Opening = 'welcome';
  private fresh = true;
  /** The pass's place: when each expression was last heard */
  private place: PassPlace = newPlace(0, 0);
  /** Counts the orders of the pass: Shuffle changes what is left of it, from the next expression on */
  private listNo = 0;
  /** Whether the pass's missed expressions were ordered shuffled, and the change of that order under way */
  private shuffled = false;
  private reordering: Promise<void> = Promise.resolve();
  /** The list the files ahead were downloaded for, and the index up to which they were */
  private aheadList: readonly string[] | null = null;
  private aheadTo = 0;
  private narrationFetched = false;

  // This visit
  private passNo = 0;
  private heard = new Set<string>();
  private said = new Set<string>();
  /** Expressions whose recordings could not be fetched this visit: once moved back, they are dropped */
  private unavailable = new Set<string>();
  private seed = 0;
  private introHeardAtStart = false;

  // Planning -------------------------------------------------------------------------------------

  private englishAudio = false;

  /** Only for this visit. Written explanations still follow the learner's preference. */
  useEnglishAudio(): void {
    this.englishAudio = true;
    whenListenEnds(() => this.dispose());
  }

  private meaningLanguage(): ListenLocale {
    return this.englishAudio ? 'en' : settings.prefs.explanations;
  }

  /**
   * Reads the published recordings of the interface and Meaning languages, so `playable` and `length` can answer.
   * Throws ListenProblem when either language has no recordings yet.
   */
  async openRecordings(): Promise<void> {
    await this.recordings.open(this.englishAudio ? 'en' : uiLanguage(), this.meaningLanguage());
  }

  /** Read just the verified indexes for a tab tap. Do not start playback or choose a pass here. */
  async prepareIndexes(): Promise<void> {
    await this.recordings.indexes(this.englishAudio ? 'en' : uiLanguage(), this.meaningLanguage());
  }

  /** Whether a card has all of its recordings in these languages (after openRecordings) */
  playable = (id: string): boolean => !!this.recordings.clipsOf(id);

  /** The problem to show when no expression at all can play: the Meaning language's recordings are missing */
  missing(): ListenProblem {
    const meaning = this.meaningLanguage();
    return new ListenProblem('missing', meaning === 'en' ? 'en' : meaning);
  }

  /** The timeline these expressions would have at the chosen speed and wait (after openRecordings) */
  private laidOut(cards: readonly string[]): Timeline {
    // Length: the recordings' sizes tell their length (constant 64 kbps), the sounds are made here.
    const lengthOf = (piece: Piece): number => {
      if (piece.kind === 'sound') return this.sound(piece.sound).length;
      if (piece.kind === 'cue') return estimatedSamples(this.recordings.cue(piece.cue)!);
      if (piece.kind === 'clip') return estimatedSamples(this.recordings.clipsOf(piece.card)![piece.slot]);
      return 0;
    };
    const c = this.currentChoices(settings.prefs.listenIntroHeard);
    const script = buildScript({
      cards,
      from: 0,
      to: cards.length,
      guidance: c.guidance,
      think: c.think,
      opening: 'welcome',
      announceWait: false,
      heardAtEnd: null,
      said: new Set(),
      seed: 0,
      has: this.recordings.has
    });
    return layout(script, lengthOf, c.speed, SAMPLE_RATE);
  }

  /**
   * When each expression of the pass begins, in real seconds from the first one, and how long the pass lasts, at the
   * chosen speed and wait (decision 0521). Read from the recordings' sizes, so it needs no download and is the same
   * at every moment of the pass: only a change of speed, wait or order changes it.
   */
  plan(cards: readonly string[]): { starts: Float64Array; total: number } {
    // Left already: the screen on its way out has nothing more to work out.
    if (!cards.length || !this.recordings.opened) return { starts: new Float64Array(0), total: 0 };
    return trackStarts(this.laidOut(cards));
  }

  /**
   * Puts a pass on the screen, silent, on the expression it stopped on (decision 0533). `rank` gives the pass of now
   * for a place: the next pass, one from the beginning, or this one after Shuffle changed.
   */
  show(order: PassOrder, place: PassPlace, rank: (place: PassPlace) => Promise<PassOrder | null>): void {
    // Leaving Listen ends it, also while the first block is being prepared.
    whenListenEnds(
      () => this.dispose(),
      () => {
        if (this.stage === 'ready') void this.play();
      }
    );
    this.rank = rank;
    this.silent = true;
    this.shuffled = settings.prefs.listenShuffle;
    // A copy of its own: the player updates it as the pass plays and saves it in IndexedDB.
    this.place = { ...$state.snapshot(place), heard: { ...place.heard } };
    this.lineUp(order);
  }

  /** The pass on the screen, in this order, at the expression it stopped on or before its first one */
  private lineUp(order: PassOrder): void {
    this.list = order.cards;
    this.furthest = order.passed;
    this.track = order.fresh ? -1 : order.from;
    this.fresh = order.fresh;
    this.missed = order.fresh ? order.missed : 0;
    this.resuming = !order.fresh;
    this.opening = order.fresh ? 'welcome' : 'resume.session';
    this.phase = 'opening';
    this.countdown = null;
    this.stage = 'ready';
    this.prepareFirst();
  }

  /** Prepares what Play needs first, so the pass starts at once. With no connection to do it, the screen says so. */
  prepareFirst(): void {
    if (this.stage !== 'ready') return;
    this.problem = null;
    this.warmup?.abort();
    const { signal } = (this.warmup = new AbortController());
    this.introHeardAtStart = settings.prefs.listenIntroHeard;
    const at = { pass: this.passNo, place: this.place };
    this.block(this.list, Math.max(0, this.track), this.opening, false, FIRST_BLOCK, at, new Set(), signal).catch(
      (err: unknown) => {
        // Anything else is explained if Play meets it too: then it is the learner's to know.
        const offline = err instanceof ListenProblem && err.kind === 'offline';
        if (offline && !signal.aborted && this.stage === 'ready') this.problem = { kind: 'offline', language: null };
      }
    );
  }

  // Starting -------------------------------------------------------------------------------------

  /** The audio element, made on a tap and kept from then on */
  private media(): HTMLAudioElement {
    if (this.el) return this.el;
    const el = listenAudio();
    el.preload = 'auto';
    keepPitch(el);
    el.addEventListener('playing', this.onPlaying);
    el.addEventListener('pause', this.onPause);
    el.addEventListener('ended', this.onEnded);
    el.addEventListener('timeupdate', this.tick);
    el.addEventListener('seeking', this.onSeeking);
    el.addEventListener('seeked', this.onSeeked);
    el.addEventListener('error', this.onError);
    this.el = el;
    return el;
  }

  /**
   * Call synchronously from the tap that starts a pass: a moment of silence played inside the tap lets the phone
   * play the pass later, after its first block is ready, without asking for another tap.
   */
  private unlock(): void {
    this.stopSource();
    const el = this.media();
    // The pass may already be loading in its place: then the pause would stop it.
    unlockAudio(el, (url) => {
      if (el.src !== url) return false;
      this.pausing = true;
      return true;
    });
  }

  /** Start from the beginning: a new pass, every missed expression at the front again. Call from the tap. */
  restart(): void {
    if (this.stage === 'starting') return;
    const place = newPlace(newSeed(), Date.now());
    void this.start(() => this.rank(place), place, 'resume.restart');
  }

  /**
   * Starts a pass at `order.from` with an opening: the welcome for a new pass, "picks up where we left off" for a saved
   * place, "from the beginning" after Start from the beginning. Runs inside the tap up to its first wait. The pass on
   * the screen stays there until the new one is made; if it cannot be, the screen says why and Play tries again.
   */
  private async start(
    read: () => Promise<Pick<PassOrder, 'cards' | 'from' | 'passed' | 'missed'> | null>,
    from: PassPlace,
    opening: Opening
  ): Promise<void> {
    // The sound is asked for first, still inside the tap
    this.unlock();
    this.abort?.abort();
    this.discardUpcoming();
    const { signal } = (this.abort = new AbortController());
    this.tapped = performance.now();
    this.silent = true;
    this.stage = 'starting';
    this.problem = null;
    this.phase = 'opening';
    this.countdown = null;
    this.interrupted = this.needsTap = this.waiting = false;
    const place = { ...$state.snapshot(from), heard: { ...from.heard } };
    if (opening === 'resume.restart') this.shuffled = settings.prefs.listenShuffle;
    this.aheadList = null;
    this.narrationFetched = false;
    studyPlayer.stop();
    const pass = ++this.passNo;
    this.heard = new Set();
    this.said = new Set();
    this.unavailable = new Set();
    this.seed = Math.floor(Math.random() * 1_000);
    this.shortEnd = null;
    this.introHeardAtStart = settings.prefs.listenIntroHeard;
    let first: Source;
    let passed: number;
    let missed: number;
    try {
      const order = await read();
      if (!order) throw this.missing();
      ({ passed, missed } = order);
      await this.openRecordings();
      const at = { pass, place };
      first = await this.block(order.cards, order.from, opening, false, FIRST_BLOCK, at, this.said, signal);
    } catch (err) {
      if (!signal.aborted) this.failed(err, opening);
      return;
    }
    if (signal.aborted) return;
    this.place = place;
    this.list = first.cards as string[];
    this.furthest = passed;
    this.missed = missed;
    this.fresh = opening === 'welcome' || opening === 'resume.restart' || (opening === 'none' && this.fresh);
    this.resuming = false;
    this.notedTrack = null;
    this.setUpMediaSession();
    await this.load(first, 0, true);
    // A choice changed while the sound was being prepared
    if (!signal.aborted) this.choicesChanged();
  }

  /** The start failed: the pass that was on the screen waits there for another Play, with the reason */
  private failed(err: unknown, opening: Opening): void {
    const problem = err instanceof ListenProblem ? err : storageProblem(err) ? new ListenProblem('storage') : null;
    this.problem = { kind: problem?.kind ?? 'failed', language: problem?.language ?? null };
    // A saved place that failed to start says, once ready, that it picks up again.
    if (opening === 'resume.session') this.opening = 'resume.retry';
    else if (opening === 'resume.restart' && this.track >= 0) {
      this.opening = 'resume.session';
      this.resuming = true;
    }
    this.stage = 'ready';
    // No connection and recordings not published yet are what the screen explains; the rest are faults (0116)
    if (this.problem.kind === 'storage') usage.fault('space', err, 'listen');
    else if (this.problem.kind !== 'offline' && this.problem.kind !== 'missing') usage.fault('audio', err, 'listen');
  }

  /** The pass's own recording plays for the first time: only now does it count, and take the saved place (0161, 0533) */
  private firstSound(): void {
    this.silent = false;
    if (!settings.prefs.listenStarted) void settings.set('listenStarted', true);
    usage.listen(this.fresh ? 'started' : 'resumed');
    if (this.tapped) usage.listenStart(performance.now() - this.tapped);
    void app.db?.delete('meta', OLD_CHECKPOINT).catch(() => undefined);
    void this.savePlace();
    // Only now does the phone fetch what plays later: nothing competes with the first sound (decision 0128).
    void this.downloadAhead();
  }

  private sound(id: (typeof SOUND_IDS)[number]): Samples {
    let s = this.sounds.get(id);
    if (!s) this.sounds.set(id, (s = toInt16(synthesize(id, SAMPLE_RATE))));
    return s;
  }

  // Building blocks --------------------------------------------------------------------------------

  private samplesOf = (piece: Piece): Samples => {
    if (piece.kind === 'sound') return this.sound(piece.sound);
    if (piece.kind === 'cue') return this.recordings.samples(this.recordings.cue(piece.cue)![0]);
    if (piece.kind === 'clip') return this.recordings.samples(this.recordings.clipsOf(piece.card)![piece.slot][0]);
    throw new Error('listen: silence has no recording');
  };

  private lengthOf = (piece: Piece): number => this.samplesOf(piece).length;

  /** The recordings a script plays: its narration lines and its clips */
  private refsOf(script: Script): ClipRef[] {
    const out: ClipRef[] = [];
    const add = (p: Piece) => {
      const ref =
        p.kind === 'cue'
          ? this.recordings.cue(p.cue)
          : p.kind === 'clip'
            ? this.recordings.clipsOf(p.card)?.[p.slot]
            : undefined;
      if (ref) out.push(ref);
    };
    script.opening.forEach(add);
    for (const track of script.tracks) track.pieces.forEach(add);
    script.closing.forEach(add);
    return out;
  }

  private cardRefs(id: string): ClipRef[] {
    const c = this.recordings.clipsOf(id);
    return c ? [c.term, c.meaning, c.example] : [];
  }

  private currentChoices(introHeard = this.introHeardAtStart): Choices {
    const p = settings.prefs;
    return { think: p.listenThink, speed: p.listenSpeed, guidance: guidanceFor(p.listenGuidance, introHeard) };
  }

  private script(
    cards: readonly string[],
    pass: number,
    from: number,
    to: number,
    opening: Opening,
    announceWait: boolean,
    c: Choices,
    said: ReadonlySet<string>
  ): Script {
    // At the end of a pass: what this session heard, counting the playing block and this one as heard to their end.
    const playing = this.source?.pass === pass ? this.source.from : from;
    const heardAtEnd =
      to >= cards.length ? new Set([...this.heard, ...cards.slice(Math.min(playing, from), to)]).size : null;
    return buildScript({
      cards,
      from,
      to,
      guidance: c.guidance,
      think: c.think,
      opening,
      announceWait,
      heardAtEnd,
      said,
      seed: this.seed,
      has: this.recordings.has
    });
  }

  private assembled(
    script: Script,
    c: Choices,
    where: Pick<Source, 'cards' | 'pass' | 'place' | 'listNo' | 'from' | 'to' | 'opening'>
  ): Source {
    const timeline = layout(script, this.lengthOf, c.speed, SAMPLE_RATE);
    return { ...c, ...where, script, timeline, spans: new HeardSpans() };
  }

  /**
   * One block of a pass from `from`, its recordings downloaded and decoded. An expression whose recordings fail for
   * another reason than no connection moves to the end of the pass, so the next one plays; failing again there, it
   * leaves this visit's pass and stays for another day. Throws when nothing from `from` on can play, and at once with
   * no connection, so the player waits for one.
   */
  private async block(
    cards: readonly string[],
    from: number,
    opening: Opening,
    announceWait: boolean,
    size: number,
    { pass, place }: PassOf,
    said: ReadonlySet<string>,
    signal: AbortSignal
  ): Promise<Source> {
    const listNo = this.listNo;
    let list = [...cards];
    for (;;) {
      if (from >= list.length) throw new ListenProblem(connection.online ? 'failed' : 'offline');
      const ids = list.slice(from, Math.min(list.length, from + size));
      // The narration these expressions will be played with is fetched and decoded in the same breath as their clips
      // (decision 0128), not after them. A failure here is left to the final preparation below, which reports it.
      void this.recordings
        .prepare(
          this.refsOf(
            this.script(list, pass, from, from + ids.length, opening, announceWait, this.currentChoices(), said)
          ),
          signal
        )
        .catch(() => undefined);
      const results = await Promise.allSettled(ids.map((id) => this.recordings.prepare(this.cardRefs(id), signal)));
      if (signal.aborted) throw new DOMException('cancelled', 'AbortError');
      const failed = ids.filter((_, i) => results[i]!.status === 'rejected');
      if (!failed.length) break;
      const reason = (results.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason;
      // With no connection the cards are not at fault: the pass waits for one instead of moving them.
      if (!(reason instanceof ListenProblem) || reason.kind === 'offline') throw reason;
      const later = failed.filter((id) => !this.unavailable.has(id));
      for (const id of failed) this.unavailable.add(id);
      list = [...list.filter((id) => !failed.includes(id)), ...later];
    }
    const to = Math.min(list.length, from + size);
    const c = this.currentChoices();
    const script = this.script(list, pass, from, to, opening, announceWait, c, said);
    await this.recordings.prepare(this.refsOf(script), signal);
    return this.assembled(script, c, { cards: list, pass, place, listNo, from, to, opening });
  }

  /** The same, at once, when everything it needs is decoded already; null otherwise */
  private blockNow(from: number, announceWait: boolean, size: number): Source | null {
    const s = this.source!;
    const cards = this.list;
    const to = Math.min(cards.length, from + size);
    const c = this.currentChoices();
    const script = this.script(cards, s.pass, from, to, 'none', announceWait, c, this.said);
    if (!this.refsOf(script).every((r) => this.recordings.isReady(r[0]))) return null;
    const where = { cards, pass: s.pass, place: s.place, listNo: this.listNo, from, to, opening: 'none' as const };
    return this.assembled(script, c, where);
  }

  private isReady(source: Source): boolean {
    return this.refsOf(source.script).every((r) => this.recordings.isReady(r[0]));
  }

  /**
   * The same source laid out at another speed, with what was heard of it at the same moments: a new speed applies at
   * once (R104), and the expression playing still counts as heard in full
   */
  private atSpeed(s: Source, speed: ListenSpeed): Source {
    const { cards, pass, place, listNo, from, to, opening } = s;
    const next = this.assembled(
      s.script,
      { think: s.think, guidance: s.guidance, speed },
      { cards, pass, place, listNo, from, to, opening }
    );
    next.spans = s.spans.remap((at) => samePlace(s.timeline, next.timeline, at));
    return next;
  }

  /**
   * The block after the playing one, or the first block of the next pass. After Shuffle changed, the pass's new order
   * plays from the next expression.
   */
  private nextOf(s: Source): { pass: number; from: number } {
    const from = s.listNo === this.listNo ? s.to : Math.max(s.from, this.track + 1);
    return from < this.list.length ? { pass: s.pass, from } : { pass: s.pass + 1, from: 0 };
  }

  private matches(u: Upcoming | null, want: { pass: number; from: number }): u is Upcoming {
    const c = this.currentChoices();
    return (
      !!u &&
      u.source.pass === want.pass &&
      u.source.from === want.from &&
      (want.pass !== this.passNo || u.source.listNo === this.listNo) &&
      u.source.think === c.think &&
      u.source.speed === c.speed &&
      u.source.guidance === c.guidance
    );
  }

  /** Downloads, decodes and assembles the block after the playing one, while it plays */
  private ahead(): void {
    const s = this.source;
    const signal = this.abort?.signal;
    if (!s || !signal || this.preparing) return;
    const want = this.nextOf(s);
    if (this.matches(this.upcoming, want)) return;
    this.discardUpcoming();
    const moves = this.moves;
    const choices = this.currentChoices();
    const listNo = this.listNo;
    const nextPass = want.pass !== s.pass;
    this.preparing = (async () => {
      try {
        const { cards, place } = nextPass ? await this.nextPass(s) : { cards: this.list, place: s.place };
        if (!cards.length) throw new ListenProblem('failed');
        const changedWait = !nextPass && this.currentChoices().think !== s.think;
        const opening: Opening = nextPass ? 'resume.replay' : 'none';
        const said = nextPass ? new Set<string>() : this.said;
        const at = { pass: want.pass, place };
        const source = await this.block(cards, want.from, opening, changedWait, BLOCK, at, said, signal);
        if (signal.aborted || moves !== this.moves || this.source !== s) return;
        await this.ready(source, signal);
        const wav = assemble(source.timeline, this.samplesOf, 0);
        this.upcoming = { source, wav, url: URL.createObjectURL(wav) };
      } catch {
        // The pass's new order after Shuffle cannot be prepared now (no connection): it plays on as it was.
        if (!nextPass && listNo !== s.listNo && listNo === this.listNo && this.source === s) this.keepOrder(s);
        /* otherwise the block is built again when it is needed, and says so if it still cannot be */
      } finally {
        this.preparing = null;
      }
      const now = this.source;
      if (!now || this.abort?.signal !== signal) return;
      this.forgetUnused();
      // Built for a block that is no longer the next one (a jump, a changed choice or order, the next expression
      // after Shuffle): build that one. A block that failed for the same reason is not tried again here; the end of
      // the playing block tries it again.
      const c = this.currentChoices();
      const next = this.nextOf(now);
      const moved =
        now !== s ||
        c.think !== choices.think ||
        c.speed !== choices.speed ||
        c.guidance !== choices.guidance ||
        this.listNo !== listNo ||
        next.pass !== want.pass ||
        next.from !== want.from;
      if (moved && !this.matches(this.upcoming, next)) this.ahead();
    })();
  }

  /** Decodes again what a source plays, if the phone let go of some of it meanwhile */
  private async ready(source: Source, signal: AbortSignal): Promise<void> {
    if (!this.isReady(source)) await this.recordings.prepare(this.refsOf(source.script), signal);
  }

  /**
   * The next pass after the playing one: a new seed, and everything of this pass counted as heard, so its missed
   * expressions are not at the front again. Kept to the cards that have their recordings.
   */
  private async nextPass(s: Source): Promise<{ cards: string[]; place: PassPlace }> {
    const now = Date.now();
    const heard = { ...s.place.heard };
    for (const id of this.list) if (!((heard[id] ?? 0) > s.place.startedAt)) heard[id] = now;
    const place = newPlace(newSeed(), now, heard);
    this.shuffled = settings.prefs.listenShuffle;
    const order = await this.rank(place).catch(() => null);
    const cards = (order?.cards ?? []).filter(this.playable);
    return { cards: cards.length ? cards : [...this.list], place };
  }

  /** The pass goes on in the order the playing block has, as before Shuffle changed */
  private keepOrder(s: Source): void {
    this.list = s.cards as string[];
    this.listNo = s.listNo;
    this.aheadList = null;
    this.refreshPending();
  }

  /** After Shuffle changed: what is left of the pass, in its new order, plays from the next expression */
  private async reorder(): Promise<void> {
    const s = this.source;
    const shuffle = settings.prefs.listenShuffle;
    this.shuffled = shuffle;
    const track = this.track;
    const current = this.list[track] ?? null;
    const order = await this.rank(placeOf(this.place, current, Date.now())).catch(() => null);
    if (this.source !== s && this.source?.pass !== s?.pass) return;
    if (this.shuffled !== shuffle) return;
    // One missed expression still to come, or none, has no other order
    const change: OrderChange | null = !order ? 'kept' : order.missedAfter > 1 ? 'next' : shuffle ? 'nothing' : null;
    // Before the first expression the list is all still to come: its order has nothing to explain.
    this.orderChange = change && (track >= 0 || s) ? { kind: change, track } : null;
    if (!order) return;
    // What has played up to the expression playing stays as it was.
    const keepTo = this.track >= 0 ? this.track + 1 : this.furthest;
    const kept = this.list.slice(0, keepTo);
    const keep = new Set(kept);
    const list = [...kept, ...order.cards.slice(order.passed).filter((id) => !keep.has(id) && this.playable(id))];
    if (list.length === this.list.length && list.every((id, i) => id === this.list[i])) return;
    this.list = list;
    this.listNo++;
    this.aheadList = null;
    if (this.furthest > keepTo) this.furthest = keepTo;
    this.refreshPending();
    this.discardUpcoming();
    this.ahead();
    if (this.track < 0) this.prepareFirst();
  }

  private discardUpcoming(): void {
    if (this.upcoming && this.upcoming.url !== this.url) URL.revokeObjectURL(this.upcoming.url);
    this.upcoming = null;
  }

  /** Lets go of decoded recordings that neither the playing block nor the next one needs */
  private forgetUnused(): void {
    const keep = new Set<string>();
    for (const s of [this.source, this.upcoming?.source]) if (s) for (const r of this.refsOf(s.script)) keep.add(r[0]);
    this.recordings.keep(keep);
  }

  /**
   * Downloads the narration as one set, then the pass ahead in batches of ten, each in digest order, so it plays on
   * where there is no signal: up to about an hour ahead, or twenty expressions where mobile data is not allowed. What
   * was downloaded for this list is not asked for again; a batch that could not all be fetched is tried again at the
   * next expression.
   */
  private async downloadAhead(): Promise<void> {
    const signal = this.abort?.signal;
    if (!signal || this.downloading) return;
    this.downloading = true;
    try {
      if (!this.narrationFetched)
        this.narrationFetched = await this.recordings.download(this.recordings.narrationRefs(), signal);
      while (!signal.aborted) {
        const list = this.list;
        if (this.aheadList !== list) {
          this.aheadList = list;
          this.aheadTo = 0;
        }
        const at = Math.max(0, this.track);
        const next = Math.max(this.aheadTo, at + 1);
        if (next >= list.length || next - at > (mayUseData() ? AHEAD_MOST : AHEAD_ALWAYS)) break;
        const batch = list.slice(next, next + BATCH).flatMap((id) => this.cardRefs(id));
        const all = await this.recordings.download(
          batch.sort((a, b) => (a[1] < b[1] ? -1 : 1)),
          signal
        );
        if (!all) break;
        if (this.aheadList === list) this.aheadTo = next + BATCH;
      }
    } finally {
      this.downloading = false;
    }
  }

  // Playing a source -------------------------------------------------------------------------------

  /**
   * Plays a source from a sample offset, or holds it there paused. The element always starts at its own beginning:
   * the recording is assembled from that offset (listen-media.ts), so playback never depends on a media seek. A block
   * assembled ahead brings its recording.
   */
  private async load(next: Source, at: number, play: boolean, made?: Upcoming): Promise<void> {
    const generation = ++this.loadGeneration;
    const signal = this.abort?.signal;
    if (signal && !(made && at === 0) && !this.isReady(next)) {
      try {
        await this.ready(next, signal);
      } catch {
        if (generation !== this.loadGeneration || signal.aborted) return;
        // Its recordings are gone from the phone and cannot be fetched now: Resume tries again.
        this.waiting = true;
        this.stage = 'paused';
        return;
      }
      if (generation !== this.loadGeneration) return;
    }
    const stageAtStart = this.stage;
    const el = this.media();
    const current = this.source;
    if (current && !el.paused) current.spans.reach(this.at());
    this.collect();
    this.holdStill();
    // Within the same recording this is a jump: what plays next is a new span.
    if (next === current) next.spans.cut();
    const from = Math.max(0, Math.min(at, next.timeline.length - 1));
    const wav = made && from === 0 ? made.wav : assemble(next.timeline, this.samplesOf, from);
    if (made && this.upcoming === made) this.upcoming = null;
    this.source = next;
    this.base = from;
    this.loading = true;
    this.enter(next);
    for (let attempt = 0; attempt < LOAD_ATTEMPTS; attempt++) {
      if (attempt) await pause(LOAD_RETRY_MS * 2 ** (attempt - 1));
      if (generation !== this.loadGeneration) return;
      // WebKit can still be reading valid bytes of the previous WAV after src changes (0326).
      // Release it when the replacement is known, refused or the visit ends.
      const old = this.url;
      this.url = attempt === 0 && made && from === 0 ? made.url : URL.createObjectURL(wav);
      el.defaultPlaybackRate = next.speed;
      el.src = this.url;
      const ready = await loaded(el, signal);
      if (old && old !== this.url) URL.revokeObjectURL(old);
      if (ready || generation !== this.loadGeneration) break;
    }
    if (generation !== this.loadGeneration) return;
    this.loading = false;
    el.playbackRate = next.speed;
    this.wait = next.think;
    this.position(at);
    this.refreshPending();
    // A Pause pressed while the recording was loading (or loaded again after a refusal) wins over this load's play.
    const pausedMeanwhile = stageAtStart !== 'paused' && this.stage === 'paused';
    if (play && !pausedMeanwhile) await this.playMedia();
    else this.stage = 'paused';
    if (!this.preparing) this.forgetUnused();
    this.ahead();
  }

  /**
   * A block of another pass becomes the pass. A block of the same pass in its latest order (with expressions moved to
   * its end, or after Shuffle changed) becomes its list; a block of an older order (the playing one at a new speed)
   * leaves the new order in place.
   */
  private enter(next: Source): void {
    if (next.pass === this.passNo) {
      if (next.listNo === this.listNo && next.cards !== this.list) this.list = next.cards as string[];
      return;
    }
    // The pass before it played to its end, or Next went past its last expression: all of it counts as heard, and
    // the new pass begins now.
    const now = Date.now();
    markHeard(this.place, this.list, this.furthest, this.list.length, now);
    Object.assign(next.place.heard, this.place.heard);
    next.place.startedAt = now;
    this.place = next.place;
    this.list = next.cards as string[];
    this.listNo = next.listNo;
    this.aheadList = null;
    usage.listen('finished');
    this.passNo = next.pass;
    this.furthest = 0;
    // Everything the pass before missed has just been heard.
    this.missed = 0;
    this.track = -1;
    this.notedTrack = null;
    this.said = new Set();
    void this.savePlace();
  }

  /** Pauses the element without it counting as an interruption */
  private holdStill(): void {
    const el = this.el;
    if (el && !el.paused) {
      this.pausing = true;
      el.pause();
    }
  }

  private async playMedia(): Promise<void> {
    const el = this.media();
    this.needsTap = false;
    // A pause event this player asked for before loading a source never arrives: the new load cancelled it.
    this.pausing = false;
    try {
      await el.play();
      // Ended or paused before playing began: what stopped it has set the stage already (R49).
      if (el.paused) return;
      this.interrupted = false;
      this.stage = 'playing';
    } catch (err) {
      const name = (err as DOMException)?.name;
      if (name === 'AbortError') return;
      this.stage = 'paused';
      if (name === 'NotAllowedError') {
        this.needsTap = true;
        this.tapped = 0;
      } else {
        this.interrupted = true;
        usage.fault('audio', err, 'listen');
      }
    }
  }

  /** Counts the expressions the session played in full */
  private collect(): void {
    const s = this.source;
    if (s) addHeard(this.heard, s.timeline.tracks, s.spans.list(), SAMPLE_RATE);
  }

  /** Moves on from a block that ended: to the next block, or to the next pass. Waits for it when it is not ready. */
  private async continueAfter(s: Source): Promise<void> {
    const want = this.nextOf(s);
    if (!this.matches(this.upcoming, want)) {
      this.ahead();
      await this.preparing;
    }
    if (this.source !== s) return;
    if (this.matches(this.upcoming, want)) {
      await this.load(this.upcoming.source, 0, this.stage === 'playing', this.upcoming);
      return;
    }
    // Not on the phone, and no connection to fetch it: Resume tries again.
    this.waiting = true;
    this.stage = 'paused';
    void this.savePlace();
  }

  // Following playback -----------------------------------------------------------------------------

  private at(): number {
    const s = this.source;
    if (!s || !this.el) return 0;
    return Math.min(s.timeline.length, this.base + Math.round(this.el.currentTime * SAMPLE_RATE));
  }

  private onPlaying = (): void => {
    const s = this.source;
    // A late event from before the element stopped again says nothing about now (R49).
    if (!s || this.el!.paused) return;
    if (this.silent && this.el!.currentSrc === this.url) this.firstSound();
    s.spans.begin(this.at());
    this.stage = 'playing';
    this.interrupted = false;
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
    this.loop();
  };

  private onPause = (): void => {
    const el = this.el!;
    // A late event from before the element played again says nothing about now.
    if (!el.paused) return;
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
    if (this.pausing) {
      this.pausing = false;
      return;
    }
    if (el.ended || !this.source) return;
    // Paused by something else: a call, another app taking the audio, headphones unplugged.
    this.source.spans.reach(this.at());
    this.stage = 'paused';
    this.interrupted = true;
    void this.savePlace();
  };

  private onSeeking = (): void => {
    this.source?.spans.seek(this.at(), SAME_MOMENT);
  };

  private onSeeked = (): void => {
    const s = this.source;
    if (s && this.el && !this.el.paused) s.spans.begin(this.at());
    this.tick();
  };

  private onEnded = (): void => {
    const s = this.source;
    if (!s) return;
    const at = this.at();
    if (s.timeline.length - at > END_SLACK) return this.endedEarly(s, at);
    s.spans.reach(s.timeline.length);
    void this.continueAfter(s);
  };

  /**
   * The element ended its recording long before the recording does (R49). That is not the end of the block: the
   * recording is loaded again from that moment and plays on. Ended again at the same moment every time, the learner is
   * told, the recording waits there, and Resume plays it.
   */
  private endedEarly(s: Source, at: number): void {
    const again = !!this.shortEnd && Math.abs(at - this.shortEnd.at) < SAMPLE_RATE;
    this.shortEnd = { at, times: again ? this.shortEnd!.times + 1 : 1 };
    s.spans.reach(at);
    if (this.shortEnd.times < LOAD_ATTEMPTS) {
      void this.load(s, at, true);
      return;
    }
    this.stage = 'paused';
    this.interrupted = true;
    void this.savePlace();
    void this.load(s, at, false);
  }

  private onError = (): void => {
    if (!this.source || this.stage === 'idle' || this.loading) return;
    usage.fault('audio', mediaFault(this.el?.error), 'listen');
    this.stage = 'paused';
    this.interrupted = true;
  };

  /** Follows the screen at display rate while it is visible; timeupdate events follow it otherwise */
  private loop(): void {
    cancelAnimationFrame(this.frame);
    const step = () => {
      if (this.stage !== 'playing') return;
      this.tick();
      this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }

  private tick = (): void => {
    const s = this.source;
    const el = this.el;
    if (!s || !el || this.moving) return;
    const at = this.at();
    if (!el.paused) s.spans.reach(at);
    this.position(at);
    if (!el.paused) this.handOff(at);
  };

  /** What the screen shows for a moment of the source */
  private position(at: number): void {
    const s = this.source;
    if (!s) return;
    const tl = s.timeline;
    const i = trackAt(tl, at);
    // A new pass opens on its introduction; one that goes on opens on the expression it goes on from (0533).
    const introduced = s.opening === 'welcome' || s.opening === 'resume.restart' || s.opening === 'resume.replay';
    const track = i >= 0 ? tl.tracks[i]!.index : at >= tl.openingEnd ? s.to - 1 : introduced ? -1 : s.from;
    if (track !== this.notedTrack) {
      this.notedTrack = track;
      if (track !== this.track) this.track = track;
      this.showNowPlaying();
      if (track > this.furthest) {
        markHeard(this.place, this.list, this.furthest, track, Date.now());
        this.furthest = track;
      }
      this.refreshPending();
      if (track >= 0) {
        void this.savePlace();
        void this.downloadAhead();
      }
    }
    const phase = phaseAt(tl, at);
    if (phase !== this.phase) this.phase = phase;
    const countdown = i >= 0 ? secondsToMeaning(tl, tl.tracks[i]!, at) : null;
    if (countdown !== this.countdown) this.countdown = countdown;
    // Landmarks are said once a pass; the guided introduction, once ever (then Minimal by default).
    const piece = tl.placed.find((p) => at >= p.start && at < p.end)?.piece;
    if (piece?.kind === 'cue' && piece.cue.startsWith('progress.')) this.said.add(piece.cue);
    if (s.opening === 'welcome' && s.guidance === 'guided' && at >= tl.openingEnd) this.introDone();
  }

  private introDone(): void {
    if (!settings.prefs.listenIntroHeard) void settings.set('listenIntroHeard', true);
  }

  // Choices ----------------------------------------------------------------------------------------

  /**
   * Call after the learner changes a choice. A new speed applies at once (R104); time to think, guidance and Shuffle
   * apply from the next expression.
   */
  choicesChanged(): void {
    if (this.stage === 'idle') return;
    if (this.source && settings.prefs.listenSpeed !== this.source.speed) this.respeed();
    // While the first sound is being prepared nothing changes its order: `start` calls this again once it is made.
    if (this.stage === 'starting' && !this.source) return;
    if (settings.prefs.listenShuffle !== this.shuffled) this.reordering = this.reorder();
    this.refreshPending();
    if (!this.matches(this.upcoming, this.source ? this.nextOf(this.source) : { pass: -1, from: -1 })) {
      this.discardUpcoming();
      this.ahead();
    }
  }

  private refreshPending(): void {
    const s = this.source;
    if (!s) return;
    const c = this.currentChoices();
    this.pending = c.think !== s.think || c.speed !== s.speed || c.guidance !== s.guidance || s.listNo !== this.listNo;
  }

  /**
   * The playing recording at the new speed, from the same moment, playing or paused as it was (R104). While a block is
   * being built or loaded, or the phone let go of some of its recordings, the speed applies from the next expression.
   */
  private respeed(): void {
    const s = this.source;
    if (!s || this.moving || this.loading || !this.isReady(s)) return;
    const speed = settings.prefs.listenSpeed;
    const at = this.at();
    if (this.el && !this.el.paused) s.spans.reach(at);
    const next = this.atSpeed(s, speed);
    void this.load(next, samePlace(s.timeline, next.timeline, at), this.stage === 'playing');
  }

  /**
   * In the silence that closes the introduction or an expression: the next block when this one ends there, or a
   * source built with a changed choice, so no word is cut. Not ready at that moment, a change waits for the next
   * expression, and the next block follows when the recording ends.
   */
  private handOff(at: number): void {
    const s = this.source;
    if (this.swapping || !s) return;
    const tl = s.timeline;
    const i = trackAt(tl, at);
    const [boundary, next] =
      at < tl.openingEnd ? [tl.openingEnd, s.from] : i >= 0 ? [tl.tracks[i]!.end, tl.tracks[i]!.index + 1] : [-1, -1];
    if (next < 0 || next >= this.list.length) return;
    const endOfBlock = next === s.to;
    if (!this.pending && !endOfBlock) return;
    const closing = tl.placed.find((p) => p.end === boundary && p.start < p.end);
    if (!closing || closing.piece.kind !== 'beat' || at < closing.start) return;
    let swap: { source: Source; made?: Upcoming } | null = null;
    // The next block, or after Shuffle changed, the pass's new order from the next expression
    if (this.matches(this.upcoming, { pass: s.pass, from: next }))
      swap = { source: this.upcoming.source, made: this.upcoming };
    else if (this.pending) {
      const changedWait = this.currentChoices().think !== s.think;
      const built = this.blockNow(next, changedWait, endOfBlock ? BLOCK : s.to - next);
      if (built) swap = { source: built };
    }
    if (!swap) return;
    this.swapping = true;
    void this.load(swap.source, 0, true, swap.made).finally(() => (this.swapping = false));
  }

  // Transport --------------------------------------------------------------------------------------

  /** Play and Pause. Call from the tap: the phone lets the pass play once its first expression is ready. */
  toggle(): void {
    if (this.stage === 'playing') this.pause();
    else void this.play();
  }

  pause(): void {
    if (this.stage !== 'playing') return;
    this.holdStill();
    this.source?.spans.reach(this.at());
    this.stage = 'paused';
    void this.savePlace();
  }

  /**
   * Starts the pass on the screen, or plays on from exactly where it stopped, after a pause, an interruption or a wait
   * for the next expressions
   */
  async play(): Promise<void> {
    if (this.stage === 'ready') {
      const read = async () => {
        await this.reordering;
        return { cards: this.list, from: Math.max(0, this.track), passed: this.furthest, missed: this.missed };
      };
      return this.start(read, this.place, this.opening);
    }
    const s = this.source;
    if (!s || this.stage === 'playing' || this.stage === 'starting') return;
    studyPlayer.stop();
    if (this.waiting) {
      this.waiting = false;
      this.stage = 'playing';
      await this.continueAfter(s);
      return;
    }
    // A recording the element refused is loaded again, from where it stood.
    if (this.el?.error) await this.load(s, this.at(), true);
    else await this.playMedia();
  }

  /** The next expression, from its cue; on the last, the next pass begins */
  next(): void {
    void this.jump(this.track + 1);
  }

  /** The previous expression, from its cue; on the first, that one again */
  previous(): void {
    void this.jump(Math.max(0, this.track - 1));
  }

  /**
   * An expression from the list sheet, from its cue, keeping play or pause. Past the last: the next pass. Before the
   * pass has played, the screen goes there in silence and Play starts it from its cue.
   */
  async jump(index: number): Promise<void> {
    if (this.stage === 'ready') {
      if (index < 0 || index >= this.list.length || index === this.track) return;
      this.track = index;
      this.resuming = false;
      this.opening = 'none';
      return this.prepareFirst();
    }
    const s = this.source;
    const signal = this.abort?.signal;
    if (!s || !signal || index < 0) return;
    const play = this.stage === 'playing' || this.waiting;
    this.waiting = false;
    this.collect();
    const moves = ++this.moves;
    const nextPass = index >= this.list.length;
    const want = nextPass ? { pass: s.pass + 1, from: 0 } : { pass: s.pass, from: index };
    if (this.matches(this.upcoming, want)) return this.load(this.upcoming.source, 0, play, this.upcoming);
    this.holdStill();
    this.moving = true;
    if (!nextPass) {
      this.track = index;
      this.showNowPlaying();
    }
    try {
      const { cards, place } = nextPass ? await this.nextPass(s) : { cards: this.list, place: s.place };
      const changedWait = !nextPass && this.currentChoices().think !== s.think;
      const said = nextPass ? new Set<string>() : this.said;
      const opening: Opening = nextPass ? 'resume.replay' : 'none';
      const at = { pass: want.pass, place };
      const block = await this.block(cards, want.from, opening, changedWait, BLOCK, at, said, signal);
      if (moves !== this.moves || signal.aborted) return;
      this.moving = false;
      this.discardUpcoming();
      await this.load(block, 0, play);
    } catch {
      if (moves !== this.moves || signal.aborted) return;
      this.moving = false;
      this.waiting = true;
      this.stage = 'paused';
    }
  }

  /** During the wait: the meaning now. Future waits stay as chosen. */
  hearMeaningNow(): void {
    const s = this.source;
    if (!s || this.phase !== 'think') return;
    const t = s.timeline.tracks.find((x) => x.index === this.track);
    if (t) void this.load(s, t.reveal, this.stage === 'playing');
  }

  /** From the introduction straight to the first expression */
  skipIntro(): void {
    const s = this.source;
    if (!s || this.track >= 0) return;
    if (s.opening === 'welcome' && s.guidance === 'guided') this.introDone();
    void this.load(s, s.timeline.openingEnd, this.stage === 'playing');
  }

  /** After an interruption: the current expression again from its cue */
  async restartExpression(): Promise<void> {
    const s = this.source;
    const signal = this.abort?.signal;
    if (!s || !signal) return;
    const from = Math.max(0, this.track);
    const changedWait = this.currentChoices().think !== s.think;
    const moves = ++this.moves;
    try {
      const block = await this.block(
        this.list,
        from,
        'resume.interrupted',
        changedWait,
        BLOCK,
        { pass: s.pass, place: s.place },
        this.said,
        signal
      );
      if (moves === this.moves) await this.load(block, 0, true);
    } catch {
      /* still interrupted: Resume and Restart expression stay */
    }
  }

  // Lock screen ------------------------------------------------------------------------------------

  private setUpMediaSession(): void {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    this.showNowPlaying();
    const handlers: [MediaSessionAction, () => void][] = [
      ['play', () => void this.play()],
      ['pause', () => this.pause()],
      ['previoustrack', () => this.previous()],
      ['nexttrack', () => this.next()]
    ];
    for (const [action, handler] of handlers) {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        /* an action this browser does not support */
      }
    }
  }

  /** The expression playing on the lock screen, or Listen before the first one (decision 0102) */
  private showNowPlaying(): void {
    if (!('mediaSession' in navigator) || !this.abort) return;
    const id = this.track >= 0 ? this.list[this.track] : undefined;
    navigator.mediaSession.metadata = new MediaMetadata(
      nowPlaying(id ? card(id)?.t : undefined, t('listen'), t('appName'))
    );
  }

  private clearMediaSession(): void {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    for (const action of ['play', 'pause', 'previoustrack', 'nexttrack'] as MediaSessionAction[]) {
      try {
        ms.setActionHandler(action, null);
      } catch {
        /* not supported */
      }
    }
    ms.metadata = null;
    ms.playbackState = 'none';
  }

  // Saved place ------------------------------------------------------------------------------------

  /** Where the pass stands, so Listen picks up there after the app closes. Before its first sound, the old one stays. */
  private async savePlace(): Promise<void> {
    const db = app.db;
    if (this.silent || !db || !this.list.length) return;
    await db.setMeta(PLACE, placeOf(this.place, this.list[this.track] ?? null, Date.now())).catch(() => undefined);
  }

  /** The place the pass stopped at, as saved on this phone; a place saved before decision 0099 is not read */
  async savedPlace(): Promise<PassPlace | null> {
    return validPlace(await app.db?.meta<unknown>(PLACE).catch(() => undefined));
  }

  // Ending -----------------------------------------------------------------------------------------

  private stopSource(): void {
    cancelAnimationFrame(this.frame);
    this.loadGeneration++;
    this.moves++;
    this.holdStill();
    this.pausing = false;
    this.loading = false;
    this.moving = false;
    if (this.el) {
      this.el.removeAttribute('src');
      this.el.load();
    }
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null;
    this.source = null;
  }

  /**
   * Stops everything at once: sound, downloads, lock screen controls; the saved place stays. What the screen shows stays
   * too, for the moment it takes to leave, until `show` puts the next pass in its place.
   */
  dispose(): void {
    this.abort?.abort();
    this.abort = null;
    this.warmup?.abort();
    this.warmup = null;
    this.englishAudio = false;
    this.stopSource();
    this.discardUpcoming();
    this.clearMediaSession();
    this.silent = true;
    this.recordings.clear();
    this.stage = 'idle';
    this.problem = null;
    this.interrupted = false;
    this.needsTap = false;
    this.waiting = false;
    this.pending = false;
    this.orderChange = null;
  }
}

/** True once the element knows the new recording’s length. Leaving Listen also settles a pending read. */
function loaded(el: HTMLAudioElement, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) return Promise.resolve(false);
  if (el.currentSrc === el.src && el.readyState >= HTMLMediaElement.HAVE_METADATA) return Promise.resolve(true);
  return new Promise((resolve) => {
    const done = (event: Event) => {
      el.removeEventListener('loadedmetadata', done);
      el.removeEventListener('error', done);
      signal?.removeEventListener('abort', done);
      resolve(event.type === 'loadedmetadata');
    };
    el.addEventListener('loadedmetadata', done);
    el.addEventListener('error', done);
    signal?.addEventListener('abort', done);
  });
}

/** Whether files far ahead may come over mobile data: always where the phone does not say, else as Settings says */
function mayUseData(): boolean {
  const type = (navigator as Navigator & { connection?: { type?: string } }).connection?.type;
  return type !== 'cellular' || settings.prefs.bulkOnMobileData;
}

function storageProblem(err: unknown): boolean {
  return (err as DOMException)?.name === 'QuotaExceededError';
}

export const listen = new ListenPlayer();
