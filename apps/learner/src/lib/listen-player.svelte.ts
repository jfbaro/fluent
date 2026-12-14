/**
 * Listen's player (decisions 0050, 0051 and 0071). Plays the pass hands-free in one long-lived audio element, so it
 * keeps going with the screen locked, as a chain of recordings a few minutes long that the phone assembles while it
 * plays.
 *
 * Starting: the first recording holds the opening and the first expression only, so it plays about a second after the
 * tap, or at once when its files are already on the phone (the first screen prepares them while it is open).
 *
 * Playing: a source is the script of one block of the pass (listen-script.ts), laid out (listen-timeline.ts) and
 * assembled (listen-media.ts). While it plays, the next block is downloaded, decoded and assembled; the player swaps
 * to it in the silence that ends the block's last expression, the moment a changed choice (time to think, speed,
 * guidance) also takes effect. Previous, Next and the list sheet build a block from there; Hear meaning now and Skip
 * intro move within it. The end of a pass starts the next one. Files further ahead are downloaded a few at a time, so
 * the pass plays on where there is no signal.
 *
 * Privacy: the requests are the same static files Study reads. The narration is fetched as one set, the clips ahead in
 * batches of ten in digest order. Which expressions were heard in full is kept in memory only, for the spoken summary;
 * the place in the pass stays in the account's own database on the phone. Nothing here becomes a rating, a review or
 * a statistic.
 */
import type { ClipRef } from '@fluent/shared/catalog';
import type { ListenLocale } from '@fluent/shared/release';
import { app } from './app.svelte.ts';
import { keepPitch, player as studyPlayer } from './audio.svelte.ts';
import { uiLanguage, t } from './i18n.svelte.ts';
import { guidanceFor, type Guidance, type ListenSpeed, type ThinkSeconds } from './listen-choices.ts';
import { addHeard, HeardSpans } from './listen-count.ts';
import { whenListenEnds } from './listen-entry.ts';
import { mediaFault } from './faults.ts';
import {
  assemble,
  estimatedSamples,
  ListenProblem,
  SAMPLE_RATE,
  toInt16,
  type ProblemKind,
  type Samples
} from './listen-media.ts';
import { placeOf, type PassOrder, type PassPlace } from './listen-pass.ts';
import { Recordings } from './listen-recordings.ts';
import { buildScript, instructions, type Opening, type Phase, type Piece, type Script } from './listen-script.ts';
import { synthesize } from './listen-sounds.ts';
import { layout, phaseAt, seconds, secondsToMeaning, trackAt, type Timeline } from './listen-timeline.ts';
import { settings } from './settings.svelte.ts';
import { usage } from './usage.ts';
import { unlockAudio } from './wav.ts';

/** The playlist as the first screen shows it, before Play */
export interface ListenPlan {
  /** Cards that can play, hardest first */
  cards: string[];
  /** Cards of the playlist left out because one of their recordings is not published yet */
  leftOut: number;
  /** Real seconds of a whole pass at the chosen speed and wait */
  seconds: number;
}

export type Stage = 'idle' | 'starting' | 'problem' | 'playing' | 'paused';

interface Choices {
  think: ThinkSeconds;
  speed: ListenSpeed;
  guidance: Guidance;
}

interface Source extends Choices {
  script: Script;
  timeline: Timeline;
  /** The pass this block belongs to, in playing order, and which pass of this visit it is */
  cards: readonly string[];
  pass: number;
  /** Tracks from `from` to `to` (exclusive) */
  from: number;
  to: number;
  opening: Opening;
  spans: HeardSpans;
  /** "Replay instructions": a short recording played before returning to the session */
  interlude: boolean;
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
/** Expressions downloaded per batch, and how far ahead the pass downloads even where mobile data is not allowed */
const BATCH = 10;
const AHEAD_ALWAYS = 20;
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

