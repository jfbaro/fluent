/**
 * Usage statistics collector (docs/decisions/0011-usage-statistics.md).
 *
 * Counting is a synchronous in-memory add, so it never slows a swipe or a rating. Changes are merged
 * into the local store within two seconds. When the app goes to the background or the page unloads,
 * pending changes are written synchronously to localStorage instead, because an IndexedDB transaction
 * started during unload can be aborted; the next start or return to the foreground moves them into the
 * store. Days are uploaded about once every 24 hours, at a moment drawn in the session (decision 0480). Without a
 * connection the app keeps collecting; the store holds the days until an upload succeeds. Collection never stops: switching Share usage statistics off in Account & data only stops
 * uploads, and what is recorded while it is off stays on the phone for good (usage-store.ts, localOnly).
 *
 * Faults (decision 0116) carry an error's name and where it happened in Fluent's own code, never its text. One met
 * before an account is open (a launch that could not read the learner's data, a crash found at the next launch) is
 * kept in localStorage at once, and one the service worker met waits in the store; the next start counts both. A day
 * with a fault is sent an hour after the last upload rather than a day. Recording a fault can never break the app:
 * every step is guarded, and the owner can switch details off from the admin (the Worker's answer to an upload).
 */
import type { IssueDetails } from '@fluent/shared/api';
import {
  addCount,
  addFault,
  addTiming,
  COUNTED_CHOICES,
  FAULT_REPORT_TRAIL,
  FAULT_REPORTS_KEY,
  daypart,
  emptyDay,
  mergeDay,
  USAGE_SYNC_TAG,
  type FaultKind,
  type FrameKind,
  type HistogramName,
  type ListenCounter,
  type UsageContext,
  type UsageDay,
  type UsageFault
} from '@fluent/shared/usage';
import { currentRelease, pageGeneration, releaseName } from '../study/content.ts';
import { connection } from '../platform/connection.ts';
import { codePlace, eventPlace, faultName } from './faults.ts';
import { encodeLayout } from '../study/gestures.ts';
import { attachFaults, queueAttempt, sendAttempts } from './issue-attempts.ts';
import { Interactions } from './interactions.ts';
import { readLocal, removeLocal, writeLocal } from '../storage/local-record.ts';
import {
  platform,
  prefersReducedMotion,
  registerPeriodicSync,
  standalone,
  storageProtected
} from '../platform/platform.ts';
import { nightShown, settings } from '../settings.svelte.ts';
import { startsNewSession } from './session.ts';
import { sw } from '../release/sw-client.svelte.ts';
import { HOUR_MS, utcDay } from '@fluent/shared/time';
import {
  addDelta,
  getKv,
  keepLocal,
  setActiveAccount,
  holdUpload,
  setKv,
  takeUnclaimed,
  uploadIfDue,
  type UploadOutcome
} from './usage-store.ts';

const COUNTED = new Set<string>(COUNTED_CHOICES);

/** Changes reach the local store within two seconds, so closing the app loses at most that much. */
const FLUSH_MS = 2_000;
const ACTIVE_GAP_MS = 30_000;
const MAX_THINK_MS = 120_000;

/** Learner state reported with the day, numbers only (no card) */
type StudyContext = Pick<UsageContext, 'planSize' | 'overdue' | 'learned' | 'planDone' | 'planTotal'>;

export interface FrameStats {
  frames: number;
  slow: number;
  severe: number;
  worst: number;
  hz: 60 | 90 | 120;
}

/** The counters that counted the first five kinds of fault before details existed; they go on counting (0069, 0116) */
const COUNTED_AS: Partial<Record<FaultKind, string>> = {
  script: 'error.js',
  promise: 'error.promise',
  boot: 'error.boot',
  save: 'error.save',
  audio: 'audio.failed'
};
/** Faults met before an account is open, kept for the next start to count (decision 0116) */
const UNCLAIMED_KEY = 'fluent.usage.unclaimed';
/** Faults whose details one page works out; past that only their counters go on (a fault in a loop costs nothing) */
const MAX_DETAILS = 100;
/** A fault is sent this long after it happened, while the app stays open */
const FAULT_UPLOAD_DELAY_MS = 10_000;

/**
 * Adds a change to a list of days kept synchronously in localStorage, for the paths where IndexedDB may not finish
 * in time or at all. Returns false when localStorage refused it.
 */
