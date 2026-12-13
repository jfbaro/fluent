/**
 * Listen's player (decisions 0050 and 0051). Prepares a frozen list on the phone, then plays it hands-free as one
 * continuous recording in one long-lived audio element, so it keeps going with the screen locked.
 *
 * Preparing: the language indexes are checked against the release, every narration line of the interface language
 * and the list's own clips are fetched through the service worker, verified by SHA-256 and decoded. Nothing about the
 * list is sent anywhere: the requests are the same static files Study reads, in digest order, and every narration
 * line is fetched whatever the list holds.
 *
 * Playing: a source is the script from one expression to the end of the list, laid out (listen-timeline.ts) and
 * assembled (listen-media.ts). Previous, Next and the list sheet build a new source; Hear meaning now and Skip intro
 * move within it. A changed choice (time to think, speed, guidance) applies from the next expression: the player swaps
 * to a new source in the silence that ends the current one. Which expressions were heard in full is kept in memory
 * only, for the spoken summary; nothing here becomes a rating, a review or a statistic.
 */
import type { ClipRef, ListenIndexShard } from '@fluent/shared/catalog';
import type { ListenLocale } from '@fluent/shared/release';
import { app } from './app.svelte.ts';
import { keepPitch, player as studyPlayer } from './audio.svelte.ts';
import { clip, currentRelease } from './content.ts';
import { t, uiLanguage } from './i18n.svelte.ts';
import { guidanceFor, type Guidance, type ListenSpeed, type ThinkSeconds } from './listen-choices.ts';
import { addHeard, HeardSpans } from './listen-count.ts';
import { whenListenEnds } from './listen-entry.ts';
import {
  assemble,
  decode,
  estimatedSamples,
  fetchVerified,
  ListenProblem,
  SAMPLE_RATE,
  silentWav,
  toInt16,
  type ProblemKind,
  type Samples
} from './listen-media.ts';
import {
  allCues,
  buildScript,
  instructions,
  type Opening,
  type Phase,
  type Piece,
  type Script
} from './listen-script.ts';
import { synthesize } from './listen-sounds.ts';
import { layout, phaseAt, seconds, secondsToMeaning, trackAt, type Timeline } from './listen-timeline.ts';
import { settings } from './settings.svelte.ts';
import { ASSET_CACHE } from './sw-protocol.ts';
import { usage } from './usage.ts';

/** A list ready to play: what the setup screen shows before Play */
export interface ListenPlan {
  /** Cards that will play, in playing order */
  cards: string[];
  /** Cards of the list left out because one of their recordings is not published yet */
  leftOut: number;
  /** Real seconds at the chosen speed and wait */
  seconds: number;
  /** Bytes still to download; 0 when everything is on the phone */
  download: number;
}

export type Stage = 'idle' | 'preparing' | 'problem' | 'playing' | 'paused' | 'finished';

interface CardClips {
  term: ClipRef;
  meaning: ClipRef;
  example: ClipRef;
}

interface Choices {
  think: ThinkSeconds;
  speed: ListenSpeed;
  guidance: Guidance;
}

interface Source extends Choices {
  script: Script;
  timeline: Timeline;
  /** Index of the first track */
  from: number;
  opening: Opening;
  spans: HeardSpans;
  /** "Replay instructions": a short recording played before returning to the session */
  interlude: boolean;
}

interface Checkpoint {
  v: 1;
  releaseId: string;
  cards: string[];
  track: number;
  savedAt: number;
}