  /** Why the pass could not start, while stage is 'problem' */
  problem = $state<{ kind: ProblemKind; language: ListenLocale | null } | null>(null);
  /** The pass, in playing order */
  list = $state.raw<string[]>([]);
  /** Expressions of the pass before this index have played or were passed */
  furthest = $state(0);
  /** Index in the list of the expression playing; -1 during the introduction */
  track = $state(-1);
  /** The track the saved place and `furthest` last took in; Previous, Next and the list show theirs at once */
  private notedTrack: number | null = null;
  phase = $state<Phase>('opening');
  /** Whole seconds before the meaning, during the wait */
  countdown = $state<number | null>(null);
  /** The wait of the expression playing, in seconds */
  wait = $state<ThinkSeconds>(10);
  /** Playback stopped without the learner (a call, another app); Resume and Restart expression are offered */
  interrupted = $state(false);
  /** The phone refused to play without a fresh tap */
  needsTap = $state(false);
  /** The next expressions are not on the phone and cannot be downloaded now; Resume tries again */
  waiting = $state(false);
  /** A choice changed and applies from the next expression */
  pending = $state(false);

  private el: HTMLAudioElement | null = null;
  private url: string | null = null;
  /** The sample of the source where the element's own time 0 is (see load) */
  private base = 0;
  private source: Source | null = null;
  private returnTo: { source: Source; at: number; play: boolean } | null = null;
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
  /** Lives as long as the visit: ends block building and downloads ahead */
  private abort: AbortController | null = null;
  /** Prepares the first block while the first screen is open */
  private warmup: AbortController | null = null;
  private recordings = new Recordings();
  private sounds = new Map<string, Samples>();
  /** Gives the playlist of now, hardest first, for the next pass */
  private rank: () => Promise<string[]> = async () => [];

  // This visit
  private passNo = 0;
  private heard = new Set<string>();
  private said = new Set<string>();
  /** Expressions whose recordings could not be fetched this visit: once moved back, they are dropped */
  private unavailable = new Set<string>();
  private seed = 0;
  private introHeardAtStart = false;

  // Planning -------------------------------------------------------------------------------------

  private meaningLanguage(): ListenLocale {
    return settings.prefs.explanations;
  }

  /**
   * Checks the playlist against the published recordings: which cards can play and how long a pass lasts. Throws
   * ListenProblem when the interface or Meaning language has no recordings yet, or when no card has all of its own.
   */
  async plan(ids: readonly string[]): Promise<ListenPlan> {
    const meaning = this.meaningLanguage();
    await this.recordings.open(uiLanguage(), meaning);
    const cards = ids.filter((id) => this.recordings.clipsOf(id));
    if (!cards.length) throw new ListenProblem('missing', meaning === 'en' ? 'en' : meaning);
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
    return {
      cards,
      leftOut: ids.length - cards.length,
      seconds: seconds(layout(script, lengthOf, c.speed, SAMPLE_RATE))
    };
  }

  /** Prepares what Play needs first while the first screen is open, so the pass starts at once */
  preload(order: PassOrder, opening: Opening): void {
    if (this.resumable) return;
    this.warmup?.abort();
    const warmup = (this.warmup = new AbortController());
    this.introHeardAtStart = settings.prefs.listenIntroHeard;
    void this.block(order.cards, order.from, opening, false, FIRST_BLOCK, this.passNo, new Set(), warmup.signal).catch(
      () => undefined
    );
  }

  // Starting -------------------------------------------------------------------------------------