function keepInStorage(key: string, delta: UsageDay, maxDays = 60): boolean {
  const kept = readLocal<UsageDay[]>(key);
  const days = Array.isArray(kept) ? kept : [];
  const same = days.find((d) => d.day === delta.day);
  if (same) mergeDay(same, delta);
  else days.push(delta);
  return writeLocal(key, days.slice(-maxDays));
}

/** Takes the days kept under a localStorage key, emptying it */
function takeFromStorage(key: string): UsageDay[] {
  const days = readLocal<UsageDay[]>(key);
  removeLocal(key);
  return Array.isArray(days) ? days : [];
}

class UsageCollector {
  private accountId: string | null = null;
  /** Share usage statistics: uploads only. Collection runs whenever an account is open. */
  private sharing = false;
  private sessionStartedAt = 0;
  private delta: UsageDay | null = null;
  private dirty = false;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private hourly: ReturnType<typeof setInterval> | null = null;
  private hiddenAt = 0;
  private lastInput = 0;
  private storageDay = '';
  private uploading: Promise<UploadOutcome> | null = null;
  private loaf: PerformanceObserver | null = null;
  private taps: PerformanceObserver | null = null;
  private interactions = new Interactions();
  /** When Listen opened, while it is open (quiet); else 0 */
  private quietSince = 0;
  /** The owner's switch for fault details, as the Worker last said (decision 0116) */
  private diagnostics = true;
  /** Fault details worked out by this page, and the faults it already kept at once */
  private details = 0;
  private kept = new Set<string>();
  /** An upload asked for soon after a fault */
  private faultTimer: ReturnType<typeof setTimeout> | null = null;
  /** The day's upload, waiting for the moment drawn in this session (decision 0480) */
  private spreadTimer: ReturnType<typeof setTimeout> | null = null;
  /** The last counters added and when, for a fault's report (decision 0481) */
  private trail: [number, string][] = [];
  /** The screen open now, for hot spots (decision 0483); 'listen' while Listen is */
  private here = '';

  constructor() {
    settings.onChange((key) => this.choiceChanged(key));
  }

  /** True while statistics are being collected, which is whenever an account is open */
  get active(): boolean {
    return !!this.accountId;
  }

  /** Collecting, and not inside Listen */
  private get recording(): boolean {
    return !!this.accountId && !this.quietSince;
  }

  /**
   * Listen keeps only its own few counters (decision 0050, amended by 0064). While it is open nothing else is counted,
   * timed or recorded as an error, its time is left out of the session's length and active time, and returning from
   * it never starts a new session. Every other screen is measured as before, and days recorded earlier are uploaded
   * as usual.
   */
  quiet(on: boolean): void {
    if (on === !!this.quietSince) return;
    const now = Date.now();
    if (on) {
      this.recordTap(this.interactions.finish());
      this.saveSessionSpan(now);
      this.moveTo('listen');
      this.quietSince = now;
      this.listen('opened');
    } else {
      if (this.sessionStartedAt) this.sessionStartedAt += now - this.quietSince;
      this.quietSince = 0;
      this.hiddenAt = 0;
      this.saveSessionSpan(now);
    }
    this.lastInput = 0;
  }

  /** Error hooks; installed once at startup so a failure before sign-in completes is still counted. */
  installGlobalHandlers(): void {
    addEventListener('error', (e: ErrorEvent) => {
      if (!(e instanceof ErrorEvent)) return; // resource load errors carry no message
      this.fault('script', e.error, eventPlace(e, location.origin));
    });
    addEventListener('unhandledrejection', (e: PromiseRejectionEvent) => this.fault('promise', e.reason));
  }

  /**
   * Records a fault (decision 0116): its kind, the error's name, where it happened (a word, or by default the first
   * place in Fluent's own scripts its stack names) and the release. The first five kinds are counted as before too.
   * Kept while Listen is open, where only the counter is left out, and before an account is open, in localStorage
   * until the next start. Never throws.
   */
  fault(kind: FaultKind, err?: unknown, where?: string, generation?: number): void {
    try {
      const counter = COUNTED_AS[kind];
      let fault: Omit<UsageFault, 'count'> | null = null;
      if (this.diagnostics && this.details < MAX_DETAILS) {
        this.details++;
        const place = where ?? codePlace((err as { stack?: unknown } | null | undefined)?.stack, location.origin);
        fault = { kind, name: faultName(err), where: place, generation: generation ?? this.generation() };
      }
      const day = this.accountId ? this.today() : emptyDay(utcDay());
      if (counter && !this.quietSince) addCount(day, counter);
      if (fault) addFault(day, fault);
      if (!this.accountId) {
        keepInStorage(UNCLAIMED_KEY, day, 7);
        return;
      }
      if (!fault) return;
      // The first of each fault is stored at once: the page may be about to end
      const key = `${fault.kind}|${fault.name}|${fault.where}|${fault.generation}`;
      if (!this.kept.has(key)) {
        this.kept.add(key);
        this.stash();
        if (this.sharing) this.report(fault, err);
      }
      this.faultToSend();
    } catch {
      /* recording a fault must never become one */
    }
  }