const CHECKPOINT = 'listenCheckpoint';
const CONCURRENT_DOWNLOADS = 4;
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

  /** Why preparation failed, while stage is 'problem' */
  problem = $state<{ kind: ProblemKind; language: ListenLocale | null } | null>(null);
  /** Preparation progress: expressions ready of all */
  prepared = $state({ done: 0, total: 0 });
  /** The frozen list, in playing order */
  list = $state<string[]>([]);
  /** Index in the list of the expression playing; -1 during the introduction */
  track = $state(-1);
  phase = $state<Phase>('opening');
  /** Whole seconds before the meaning, during the wait */
  countdown = $state<number | null>(null);
  /** The wait of the expression playing, in seconds */
  wait = $state<ThinkSeconds>(10);
  /** Playback stopped without the learner (a call, another app); Resume and Restart expression are offered */
  interrupted = $state(false);
  /** The phone refused to play without a fresh tap */
  needsTap = $state(false);
  /** A choice changed and applies from the next expression */
  pending = $state(false);
  /** Expressions heard in full when the list ended; null when unknown (after a restart from a saved place) */
  heardCount = $state<number | null>(null);

  private el: HTMLAudioElement | null = null;
  private url: string | null = null;
  /** The sample of the source where the element's own time 0 is (see load) */
  private base = 0;
  private source: Source | null = null;
  private returnTo: { source: Source; at: number; play: boolean } | null = null;
  private loadGeneration = 0;
  /** The next pause event is one this player asked for. A new source cancels a pause event still queued. */
  private pausing = false;
  /** A source is loading: its errors are retried there, not shown */
  private loading = false;
  private swapping = false;
  /** Where the element last ended a recording before its end, and how many times in a row there (R49) */
  private shortEnd: { at: number; times: number } | null = null;
  private frame = 0;
  private abort: AbortController | null = null;

  // What a prepared list needs: decoded recordings by URL, the narration's URL by cue, each card's clips.
  private decoded = new Map<string, Samples>();
  private cueUrls = new Map<string, string>();
  private cardClips = new Map<string, CardClips>();
  private sounds = new Map<string, Samples>();
  private languages: { ui: ListenLocale; meaning: ListenLocale } | null = null;

  // This playthrough
  private heard = new Set<string>();
  private heardKnown = true;
  private said = new Set<string>();
  private skipped = false;
  private seed = 0;
  private introHeardAtStart = false;

  // Planning -------------------------------------------------------------------------------------

  private shards = new Map<ListenLocale, Promise<ListenIndexShard>>();

  /** A language's index, verified against the release; ListenProblem('missing') when that language has none yet */
  private shard(locale: ListenLocale): Promise<ListenIndexShard> {
    let p = this.shards.get(locale);
    if (!p) {
      const manifest = currentRelease()?.manifest;
      const url = manifest?.content.listen?.locales[locale];
      const entry = manifest?.assets.find((a) => a.url === url);
      if (!url || !entry) return Promise.reject(new ListenProblem('missing', locale));
      p = fetchVerified(url, entry.sha256).then(
        (bytes) => JSON.parse(new TextDecoder().decode(bytes)) as ListenIndexShard
      );
      p.catch(() => this.shards.delete(locale));
      this.shards.set(locale, p);
    }
    return p;
  }

  private meaningLanguage(): ListenLocale {
    return settings.prefs.explanations;
  }

  /**
   * Checks a list against the published recordings: which cards can play, how long the list lasts and how much is
   * still to download. Throws ListenProblem when the interface or Meaning language has no recordings yet, or when
   * no card of the list has all of its recordings.
   */
  async plan(ids: readonly string[]): Promise<ListenPlan> {
    const ui = uiLanguage();
    const meaning = this.meaningLanguage();
    const [narration, meanings] = await Promise.all([
      this.shard(ui),
      meaning === 'en' ? Promise.resolve(null) : this.shard(meaning)
    ]);
    const clipsOf = (id: string): CardClips | null => {
      const term = clip(id, 'term');
      const example = clip(id, 'example');
      const said = meanings ? (meanings.meanings[id] ?? null) : clip(id, 'meaning');
      return term && example && said ? { term, meaning: said, example } : null;
    };
    const cards = ids.filter((id) => clipsOf(id));
    if (!cards.length) throw new ListenProblem('missing', meaning === 'en' ? 'en' : meaning);
    const refs = new Map<string, ClipRef>();
    for (const ref of Object.values(narration.prompts)) refs.set(ref[0], ref);
    for (const id of cards) for (const ref of Object.values(clipsOf(id)!)) refs.set(ref[0], ref);
    const download = await missingBytes([...refs.values()]);
    // Length: the recordings' sizes tell their length (constant 64 kbps), the sounds are made here.
    const has = (cue: string) => cue in narration.prompts;
    const lengthOf = (piece: Piece): number => {
      if (piece.kind === 'sound') return this.sound(piece.sound).length;
      if (piece.kind === 'cue') return estimatedSamples(narration.prompts[piece.cue]!);
      if (piece.kind === 'clip') return estimatedSamples(clipsOf(piece.card)![piece.slot]);
      return 0;
    };
    const c = this.currentChoices(settings.prefs.listenIntroHeard);
    const script = buildScript({
      cards,
      from: 0,
      guidance: c.guidance,
      think: c.think,
      opening: 'welcome',
      announceWait: false,
      heardAtEnd: cards.length,
      skipped: false,
      said: new Set(),
      seed: 0,
      has
    });
    const total = seconds(layout(script, lengthOf, c.speed, SAMPLE_RATE));
    return { cards, leftOut: ids.length - cards.length, seconds: total, download };
  }

  // Preparing ------------------------------------------------------------------------------------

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
   * Call synchronously from the tap that starts a list: a moment of silence played inside the tap lets the phone
   * play the session later, after preparing, without asking for another tap.
   */
  unlock(): void {
    this.stopSource();
    const el = this.media();
    const url = URL.createObjectURL(silentWav());
    el.src = url;
    el.play().then(
      () => {
        // The session may already be loading in its place: then this pause would stop it.
        if (el.src !== url) return;
        this.pausing = true;
        el.pause();
      },
      () => undefined
    );
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }

  /**
   * Downloads, verifies and decodes everything the list needs, then starts it. `from` and `opening` resume a saved
   * place; `heardKnown` is false then, because what was heard before the app closed is not known.
   */
  async start(
    plan: ListenPlan,
    { from = 0, opening = 'welcome' as Opening, heardKnown = true } = {}
  ): Promise<boolean> {
    this.stopSource();
    this.abort?.abort();
    const abort = (this.abort = new AbortController());
    this.stage = 'preparing';
    this.problem = null;
    this.list = plan.cards;
    this.prepared = { done: 0, total: plan.cards.length };
    studyPlayer.stop();
    try {
      await this.prepare(plan.cards, abort.signal);
    } catch (err) {
      if (abort.signal.aborted) return false;
      const problem = err instanceof ListenProblem ? err : storageProblem(err) ? new ListenProblem('storage') : null;
      this.problem = { kind: problem?.kind ?? 'failed', language: problem?.language ?? null };
      this.stage = 'problem';
      return false;
    }
    if (abort.signal.aborted) return false;
    this.abort = null;
    whenListenEnds(() => this.dispose());
    this.introHeardAtStart = settings.prefs.listenIntroHeard;
    this.resetPlaythrough(heardKnown);
    if (!settings.prefs.listenStarted) void settings.set('listenStarted', true);
    usage.listen(heardKnown ? 'started' : 'resumed');
    this.setUpMediaSession();
    await this.load(this.build(from, opening, false), 0, true);
    return true;
  }

  /** Stops preparing; the setup screen shows the list again */
  cancel(): void {
    this.abort?.abort();
    this.abort = null;
    this.stage = 'idle';
  }

  private async prepare(cards: readonly string[], signal: AbortSignal): Promise<void> {
    const ui = uiLanguage();
    const meaning = this.meaningLanguage();
    const [narration, meanings] = await Promise.all([
      this.shard(ui),
      meaning === 'en' ? Promise.resolve(null) : this.shard(meaning)
    ]);
    if (this.languages?.ui !== ui || this.languages?.meaning !== meaning) {
      // Another language: none of the narration or meanings prepared before applies.
      this.decoded.clear();
      this.languages = { ui, meaning };
    }
    this.cueUrls = new Map(
      allCues()
        .filter((cue) => cue in narration.prompts)
        .map((cue) => [cue, narration.prompts[cue]![0]])
    );
    this.cardClips.clear();
    for (const id of cards) {
      const term = clip(id, 'term');
      const example = clip(id, 'example');
      const said = meanings ? meanings.meanings[id] : clip(id, 'meaning');
      if (!term || !example || !said) throw new ListenProblem('missing', meaning);
      this.cardClips.set(id, { term, meaning: said, example });
    }
    // Every narration line of the language, whatever this list needs, and the list's clips, in digest order.
    const refs = new Map<string, ClipRef>();
    for (const ref of Object.values(narration.prompts)) refs.set(ref[0], ref);
    const cardOf = new Map<string, string[]>();
    const left = new Map<string, number>();
    for (const [id, clips] of this.cardClips) {
      const urls = new Set(Object.values(clips).map((ref) => ref[0]));
      left.set(id, urls.size);
      for (const ref of Object.values(clips)) refs.set(ref[0], ref);
      for (const url of urls) cardOf.set(url, [...(cardOf.get(url) ?? []), id]);
    }
    const queue = [...refs.values()].sort((a, b) => (a[1] < b[1] ? -1 : 1));
    const work = async () => {
      for (let ref = queue.shift(); ref; ref = queue.shift()) {
        if (!this.decoded.has(ref[0])) {
          const bytes = await fetchVerified(ref[0], ref[1], signal);
          this.decoded.set(ref[0], await decode(bytes));
        }
        for (const id of cardOf.get(ref[0]) ?? []) {
          const n = left.get(id)! - 1;
          left.set(id, n);
          if (n === 0) this.prepared = { done: this.prepared.done + 1, total: this.prepared.total };
        }
      }
    };
    await Promise.all(Array.from({ length: CONCURRENT_DOWNLOADS }, work));
    for (const id of SOUND_IDS) this.sound(id);
  }

  private sound(id: (typeof SOUND_IDS)[number]): Samples {
    let s = this.sounds.get(id);
    if (!s) this.sounds.set(id, (s = toInt16(synthesize(id, SAMPLE_RATE))));
    return s;
  }

  // Building sources -------------------------------------------------------------------------------

  private has = (cue: string): boolean => {
    const url = this.cueUrls.get(cue);
    return !!url && this.decoded.has(url);
  };

  private samplesOf = (piece: Piece): Samples => {
    if (piece.kind === 'sound') return this.sound(piece.sound);
    if (piece.kind === 'cue') return this.decoded.get(this.cueUrls.get(piece.cue)!)!;
    if (piece.kind === 'clip') return this.decoded.get(this.cardClips.get(piece.card)![piece.slot][0])!;
    throw new Error('listen: silence has no recording');
  };

  private lengthOf = (piece: Piece): number => this.samplesOf(piece).length;

  private currentChoices(introHeard = this.introHeardAtStart): Choices {
    const p = settings.prefs;
    return { think: p.listenThink, speed: p.listenSpeed, guidance: guidanceFor(p.listenGuidance, introHeard) };
  }

  private resetPlaythrough(heardKnown: boolean): void {
    this.heard = new Set();
    this.heardKnown = heardKnown;
    this.said = new Set();
    this.skipped = false;
    this.seed = Math.floor(Math.random() * 1_000);
    this.heardCount = null;
    this.shortEnd = null;
  }

  /** The session from one expression to the end of the list, with the choices as they are now */
  private build(from: number, opening: Opening, announceWait: boolean): Source {
    const c = this.currentChoices();
    const heardAtEnd = this.heardKnown ? new Set([...this.heard, ...this.list.slice(from)]).size : null;
    const script = buildScript({
      cards: this.list,
      from,
      guidance: c.guidance,
      think: c.think,
      opening,
      announceWait,
      heardAtEnd,
      skipped: this.skipped,
      said: this.said,
      seed: this.seed,
      has: this.has
    });
    return this.assembled(script, c, from, opening, false);
  }

  private assembled(script: Script, c: Choices, from: number, opening: Opening, interlude: boolean): Source {
    const timeline = layout(script, this.lengthOf, c.speed, SAMPLE_RATE);
    return { ...c, script, timeline, from, opening, spans: new HeardSpans(), interlude };
  }

  /**
   * Plays a source from a sample offset, or holds it there paused. The element always starts at its own beginning:
   * the recording is assembled from that offset (listen-media.ts), so playback never depends on a media seek.
   */
  private async load(next: Source, at: number, play: boolean): Promise<void> {
    const generation = ++this.loadGeneration;
    const stageAtStart = this.stage;
    const el = this.media();
    const current = this.source;
    if (current && !el.paused) current.spans.reach(this.at());
    this.collect();
    this.holdStill();
    // Within the same recording this is a jump: what plays next is a new span.
    if (next === current) next.spans.cut();
    const from = Math.max(0, Math.min(at, next.timeline.length - 1));
    const wav = assemble(next.timeline, this.samplesOf, from);
    this.source = next;
    this.base = from;
    this.loading = true;
    for (let attempt = 0; attempt < LOAD_ATTEMPTS; attempt++) {
      if (attempt) await new Promise((resolve) => setTimeout(resolve, LOAD_RETRY_MS * 2 ** (attempt - 1)));
      if (generation !== this.loadGeneration) return;
      // The element lets go of the old address as soon as it has a new one.
      const old = this.url;
      this.url = URL.createObjectURL(wav);
      el.defaultPlaybackRate = next.speed;
      el.src = this.url;
      if (old) URL.revokeObjectURL(old);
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
      else this.interrupted = true;
    }
  }

  /** Counts the expressions the session played in full, also while the instructions play */
  private collect(): void {
    for (const s of [this.source, this.returnTo?.source]) {
      if (s && !s.interlude) addHeard(this.heard, s.timeline.tracks, s.spans.list(), SAMPLE_RATE);
    }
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
    void this.saveCheckpoint();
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
    this.finish();
  };

  /**
   * The element ended its recording long before the recording does (R49). That is not the end of the list: the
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
    void this.saveCheckpoint();
    void this.load(s, at, false);
  }

  private onError = (): void => {
    if (!this.source || this.stage === 'idle' || this.loading) return;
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
    if (!s || !el || s.interlude) return;
    const at = this.at();
    if (!el.paused) s.spans.reach(at);
    this.position(at);
    if (!el.paused) this.applyPending(at);
  };

  /** What the screen shows for a moment of the source */
  private position(at: number): void {
    const s = this.source;
    if (!s || s.interlude) return;
    const tl = s.timeline;
    const i = trackAt(tl, at);
    const track = i >= 0 ? tl.tracks[i]!.index : at < tl.openingEnd ? -1 : this.list.length - 1;
    if (track !== this.track) {
      this.track = track;
      this.refreshPending();
      if (track >= 0) void this.saveCheckpoint();
    }
    const phase = phaseAt(tl, at);
    if (phase !== this.phase) this.phase = phase;
    const countdown = i >= 0 ? secondsToMeaning(tl, tl.tracks[i]!, at) : null;
    if (countdown !== this.countdown) this.countdown = countdown;
    // Landmarks are said once a playthrough; the guided introduction, once ever (then Minimal by default).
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
  }

  private refreshPending(): void {
    const s = this.source;
    if (!s || s.interlude) return;
    const c = this.currentChoices();
    const differs = c.think !== s.think || c.speed !== s.speed || c.guidance !== s.guidance;
    this.pending = differs && this.track < this.list.length - 1;
  }

  /**
   * With a change waiting, the next expression gets a source built with it. The swap happens in the silence that
   * closes the introduction or the current expression, so no word is cut; missed, it waits for the next one.
   */
  private applyPending(at: number): void {
    const s = this.source;
    if (!this.pending || this.swapping || !s || s.interlude) return;
    const tl = s.timeline;
    const i = trackAt(tl, at);
    const [boundary, next] =
      at < tl.openingEnd ? [tl.openingEnd, s.from] : i >= 0 ? [tl.tracks[i]!.end, tl.tracks[i]!.index + 1] : [-1, -1];
    if (next < 0 || next >= this.list.length) return;
    const closing = tl.placed.find((p) => p.end === boundary && p.start < p.end);
    if (!closing || closing.piece.kind !== 'beat' || at < closing.start) return;
    this.swapping = true;
    const changedWait = this.currentChoices().think !== s.think;
    void this.load(this.build(next, 'none', changedWait), 0, true).finally(() => (this.swapping = false));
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
    void this.saveCheckpoint();
  }

  /** Plays on from exactly where it stopped, after a pause or an interruption */
  async play(): Promise<void> {
    if (!this.source || this.stage === 'finished' || this.stage === 'playing') return;
    studyPlayer.stop();
    // A recording the element refused is loaded again, from where it stood.
    if (this.el?.error) await this.load(this.source, this.at(), true);
    else await this.playMedia();
  }

  /** The next expression, from its cue; on the last, the list ends here without the goodbye */
  next(): void {
    if (!this.source) return;
    if (this.track >= this.list.length - 1) {
      this.finish();
      return;
    }
    this.skipped = true;
    void this.jump(this.track + 1);
  }

  /** The previous expression, from its cue; on the first, that one again */
  previous(): void {
    if (!this.source) return;
    void this.jump(Math.max(0, this.track - 1));
  }

  /** An expression from the list sheet, from its cue, keeping play or pause */
  async jump(index: number): Promise<void> {
    const s = this.source;
    if (!s || index < 0 || index >= this.list.length) return;
    if (index > this.track + 1) this.skipped = true;
    const play = this.stage === 'playing';
    this.collect();
    const session = s.interlude ? (this.returnTo?.source ?? s) : s;
    this.returnTo = null;
    const changedWait = this.currentChoices().think !== session.think;
    await this.load(this.build(index, 'none', changedWait), 0, play);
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
    if (!s || s.interlude || this.stage === 'finished') return;
    const pieces = instructions(settings.prefs.listenThink, this.has);
    if (!pieces.length) return;
    const at = this.at();
    s.spans.reach(at);
    this.returnTo = { source: s, at, play: this.stage === 'playing' };
    const script: Script = { opening: pieces, tracks: [], closing: [] };
    await this.load(this.assembled(script, { ...s }, s.from, 'none', true), 0, true);
  }

  /** After an interruption: the current expression again from its cue */
  async restartExpression(): Promise<void> {
    const s = this.source;
    if (!s) return;
    const changedWait = this.currentChoices().think !== s.think;
    await this.load(this.build(Math.max(0, this.track), 'resume.interrupted', changedWait), 0, true);
  }

  /** The same list again from the first expression, with a fresh count */
  async playAgain(): Promise<void> {
    if (!this.list.length || !this.cardClips.size) return;
    this.resetPlaythrough(true);
    this.introHeardAtStart = settings.prefs.listenIntroHeard;
    usage.listen('started');
    whenListenEnds(() => this.dispose());
    this.setUpMediaSession();
    await this.load(this.build(0, 'resume.replay', false), 0, true);
  }

  /** The list ended, by its last recording or by Next on the last expression (then without the goodbye) */
  private finish(): void {
    this.holdStill();
    this.collect();
    this.heardCount = this.heardKnown ? this.heard.size : null;
    this.stage = 'finished';
    usage.listen('finished');
    this.pending = false;
    this.countdown = null;
    cancelAnimationFrame(this.frame);
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'none';
    void this.forgetCheckpoint();
  }

  /** A session can continue from here, with its sound still prepared */
  get resumable(): boolean {
    return !!this.source && this.stage !== 'finished' && this.stage !== 'idle';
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

  /** Where the list was, for a restart of that expression after the app closes */
  private async saveCheckpoint(): Promise<void> {
    const db = app.db;
    const release = currentRelease();
    if (!db || !release || this.stage === 'finished' || this.track < 0) return;
    const checkpoint: Checkpoint = {
      v: 1,
      releaseId: release.manifest.releaseId,
      cards: [...this.list],
      track: this.track,
      savedAt: Date.now()
    };
    await db.setMeta(CHECKPOINT, checkpoint).catch(() => undefined);
  }

  private async forgetCheckpoint(): Promise<void> {
    await app.db?.delete('meta', CHECKPOINT).catch(() => undefined);
  }

  /**
   * The saved place of an unfinished list, as it stands now: cards that left the catalog or were hidden are dropped,
   * the others keep their order, and the place moves to the next card still there. Null when nothing is left.
   */
  async savedPlace(eligible: (id: string) => boolean): Promise<{ cards: string[]; from: number } | null> {
    const saved = await app.db?.meta<Checkpoint>(CHECKPOINT).catch(() => undefined);
    if (!saved || saved.v !== 1 || !Array.isArray(saved.cards)) return null;
    const cards = saved.cards.filter((id) => typeof id === 'string' && eligible(id));
    if (!cards.length) {
      await this.forgetCheckpoint();
      return null;
    }
    const after = saved.cards.slice(saved.track).find((id) => cards.includes(id));
    return { cards, from: after ? cards.indexOf(after) : cards.length - 1 };
  }

  /** A new list replaces the saved one */
  async startOver(): Promise<void> {
    this.dispose();
    await this.forgetCheckpoint();
  }

  // Ending -----------------------------------------------------------------------------------------

  private stopSource(): void {
    cancelAnimationFrame(this.frame);
    this.loadGeneration++;
    this.holdStill();
    this.pausing = false;
    this.loading = false;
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
    this.stopSource();
    this.clearMediaSession();
    this.decoded.clear();
    this.cardClips.clear();
    this.shards.clear();
    this.languages = null;
    this.stage = 'idle';
    this.track = -1;
    this.phase = 'opening';
    this.countdown = null;
    this.interrupted = false;
    this.needsTap = false;
    this.pending = false;
  }
}

/** Resolves once the element knows its source's length, so it can move to an offset */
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

/** Bytes of these clips not yet on the phone */
async function missingBytes(refs: readonly ClipRef[]): Promise<number> {
  try {
    const cache = await caches.open(ASSET_CACHE);
    const held = await Promise.all(refs.map((r) => cache.match(r[0]).then((res) => !!res)));
    return refs.reduce((sum, r, i) => sum + (held[i] ? 0 : r[2]), 0);
  } catch {
    return refs.reduce((sum, r) => sum + r[2], 0);
  }
}

function storageProblem(err: unknown): boolean {
  return (err as DOMException)?.name === 'QuotaExceededError';
}

export const listen = new ListenPlayer();