  /** The audio element, created on the learner's tap and kept for the whole visit */
  private media(): HTMLAudioElement {
    if (this.el) return this.el;
    const el = new Audio();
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
  unlock(): void {
    this.stopSource();
    const el = this.media();
    // The pass may already be loading in its place: then the pause would stop it.
    unlockAudio(el, (url) => {
      if (el.src !== url) return false;
      this.pausing = true;
      return true;
    });
  }

  /**
   * Starts the pass at `order.from` with an opening: the welcome for a new pass, "picks up where we left off" for a
   * saved place, "from the beginning" after Start from the beginning. `rank` gives the playlist of the next pass.
   */
  async start(order: PassOrder, opening: Opening, rank: () => Promise<string[]>): Promise<boolean> {
    this.stopSource();
    this.abort?.abort();
    this.discardUpcoming();
    const abort = (this.abort = new AbortController());
    // Leaving Listen while the first block is being prepared stops it there.
    whenListenEnds(() => this.dispose());
    this.stage = 'starting';
    this.problem = null;
    this.waiting = false;
    this.rank = rank;
    studyPlayer.stop();
    this.passNo++;
    this.heard = new Set();
    this.said = new Set();
    this.unavailable = new Set();
    this.seed = Math.floor(Math.random() * 1_000);
    this.shortEnd = null;
    this.track = -1;
    this.notedTrack = null;
    this.introHeardAtStart = settings.prefs.listenIntroHeard;
    let first: Source;
    try {
      await this.recordings.open(uiLanguage(), this.meaningLanguage());
      first = await this.block(
        order.cards,
        order.from,
        opening,
        false,
        FIRST_BLOCK,
        this.passNo,
        this.said,
        abort.signal
      );
    } catch (err) {
      if (abort.signal.aborted) return false;
      const problem = err instanceof ListenProblem ? err : storageProblem(err) ? new ListenProblem('storage') : null;
      this.problem = { kind: problem?.kind ?? 'failed', language: problem?.language ?? null };
      this.stage = 'problem';
      // No connection and recordings not published yet are what the screen explains; the rest are faults (0116)
      if (this.problem.kind === 'storage') usage.fault('space', err, 'listen');
      else if (this.problem.kind !== 'offline' && this.problem.kind !== 'missing') usage.fault('audio', err, 'listen');
      return false;
    }
    if (abort.signal.aborted) return false;
    this.list = first.cards as string[];
    this.furthest = order.passed;
    if (!settings.prefs.listenStarted) void settings.set('listenStarted', true);
    usage.listen(order.fresh || opening === 'resume.restart' ? 'started' : 'resumed');
    this.setUpMediaSession();
    void app.db?.delete('meta', OLD_CHECKPOINT).catch(() => undefined);
    void this.downloadAhead();
    await this.load(first, 0, true);
    return true;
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
    const playing = this.source && !this.source.interlude && this.source.pass === pass ? this.source.from : from;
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
    where: Pick<Source, 'cards' | 'pass' | 'from' | 'to' | 'opening' | 'interlude'>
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
    pass: number,
    said: ReadonlySet<string>,
    signal: AbortSignal
  ): Promise<Source> {
    let list = [...cards];
    for (;;) {
      if (from >= list.length) throw new ListenProblem(navigator.onLine ? 'failed' : 'offline');
      const ids = list.slice(from, Math.min(list.length, from + size));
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
    return this.assembled(script, c, { cards: list, pass, from, to, opening, interlude: false });
  }

  /** The same, at once, when everything it needs is decoded already; null otherwise */
  private blockNow(cards: readonly string[], from: number, announceWait: boolean, size: number): Source | null {
    const s = this.source!;
    const to = Math.min(cards.length, from + size);
    const c = this.currentChoices();
    const script = this.script(cards, s.pass, from, to, 'none', announceWait, c, this.said);
    if (!this.refsOf(script).every((r) => this.recordings.isReady(r[0]))) return null;
    return this.assembled(script, c, { cards, pass: s.pass, from, to, opening: 'none', interlude: false });
  }

  private isReady(source: Source): boolean {
    return this.refsOf(source.script).every((r) => this.recordings.isReady(r[0]));
  }

  /** The block after the playing one, or the first block of the next pass */
  private nextOf(s: Source): { pass: number; from: number } {
    return s.to < s.cards.length ? { pass: s.pass, from: s.to } : { pass: s.pass + 1, from: 0 };
  }

  private matches(u: Upcoming | null, want: { pass: number; from: number }): u is Upcoming {
    const c = this.currentChoices();
    return (
      !!u &&
      u.source.pass === want.pass &&
      u.source.from === want.from &&
      u.source.think === c.think &&
      u.source.speed === c.speed &&
      u.source.guidance === c.guidance
    );
  }

  /** Downloads, decodes and assembles the block after the playing one, while it plays */
  private ahead(): void {
    const s = this.source;
    const signal = this.abort?.signal;
    if (!s || s.interlude || !signal || this.preparing) return;
    const want = this.nextOf(s);
    if (this.matches(this.upcoming, want)) return;
    this.discardUpcoming();
    const moves = this.moves;
    const choices = this.currentChoices();
    this.preparing = (async () => {
      try {
        const nextPass = want.pass !== s.pass;
        const cards = nextPass ? await this.nextPassCards() : s.cards;
        if (!cards.length) throw new ListenProblem('failed');
        const changedWait = !nextPass && this.currentChoices().think !== s.think;
        const opening: Opening = nextPass ? 'resume.replay' : 'none';
        const said = nextPass ? new Set<string>() : this.said;
        const source = await this.block(cards, want.from, opening, changedWait, BLOCK, want.pass, said, signal);
        if (signal.aborted || moves !== this.moves || this.source !== s) return;
        await this.ready(source, signal);
        const wav = assemble(source.timeline, this.samplesOf, 0);
        this.upcoming = { source, wav, url: URL.createObjectURL(wav) };
      } catch {
        /* the block is built again when it is needed, and says so if it still cannot be */
      } finally {
        this.preparing = null;
      }
      const now = this.source;
      if (!now || now.interlude || this.abort?.signal !== signal) return;
      this.forgetUnused();
      // Built for a block that is no longer the next one (a jump, a changed choice): build that one. A block that
      // failed for the same reason is not tried again here; the end of the playing block tries it again.
      const c = this.currentChoices();
      const moved =
        now !== s || c.think !== choices.think || c.speed !== choices.speed || c.guidance !== choices.guidance;
      if (moved && !this.matches(this.upcoming, this.nextOf(now))) this.ahead();
    })();
  }

  /** Decodes again what a source plays, if the phone let go of some of it meanwhile */
  private async ready(source: Source, signal: AbortSignal): Promise<void> {
    if (!this.isReady(source)) await this.recordings.prepare(this.refsOf(source.script), signal);
  }

  /** The playlist of now for the next pass, kept to the cards that have their recordings */
  private async nextPassCards(): Promise<string[]> {
    const ranked = await this.rank().catch(() => [] as string[]);
    const cards = ranked.filter((id) => this.recordings.clipsOf(id));
    return cards.length ? cards : [...(this.source?.cards ?? [])];
  }

  private discardUpcoming(): void {
    if (this.upcoming && this.upcoming.url !== this.url) URL.revokeObjectURL(this.upcoming.url);
    this.upcoming = null;
  }

  /** Lets go of decoded recordings that neither the playing block nor the next one needs */
  private forgetUnused(): void {
    const keep = new Set<string>();
    for (const s of [this.source, this.returnTo?.source, this.upcoming?.source])
      if (s) for (const r of this.refsOf(s.script)) keep.add(r[0]);
    this.recordings.keep(keep);
  }

  /**
   * Downloads the narration as one set, then the pass ahead in batches of ten, each in digest order, so it plays on
   * where there is no signal. Past twenty expressions ahead it waits for Wi-Fi unless mobile data is allowed.
   */
  private async downloadAhead(): Promise<void> {
    const signal = this.abort?.signal;
    if (!signal || this.downloading) return;
    this.downloading = true;
    try {
      await this.recordings.download(this.recordings.narrationRefs(), signal);
      let next = 0;
      while (!signal.aborted) {
        const at = Math.max(0, this.track);
        next = Math.max(next, at + 1);
        if (next >= this.list.length || (next - at > AHEAD_ALWAYS && !mayUseData())) break;
        const batch = this.list.slice(next, next + BATCH).flatMap((id) => this.cardRefs(id));
        await this.recordings.download(
          batch.sort((a, b) => (a[1] < b[1] ? -1 : 1)),
          signal
        );
        next += BATCH;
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
    if (!next.interlude) this.enter(next);
    for (let attempt = 0; attempt < LOAD_ATTEMPTS; attempt++) {
      if (attempt) await new Promise((resolve) => setTimeout(resolve, LOAD_RETRY_MS * 2 ** (attempt - 1)));
      if (generation !== this.loadGeneration) return;
      // The element lets go of the old address as soon as it has a new one.
      const old = this.url;
      this.url = attempt === 0 && made && from === 0 ? made.url : URL.createObjectURL(wav);
      el.defaultPlaybackRate = next.speed;
      el.src = this.url;
      if (old && old !== this.url) URL.revokeObjectURL(old);
      if (await loaded(el)) break;
    }
    if (generation !== this.loadGeneration) return;
    this.loading = false;
    el.playbackRate = next.speed;
    if (!next.interlude) this.wait = next.think;
    this.position(at);
    this.refreshPending();
    // A Pause pressed while the recording was loading (or loaded again after a refusal) wins over this load's play.
    const pausedMeanwhile = stageAtStart !== 'paused' && this.stage === 'paused';
    if (play && !pausedMeanwhile) await this.playMedia();
    else this.stage = 'paused';
    if (!next.interlude) {
      if (!this.preparing) this.forgetUnused();
      this.ahead();
    }
  }

  /** A block of another pass, or of the same pass with expressions moved to its end, becomes the pass */
  private enter(next: Source): void {
    if (next.cards !== this.list) this.list = next.cards as string[];
    if (next.pass === this.passNo) return;
    // The pass before it played to its end, or Next went past its last expression.
    usage.listen('finished');
    this.passNo = next.pass;
    this.furthest = 0;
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
      if (name === 'NotAllowedError') this.needsTap = true;
      else {
        this.interrupted = true;
        usage.fault('audio', err, 'listen');
      }
    }
  }

  /** Counts the expressions the session played in full, also while the instructions play */
  private collect(): void {
    for (const s of [this.source, this.returnTo?.source]) {
      if (s && !s.interlude) addHeard(this.heard, s.timeline.tracks, s.spans.list(), SAMPLE_RATE);
    }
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
    if (s.interlude) {
      const back = this.returnTo;
      this.returnTo = null;
      if (back) void this.load(back.source, back.at, back.play);
      return;
    }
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
    if (!s || !el || s.interlude || this.moving) return;
    const at = this.at();
    if (!el.paused) s.spans.reach(at);
    this.position(at);
    if (!el.paused) this.handOff(at);
  };

  /** What the screen shows for a moment of the source */
  private position(at: number): void {
    const s = this.source;
    if (!s || s.interlude) return;
    const tl = s.timeline;
    const i = trackAt(tl, at);
    const track = i >= 0 ? tl.tracks[i]!.index : at < tl.openingEnd ? -1 : s.to - 1;
    if (track !== this.notedTrack) {
      this.notedTrack = track;
      if (track !== this.track) this.track = track;
      if (track > this.furthest) this.furthest = track;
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

  /** Call after the learner changes a choice: it applies from the next expression */
  choicesChanged(): void {
    this.refreshPending();
    if (!this.matches(this.upcoming, this.source ? this.nextOf(this.source) : { pass: -1, from: -1 })) {
      this.discardUpcoming();
      this.ahead();
    }
  }

  private refreshPending(): void {
    const s = this.source;
    if (!s || s.interlude) return;
    const c = this.currentChoices();
    this.pending = c.think !== s.think || c.speed !== s.speed || c.guidance !== s.guidance;
  }

  /**
   * In the silence that closes the introduction or an expression: the next block when this one ends there, or a
   * source built with a changed choice, so no word is cut. Not ready at that moment, a change waits for the next
   * expression, and the next block follows when the recording ends.
   */
  private handOff(at: number): void {
    const s = this.source;
    if (this.swapping || !s || s.interlude) return;
    const tl = s.timeline;
    const i = trackAt(tl, at);
    const [boundary, next] =
      at < tl.openingEnd ? [tl.openingEnd, s.from] : i >= 0 ? [tl.tracks[i]!.end, tl.tracks[i]!.index + 1] : [-1, -1];
    if (next < 0 || next >= s.cards.length) return;
    const endOfBlock = next === s.to;
    if (!this.pending && !endOfBlock) return;
    const closing = tl.placed.find((p) => p.end === boundary && p.start < p.end);
    if (!closing || closing.piece.kind !== 'beat' || at < closing.start) return;
    let swap: { source: Source; made?: Upcoming } | null = null;
    if (endOfBlock && this.matches(this.upcoming, { pass: s.pass, from: next }))
      swap = { source: this.upcoming.source, made: this.upcoming };
    else if (this.pending) {
      const changedWait = this.currentChoices().think !== s.think;
      const built = this.blockNow(s.cards, next, changedWait, endOfBlock ? BLOCK : s.to - next);
      if (built) swap = { source: built };
    }
    if (!swap) return;
    this.swapping = true;
    void this.load(swap.source, 0, true, swap.made).finally(() => (this.swapping = false));
  }

  // Transport --------------------------------------------------------------------------------------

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

  /** Plays on from exactly where it stopped, after a pause, an interruption or a wait for the next expressions */
  async play(): Promise<void> {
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
    if (!this.source) return;
    void this.jump(this.track + 1);
  }

  /** The previous expression, from its cue; on the first, that one again */
  previous(): void {
    if (!this.source) return;
    void this.jump(Math.max(0, this.track - 1));
  }

  /** An expression from the list sheet, from its cue, keeping play or pause. Past the last: the next pass. */
  async jump(index: number): Promise<void> {
    const s = this.source;
    const signal = this.abort?.signal;
    if (!s || !signal || index < 0) return;
    const play = this.stage === 'playing' || this.waiting;
    this.waiting = false;
    this.collect();
    const session = s.interlude ? (this.returnTo?.source ?? s) : s;
    this.returnTo = null;
    const moves = ++this.moves;
    const nextPass = index >= session.cards.length;
    const want = nextPass ? { pass: session.pass + 1, from: 0 } : { pass: session.pass, from: index };
    if (this.matches(this.upcoming, want)) return this.load(this.upcoming.source, 0, play, this.upcoming);
    this.holdStill();
    this.moving = true;
    if (!nextPass) this.track = index;
    try {
      const cards = nextPass ? await this.nextPassCards() : session.cards;
      const changedWait = !nextPass && this.currentChoices().think !== session.think;
      const said = nextPass ? new Set<string>() : this.said;
      const opening: Opening = nextPass ? 'resume.replay' : 'none';
      const block = await this.block(cards, want.from, opening, changedWait, BLOCK, want.pass, said, signal);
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

  /** How it works and the current wait, then back to the same moment, playing or paused as before */
  async replayInstructions(): Promise<void> {
    const s = this.source;
    const signal = this.abort?.signal;
    if (!s || s.interlude || !signal) return;
    const pieces = instructions(settings.prefs.listenThink, this.recordings.has);
    if (!pieces.length) return;
    const script: Script = { opening: pieces, tracks: [], closing: [] };
    await this.recordings.prepare(this.refsOf(script), signal).catch(() => undefined);
    if (this.source !== s || !this.refsOf(script).every((r) => this.recordings.isReady(r[0]))) return;
    const at = this.at();
    s.spans.reach(at);
    this.returnTo = { source: s, at, play: this.stage === 'playing' };
    const where = { cards: s.cards, pass: s.pass, from: s.from, to: s.from, opening: 'none' as const, interlude: true };
    await this.load(this.assembled(script, { ...s }, where), 0, true);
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
        s.cards,
        from,
        'resume.interrupted',
        changedWait,
        BLOCK,
        s.pass,
        this.said,
        signal
      );
      if (moves === this.moves) await this.load(block, 0, true);
    } catch {
      /* still interrupted: Resume and Restart expression stay */
    }
  }

  /** A pass can continue from here, with its sound still prepared */
  get resumable(): boolean {
    return !!this.source && (this.stage === 'playing' || this.stage === 'paused');
  }

  // Lock screen ------------------------------------------------------------------------------------

  private setUpMediaSession(): void {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    // Neutral words on the lock screen: never the expression being practised.
    ms.metadata = new MediaMetadata({ title: t('listen'), artist: 'Fluent' });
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

  /** Where the pass stands, so Listen picks up there after the app closes */
  private async savePlace(): Promise<void> {
    const db = app.db;
    if (!db || !this.list.length) return;
    await db.setMeta(PLACE, placeOf(this.list, this.furthest, this.track, Date.now())).catch(() => undefined);
  }

  /** The place the pass stopped at, as saved on this phone */
  async savedPlace(): Promise<PassPlace | null> {
    return (await app.db?.meta<PassPlace>(PLACE).catch(() => undefined)) ?? null;
  }

  /** Start from the beginning: the pass forgets what it played */
  async forgetPlace(): Promise<void> {
    await app.db?.delete('meta', PLACE).catch(() => undefined);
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
    this.returnTo = null;
  }

  /** Stops everything at once: sound, downloads, lock screen controls; the saved place stays */
  dispose(): void {
    this.abort?.abort();
    this.abort = null;
    this.warmup?.abort();
    this.warmup = null;
    this.stopSource();
    this.discardUpcoming();
    this.clearMediaSession();
    this.recordings.clear();
    this.list = [];
    this.furthest = 0;
    this.stage = 'idle';
    this.track = -1;
    this.notedTrack = null;
    this.phase = 'opening';
    this.countdown = null;
    this.interrupted = false;
    this.needsTap = false;
    this.waiting = false;
    this.pending = false;
  }
}

/** True once the element knows the recording's length; false if it refused it */
function loaded(el: HTMLAudioElement): Promise<boolean> {
  if (el.readyState >= HTMLMediaElement.HAVE_METADATA) return Promise.resolve(true);
  return new Promise((resolve) => {
    const done = (event: Event) => {
      el.removeEventListener('loadedmetadata', done);
      el.removeEventListener('error', done);
      resolve(event.type === 'loadedmetadata');
    };
    el.addEventListener('loadedmetadata', done);
    el.addEventListener('error', done);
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