  /**
   * Keeps the report of a fault met for the first time on this page (decision 0481): its stack's places, its cleaned
   * message and the last actions. The module that builds and sends reports loads only when a fault happens.
   */
  private report(fault: Omit<UsageFault, 'count'>, err: unknown): void {
    const accountId = this.accountId!;
    const at = Date.now();
    const trail = this.trail.map(([t, name]): [number, string] => [Math.round((at - t) / 1000), name]);
    void import('./fault-reports.ts')
      .then((m) => m.keepReport(accountId, fault, err, trail, at))
      .catch(() => undefined);
  }

  /** Sends the waiting fault reports, or drops them once sharing or fault details are off (decision 0481) */
  private sendReports(): void {
    const accountId = this.accountId;
    if (!accountId || !readLocal(FAULT_REPORTS_KEY)) return;
    const allowed = this.sharing && settings.prefs.shareUsage && this.diagnostics;
    const context = {
      release: releaseName('·') ?? undefined,
      platform: platform(),
      standalone: standalone(),
      interfaceLanguage: settings.prefs.interface
    };
    void import('./fault-reports.ts')
      .then((m) => (allowed ? void m.sendReports(accountId, context) : m.dropReports()))
      .catch(() => undefined);
  }

  /** The release this page runs: the one loaded, else the one its page names */
  private generation(): number {
    return currentRelease()?.generation ?? pageGeneration();
  }

  /** Sends faults soon while the app stays open: an hour after the last upload at the earliest (usage-store.ts) */
  private faultToSend(): void {
    if (this.faultTimer || !this.sharing || !this.diagnostics) return;
    this.faultTimer = setTimeout(() => {
      this.faultTimer = null;
      void this.upload();
    }, FAULT_UPLOAD_DELAY_MS);
  }

  /**
   * Starts collecting for a signed-in account. `sharing` only decides whether days may be uploaded.
   * Never awaited on the path to the first card.
   */
  async start(accountId: string, sharing: boolean): Promise<void> {
    if (this.accountId === accountId) {
      if (this.sharing !== sharing) await this.setEnabled(sharing);
      return;
    }
    if (this.accountId) await this.stop();
    this.accountId = accountId;
    this.sharing = sharing;
    await this.readSwitch();
    await this.recover();
    this.newSession();
    // The app opened straight into Listen, before there was an account to count it for.
    if (this.quietSince) this.listen('opened');
    this.refreshContext();
    document.addEventListener('visibilitychange', this.onVisibility);
    addEventListener('pagehide', this.onPageHide);
    addEventListener('online', this.onOnline);
    addEventListener('click', this.onTap, { capture: true, passive: true });
    for (const type of ['pointerdown', 'keydown', 'wheel', 'scroll'] as const)
      addEventListener(type, this.onInput, { capture: true, passive: true });
    this.hourly = setInterval(() => void this.upload(), HOUR_MS);
    this.observeLongFrames();
    this.observeTaps();
    await setActiveAccount(sharing ? accountId : null).catch(() => undefined);
  }

  /** Flushes and detaches, for sign-out. Stored days stay until the same account uploads them. */
  async stop(): Promise<void> {
    if (!this.accountId) return;
    this.endSession();
    await this.flush();
    document.removeEventListener('visibilitychange', this.onVisibility);
    removeEventListener('pagehide', this.onPageHide);
    removeEventListener('online', this.onOnline);
    removeEventListener('click', this.onTap, { capture: true });
    this.here = '';
    for (const type of ['pointerdown', 'keydown', 'wheel', 'scroll'] as const)
      removeEventListener(type, this.onInput, { capture: true });
    if (this.hourly) clearInterval(this.hourly);
    this.hourly = null;
    this.loaf?.disconnect();
    this.loaf = null;
    this.taps?.disconnect();
    this.taps = null;
    this.interactions = new Interactions();
    if (this.faultTimer) clearTimeout(this.faultTimer);
    this.faultTimer = null;
    if (this.spreadTimer) clearTimeout(this.spreadTimer);
    this.spreadTimer = null;
    this.accountId = null;
    this.sharing = false;
    this.delta = null;
    await setActiveAccount(null).catch(() => undefined);
  }

  /**
   * The Account & data switch. Collection goes on either way. Off: nothing recorded so far or from now on is
   * uploaded (it stays on the phone). On: days recorded from now on may be uploaded again.
   */
  async setEnabled(on: boolean): Promise<void> {
    const id = this.accountId;
    if (!id || this.sharing === on) return;
    // Pending changes belong to the old setting, so store them under it before switching.
    await this.recover();
    await this.flush();
    this.sharing = on;
    if (!on) {
      this.retryAttempts();
      this.sendReports();
      await keepLocal(id).catch(() => undefined);
    }
    await setActiveAccount(on ? id : null).catch(() => undefined);
    if (on) void this.upload();
  }

  /** Count the tap once, even if the learner closes the editor without sending a message. */
  async reportAttempt(language: string): Promise<void> {
    this.count('report.opened');
    const account = this.accountId;
    if (!account) return;
    const sharing = this.sharing && settings.prefs.shareUsage;
    const id = queueAttempt(sharing ? account : null, {
      release: releaseName('·') ?? undefined,
      platform: platform(),
      standalone: standalone(),
      interfaceLanguage: language
    });
    if (sharing && this.diagnostics) {
      await this.recover();
      await this.flush();
      await attachFaults(id, account).catch(() => undefined);
      // The day's fault reports go again with the report, so the server keeps them whatever else it holds (0481)
      if (readLocal(FAULT_REPORTS_KEY))
        await import('./fault-reports.ts').then((m) => m.markReported(account)).catch(() => undefined);
    }
    // Send the tap now. An upload already in flight may have read the counters before this tap.
    this.retryAttempts();
    this.sendReports();
    if (sharing && this.uploading) await this.uploading;
    if (sharing && this.accountId === account && this.sharing && settings.prefs.shareUsage) await this.upload(true);
  }

  /**
   * What a report says about the app and device (decision 0523), only while the learner shares usage statistics, as
   * the tap does. Never faults: those go with the tap.
   */
  reportDetails(language: string): IssueDetails | undefined {
    if (!this.accountId || !this.sharing || !settings.prefs.shareUsage) return undefined;
    return {
      release: releaseName('·') ?? undefined,
      platform: platform(),
      standalone: standalone(),
      interfaceLanguage: language
    };
  }

  private retryAttempts(): void {
    if (this.accountId)
      void sendAttempts(this.accountId, this.sharing && settings.prefs.shareUsage, this.diagnostics).catch(
        () => undefined
      );
  }

  /** Whether days may be uploaded */
  get sharingOn(): boolean {
    return this.sharing;
  }

  // Recording ---------------------------------------------------------------------------------

  private today(): UsageDay {
    const day = utcDay();
    if (!this.delta) this.delta = emptyDay(day);
    else if (this.delta.day !== day) {
      void this.flush();
      this.delta = emptyDay(day);
      this.refreshContext();
    }
    if (!this.dirty) {
      this.dirty = true;
      this.flushTimer = setTimeout(() => void this.flush(), FLUSH_MS);
    }
    return this.delta;
  }

  count(name: string, n = 1): void {
    if (this.recording) {
      addCount(this.today(), name, n);
      if (this.trail.push([Date.now(), name]) > FAULT_REPORT_TRAIL) this.trail.shift();
    } else if (!this.accountId && name.startsWith('install.')) this.keepBeforeAccount(name, n);
  }

  /**
   * The Add to Home Screen steps, and the first open of the Home Screen app, happen before anyone signs in, so those
   * counts wait in localStorage beside the faults of decision 0116 until an account is open (decision 0119).
   */
  private keepBeforeAccount(name: string, n: number): void {
    const day = emptyDay(utcDay());
    addCount(day, name, n);
    keepInStorage(UNCLAIMED_KEY, day, 7);
  }

  timing(name: HistogramName, ms: number): void {
    if (this.recording) addTiming(this.today(), name, Math.round(ms));
  }

  screen(name: string): void {
    this.moveTo(name);
    this.count(`screen.${name}`);
  }

  /** A move between screens, as a hot spot (decision 0483); the same screen again is no move */
  private moveTo(name: string): void {
    if (this.here && this.here !== name) this.count(`path.${this.here}.${name}`);
    this.here = name;
  }

  /** A tap on a control named by `data-usage`, on the screen open now (decision 0483) */
  private onTap = (e: Event): void => {
    const control = (e.target as Element | null)?.closest?.('[data-usage]')?.getAttribute('data-usage');
    if (control && this.here) this.count(`tap.${this.here}.${control}`);
  };

  frames(kind: FrameKind, s: FrameStats): void {
    if (!this.recording) return;
    const day = this.today();
    addCount(day, `frames.${kind}.measured`);
    addCount(day, `frames.${kind}.total`, s.frames);
    addCount(day, `frames.${kind}.slow`, s.slow);
    addCount(day, `frames.${kind}.severe`, s.severe);
    addCount(day, `display.hz${s.hz}`);
    addTiming(day, 'worstFrameMs', Math.round(s.worst));
  }

  /** Card on screen to Show meaning, for how long learners try to recall */
  thought(ms: number): void {
    if (ms >= 0) this.timing('thinkMs', Math.min(MAX_THINK_MS, ms));
  }

  /** A rating of a learned card that was due: the measure of real recall against the target */
  recalled(forgotten: boolean): void {
    this.count('recall.reviewed');
    if (forgotten) this.count('recall.forgotten');
  }

  /**
   * Listen's own counters (decision 0064). They are kept while Listen is open, when nothing else is, and say nothing
   * about the list: no expression, position or number of expressions.
   */
  listen(name: ListenCounter, n = 1): void {
    if (this.active) addCount(this.today(), `listen.${name}`, n);
  }

  /** How long Play took to its first sound (decision 0128): one time, kept while Listen is open */
  listenStart(ms: number): void {
    if (this.active) addTiming(this.today(), 'listenStartMs', Math.round(ms));
  }

  /**
   * A learner's choice changed value (settings.onChange). Counted when the preference is one of COUNTED_CHOICES;
   * Listen's own choices are counted inside Listen too.
   */
  private choiceChanged(key: string): void {
    if (!COUNTED.has(key)) return;
    if (this.recording || (this.active && key.startsWith('listen'))) addCount(this.today(), `setting.${key}`);
  }

  /** Size of today's plan and of the learner's library when the plan is built, and how much of it is done */
  studied(context: StudyContext): void {
    if (!this.recording) return;
    const day = this.today();
    day.context = { ...day.context, ...context };
  }

  /** Time from navigation start to the first screen, recorded once per launch */
  launched(): void {
    if (!this.active) return;
    this.count('launch.count');
    if (!connection.online) this.count('launch.offline');
    this.timing('launchMs', performance.now());
    void this.noteGeneration();
  }

  private async noteGeneration(): Promise<void> {
    const generation = currentRelease()?.generation;
    if (!generation) return;
    const previous = await getKv<number>('generation').catch(() => undefined);
    if (previous && generation > previous) this.count('update.adopted');
    if (previous !== generation) await setKv('generation', generation).catch(() => undefined);
  }

  private newSession(): void {
    this.endSession();
    this.count('session.count');
    this.count(`daypart.${daypart(new Date().getHours())}`);
    if (!connection.online) this.count('session.offline');
    this.lastInput = 0;
    this.sessionStartedAt = Date.now();
    this.saveSessionSpan(this.sessionStartedAt);
  }

  private sessionKey(): string {
    return `fluent.usage.session.${this.accountId}`;
  }

  /** The current session's first and last moment in the app, kept synchronously so a closed app keeps it */
  private saveSessionSpan(end: number): void {
    if (!this.accountId || !this.sessionStartedAt) return;
    // Time in Listen is not part of a session (see quiet()).
    if (this.quietSince) end = Math.min(end, this.quietSince);
    // Storage full or blocked: the session length is lost, nothing else
    writeLocal(this.sessionKey(), { start: this.sessionStartedAt, end });
  }

  /** Records the length of the last session once it is over (a new one starts, or sign-out). */
  private endSession(): void {
    if (!this.accountId) return;
    const span = readLocal<{ start: number; end: number }>(this.sessionKey());
    removeLocal(this.sessionKey());
    if (span && span.end >= span.start) this.timing('sessionMs', span.end - span.start);
    this.sessionStartedAt = 0;
  }

  private onInput = (e: Event): void => {
    if (this.quietSince) return;
    const now = e.timeStamp || performance.now();
    if (this.lastInput && now > this.lastInput && now - this.lastInput <= ACTIVE_GAP_MS)
      this.count('session.activeMs', Math.round(now - this.lastInput));
    this.lastInput = now;
  };

  private onVisibility = (): void => {
    if (document.visibilityState === 'hidden') {
      this.recordTap(this.interactions.finish());
      if (this.here) this.count(`exit.${this.here}`);
      this.hiddenAt = Date.now();
      this.saveSessionSpan(this.hiddenAt);
      this.lastInput = 0;
      this.stash();
      // A short session sends the day's waiting upload as it is put away (decision 0480)
      if (this.spreadTimer) void this.upload(false, false);
      return;
    }
    if (this.hiddenAt && !this.quietSince && startsNewSession(Date.now() - this.hiddenAt)) this.newSession();
    this.hiddenAt = 0;
    this.refreshContext();
    void this.recover().then(() => this.upload());
  };

  private onPageHide = (): void => {
    this.saveSessionSpan(Date.now());
    this.stash();
  };

  private stashKey(accountId = this.accountId): string {
    return `fluent.usage.pending.${accountId}`;
  }

  /** Synchronous save of pending changes for the unload path (see the file comment). */
  private stash(): void {
    const delta = this.delta;
    if (!this.accountId || !delta || !this.dirty) return;
    if (!keepInStorage(this.stashKey(), delta)) {
      void this.flush();
      return;
    }
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    this.delta = emptyDay(delta.day);
    this.dirty = false;
  }

  /**
   * Moves stashed changes into the local store, with the faults met before an account was open and those the service
   * worker kept (decision 0116). Fault details are dropped while the owner has them switched off.
   */
  private async recover(): Promise<void> {
    if (!this.accountId) return;
    const accountId = this.accountId;
    const days = takeFromStorage(this.stashKey());
    const unclaimed = [...takeFromStorage(UNCLAIMED_KEY), ...(await takeUnclaimed().catch(() => []))];
    for (const day of unclaimed) {
      if (!this.diagnostics) delete day.faults;
      days.push(day);
    }
    // A full phone refuses the store too (decision 0116): what it refused waits in localStorage for the next try
    for (const day of days)
      await addDelta(accountId, day, !this.sharing).catch(() => keepInStorage(this.stashKey(accountId), day));
  }

  /** The owner's switch for fault details, as the last upload's answer left it (usage-store.ts) */
  private async readSwitch(): Promise<void> {
    const on = await getKv<boolean>('diagnostics').catch(() => undefined);
    this.diagnostics = on !== false;
  }
  private onOnline = (): void => void this.upload();

  private observeLongFrames(): void {
    if (!PerformanceObserver.supportedEntryTypes?.includes('long-animation-frame')) return;
    try {
      this.loaf = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          this.count('loaf.count');
          this.count('loaf.ms', Math.round(entry.duration));
        }
      });
      this.loaf.observe({ type: 'long-animation-frame', buffered: false });
    } catch {
      this.loaf = null;
    }
  }

  /**
   * Tap response (histogram tapMs): each tap, click or key to the next frame painted, at its slowest entry. Event Timing
   * reports only entries of 16 ms or more, which is nearly every interaction, as a frame alone takes that long.
   */
  private observeTaps(): void {
    if (!PerformanceObserver.supportedEntryTypes?.includes('event')) return;
    try {
      this.taps = new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as PerformanceEventTiming[])
          this.recordTap(this.interactions.add(entry.interactionId ?? 0, entry.duration));
      });
      this.taps.observe({ type: 'event', durationThreshold: 16, buffered: false } as PerformanceObserverInit);
    } catch {
      this.taps = null;
    }
  }

  private recordTap(ms: number | null): void {
    if (ms !== null) this.timing('tapMs', ms);
  }

  /** Device and settings snapshot; the newest one of a day is kept. */
  refreshContext(): void {
    if (!this.recording) return;
    const day = this.today();
    const prefs = settings.prefs;
    const context: UsageContext = {
      platform: platform(),
      standalone: standalone(),
      viewport: Math.round(innerWidth / 10) * 10,
      dpr: Math.round(devicePixelRatio * 100) / 100,
      theme: nightShown(prefs.appearance) ? 'night' : 'day',
      appearance: prefs.appearance,
      interfaceLanguage: prefs.interface,
      explanations: prefs.explanations,
      speed: prefs.speed,
      newPerDay: prefs.newPerDay,
      retention: prefs.retention,
      reducedMotion: prefersReducedMotion(),
      offlineReady: sw.status.offlineReady,
      fullLibrary: sw.status.bulk === 'complete',
      gestures: encodeLayout(prefs.gestures)
    };
    const release = releaseName('·');
    if (release) context.release = release;
    // Why a newer release waits (decision 0116). The browser and system come from the upload's User-Agent (Worker).
    if (sw.status.updateWaitsFor) context.updateWaits = sw.status.updateWaitsFor;
    day.context = { ...day.context, ...context };
    if (this.storageDay !== day.day) {
      this.storageDay = day.day;
      void Promise.all([navigator.storage?.estimate?.(), storageProtected()])
        .then(([estimate, persisted]) => {
          if (!this.active) return;
          const d = this.today();
          if (estimate?.usage !== undefined) d.context.storageMb = Math.round(estimate.usage / 1e5) / 10;
          if (estimate?.quota !== undefined) d.context.quotaMb = Math.round(estimate.quota / 1e6);
          if (typeof persisted === 'boolean') d.context.persisted = persisted;
        })
        .catch(() => undefined);
    }
  }

  // Storing and uploading -----------------------------------------------------------------------

  /** Merges the in-memory changes into the local store. */
  async flush(): Promise<void> {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    const delta = this.delta;
    const accountId = this.accountId;
    if (!delta || !accountId || !this.dirty) return;
    this.delta = emptyDay(utcDay());
    this.dirty = false;
    try {
      await addDelta(accountId, delta, !this.sharing);
    } catch {
      // Keep the counts for the next attempt rather than losing them.
      if (this.delta.day === delta.day) {
        this.delta = mergeDay(delta, this.delta);
        this.dirty = true;
      }
    }
  }

  /**
   * Stores pending changes, then uploads once a day (usage-store.ts). A returning phone's daily upload waits for a
   * moment drawn in this session, or goes as the app is put away, so the evening's opens do not all upload at once
   * (decision 0480); `spread` false sends without that wait.
   */
  upload(force = false, spread = true): Promise<UploadOutcome> {
    this.retryAttempts();
    this.sendReports();
    if (!this.accountId || !this.sharing) return Promise.resolve('disabled');
    if (this.uploading) return this.uploading;
    const accountId = this.accountId;
    if (this.spreadTimer) {
      clearTimeout(this.spreadTimer);
      this.spreadTimer = null;
    }
    this.uploading = (async () => {
      this.refreshContext();
      await this.recover();
      await this.flush();
      const hold = spread && !force ? await holdUpload(accountId).catch(() => 0) : 0;
      if (hold) {
        this.comeBackIn(accountId, hold);
        return 'spread' as const;
      }
      const outcome = await uploadIfDue({ accountId, force, online: connection.online }).catch(() => 'failed' as const);
      if (outcome === 'offline' || outcome === 'failed') void this.registerBackgroundSync();
      await this.readSwitch();
      return outcome;
    })().finally(() => (this.uploading = null));
    return this.uploading;
  }

  /** Asks for the upload again at its drawn moment, while this page stays open (decision 0480) */
  private comeBackIn(accountId: string, wait: number): void {
    if (this.accountId !== accountId || this.spreadTimer) return;
    this.spreadTimer = setTimeout(() => {
      this.spreadTimer = null;
      void this.upload();
    }, wait);
  }

  /**
   * Android Chrome can finish an upload after the app is closed: one-off Background Sync when the
   * connection returns, and Periodic Background Sync roughly daily for installed apps. Safari has neither;
   * there the next launch uploads.
   */
  private async registerBackgroundSync(): Promise<void> {
    try {
      const reg = (await navigator.serviceWorker?.ready) as ServiceWorkerRegistration & {
        sync?: { register(tag: string): Promise<void> };
      };
      await reg?.sync?.register(USAGE_SYNC_TAG);
    } catch {
      /* not supported or not allowed */
    }
  }

  async registerPeriodicSync(): Promise<void> {
    if (this.sharing && standalone()) await registerPeriodicSync(USAGE_SYNC_TAG, 12 * HOUR_MS);
  }
}

export const usage = new UsageCollector();
