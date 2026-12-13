/**
 * Usage statistics collector (docs/decisions/0011-usage-statistics.md).
 *
 * Counting is a synchronous in-memory add, so it never slows a swipe or a rating. Changes are merged
 * into the local store within two seconds. When the app goes to the background or the page unloads,
 * pending changes are written synchronously to localStorage instead, because an IndexedDB transaction
 * started during unload can be aborted; the next start or return to the foreground moves them into the
 * store. Days are uploaded about once every 24 hours. Without a connection the app keeps collecting; the store holds the days until
 * an upload succeeds. Collection never stops: switching Share usage statistics off in Advanced only stops
 * uploads, and what is recorded while it is off stays on the phone for good (usage-store.ts, localOnly).
 */
import {
  addCount,
  addError,
  addTiming,
  daypart,
  emptyDay,
  mergeDay,
  type FrameKind,
  type HistogramName,
  type UsageContext,
  type UsageDay
} from '@fluent/shared/usage';
import { currentRelease } from './content.ts';
import { encodeLayout } from './gestures.ts';
import { platform, standalone } from './platform.ts';
import { settings } from './settings.svelte.ts';
import { sw } from './sw-client.svelte.ts';
import { utcDay } from '@fluent/shared/time';
import { addDelta, getKv, keepLocal, setActiveAccount, setKv, uploadIfDue, type UploadOutcome } from './usage-store.ts';

/** Changes reach the local store within two seconds, so closing the app loses at most that much. */
const FLUSH_MS = 2_000;
const NEW_SESSION_AFTER_MS = 5 * 60_000;
const ACTIVE_GAP_MS = 30_000;
const HOURLY = 60 * 60_000;
const SYNC_TAG = 'fluent-usage';
const MAX_THINK_MS = 120_000;

/** Learner state reported with the day, numbers only (no card) */
interface StudyContext {
  planSize: number;
  overdue: number;
  learned: number;
}

export interface FrameStats {
  frames: number;
  slow: number;
  severe: number;
  worst: number;
  hz: 60 | 90 | 120;
}

function sourceOf(file: string | undefined, line?: number, col?: number): string {
  const name = (file ?? '').split(/[?#]/)[0]!.split('/').pop() || 'inline';
  return line ? `${name}:${line}:${col ?? 0}` : name;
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
  private early: { message: string; source: string; kind: 'error.js' | 'error.promise' }[] = [];
  private loaf: PerformanceObserver | null = null;
  /** When Listen opened, while it is open (quiet); else 0 */
  private quietSince = 0;

  /** True while statistics are being collected, which is whenever an account is open */
  get active(): boolean {
    return !!this.accountId;
  }

  /** Collecting, and not inside Listen */
  private get recording(): boolean {
    return !!this.accountId && !this.quietSince;
  }

  /**
   * Listen keeps no statistics (decision 0046). While it is open nothing is counted, timed or recorded as an error,
   * its time is left out of the session's length and active time, and returning from it never starts a new session.
   * Every other screen is measured as before, and days recorded earlier are uploaded as usual.
   */
  quiet(on: boolean): void {
    if (on === !!this.quietSince) return;
    const now = Date.now();
    if (on) {
      this.saveSessionSpan(now);
      this.quietSince = now;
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
      this.recordError('error.js', e.message || 'Script error', sourceOf(e.filename, e.lineno, e.colno));
    });
    addEventListener('unhandledrejection', (e: PromiseRejectionEvent) => {
      const reason = e.reason as { message?: string; stack?: string } | undefined;
      const frame = /\(?([^\s()]+):(\d+):(\d+)\)?/.exec(reason?.stack?.split('\n')[1] ?? '');
      this.recordError(
        'error.promise',
        reason?.message ?? String(e.reason),
        frame ? sourceOf(frame[1], Number(frame[2]), Number(frame[3])) : ''
      );
    });
  }

  private recordError(kind: 'error.js' | 'error.promise', message: string, source: string): void {
    if (this.quietSince) return;
    if (!this.accountId) {
      if (this.early.length < 10) this.early.push({ kind, message, source });
      return;
    }
    this.count(kind);
    addError(this.today(), message, source);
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
    await this.recover();
    for (const e of this.early.splice(0)) this.recordError(e.kind, e.message, e.source);
    this.newSession();
    this.refreshContext();
    document.addEventListener('visibilitychange', this.onVisibility);
    addEventListener('pagehide', this.onPageHide);
    addEventListener('online', this.onOnline);
    for (const type of ['pointerdown', 'keydown', 'wheel', 'scroll'] as const)
      addEventListener(type, this.onInput, { capture: true, passive: true });
    this.hourly = setInterval(() => void this.upload(), HOURLY);
    this.observeLongFrames();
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
    for (const type of ['pointerdown', 'keydown', 'wheel', 'scroll'] as const)
      removeEventListener(type, this.onInput, { capture: true });
    if (this.hourly) clearInterval(this.hourly);
    this.hourly = null;
    this.loaf?.disconnect();
    this.loaf = null;
    this.accountId = null;
    this.sharing = false;
    this.delta = null;
    await setActiveAccount(null).catch(() => undefined);
  }

  /**
   * The Advanced switch. Collection goes on either way. Off: nothing recorded so far or from now on is
   * uploaded (it stays on the phone). On: days recorded from now on may be uploaded again.
   */
  async setEnabled(on: boolean): Promise<void> {
    const id = this.accountId;
    if (!id || this.sharing === on) return;
    // Pending changes belong to the old setting, so store them under it before switching.
    await this.recover();
    await this.flush();
    this.sharing = on;
    if (!on) await keepLocal(id).catch(() => undefined);
    await setActiveAccount(on ? id : null).catch(() => undefined);
    if (on) void this.upload();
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
    if (this.recording) addCount(this.today(), name, n);
  }

  timing(name: HistogramName, ms: number): void {
    if (this.recording) addTiming(this.today(), name, Math.round(ms));
  }

  screen(name: string): void {
    this.count(`screen.${name}`);
  }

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

  /** Size of today's plan and of the learner's library, when the plan is built */
  studied(context: StudyContext): void {
    if (!this.recording) return;
    const day = this.today();
    day.context = { ...day.context, ...context };
  }

  /** Time from navigation start to the first screen, recorded once per launch */
  launched(): void {
    if (!this.active) return;
    this.count('launch.count');
    if (!navigator.onLine) this.count('launch.offline');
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
    if (!navigator.onLine) this.count('session.offline');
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
    try {
      localStorage.setItem(this.sessionKey(), JSON.stringify({ start: this.sessionStartedAt, end }));
    } catch {
      /* storage full or blocked: the session length is lost, nothing else */
    }
  }

  /** Records the length of the last session once it is over (a new one starts, or sign-out). */
  private endSession(): void {
    if (!this.accountId) return;
    try {
      const raw = localStorage.getItem(this.sessionKey());
      localStorage.removeItem(this.sessionKey());
      const span = raw ? (JSON.parse(raw) as { start: number; end: number }) : null;
      if (span && span.end >= span.start) this.timing('sessionMs', span.end - span.start);
    } catch {
      /* nothing to record */
    }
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
      this.hiddenAt = Date.now();
      this.saveSessionSpan(this.hiddenAt);
      this.lastInput = 0;
      this.stash();
      return;
    }
    if (this.hiddenAt && !this.quietSince && Date.now() - this.hiddenAt >= NEW_SESSION_AFTER_MS) this.newSession();
    this.hiddenAt = 0;
    this.refreshContext();
    void this.recover().then(() => this.upload());
  };

  private onPageHide = (): void => {
    this.saveSessionSpan(Date.now());
    this.stash();
  };

  private stashKey(): string {
    return `fluent.usage.pending.${this.accountId}`;
  }

  /** Synchronous save of pending changes for the unload path (see the file comment). */
  private stash(): void {
    const delta = this.delta;
    if (!this.accountId || !delta || !this.dirty) return;
    try {
      const key = this.stashKey();
      const days = JSON.parse(localStorage.getItem(key) ?? '[]') as UsageDay[];
      const same = days.find((d) => d.day === delta.day);
      if (same) mergeDay(same, delta);
      else days.push(delta);
      localStorage.setItem(key, JSON.stringify(days));
      if (this.flushTimer) clearTimeout(this.flushTimer);
      this.flushTimer = null;
      this.delta = emptyDay(delta.day);
      this.dirty = false;
    } catch {
      void this.flush();
    }
  }

  /** Moves stashed changes into the local store. */
  private async recover(): Promise<void> {
    if (!this.accountId) return;
    let days: UsageDay[] = [];
    const key = this.stashKey();
    try {
      days = JSON.parse(localStorage.getItem(key) ?? '[]') as UsageDay[];
      localStorage.removeItem(key);
    } catch {
      return;
    }
    for (const day of days) await addDelta(this.accountId, day, !this.sharing).catch(() => undefined);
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

  /** Device and settings snapshot; the newest one of a day is kept. */
  refreshContext(): void {
    if (!this.recording) return;
    const day = this.today();
    const release = currentRelease();
    const prefs = settings.prefs;
    const night =
      document.documentElement.dataset.theme === 'night' ||
      (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
    const context: UsageContext = {
      platform: platform(),
      standalone: standalone(),
      viewport: Math.round(innerWidth / 10) * 10,
      dpr: Math.round(devicePixelRatio * 100) / 100,
      theme: night ? 'night' : 'day',
      appearance: prefs.appearance,
      interfaceLanguage: prefs.interface,
      explanations: prefs.explanations,
      speed: prefs.speed,
      newPerDay: prefs.newPerDay,
      retention: prefs.retention,
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      offlineReady: sw.status.offlineReady,
      fullLibrary: sw.status.bulk === 'complete',
      gestures: encodeLayout(prefs.gestures)
    };
    if (release) context.release = `${release.generation}·${release.manifest.releaseId.slice(0, 8)}`;
    day.context = { ...day.context, ...context };
    if (this.storageDay !== day.day) {
      this.storageDay = day.day;
      void Promise.all([navigator.storage?.estimate?.(), navigator.storage?.persisted?.()])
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

  /** Stores pending changes, then uploads if 24 hours have passed since the last upload. */
  upload(force = false): Promise<UploadOutcome> {
    if (!this.accountId || !this.sharing) return Promise.resolve('disabled');
    if (this.uploading) return this.uploading;
    const accountId = this.accountId;
    this.uploading = (async () => {
      this.refreshContext();
      await this.flush();
      const outcome = await uploadIfDue({ accountId, force }).catch(() => 'failed' as const);
      if (outcome === 'offline' || outcome === 'failed') void this.registerBackgroundSync();
      return outcome;
    })().finally(() => (this.uploading = null));
    return this.uploading;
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
      await reg?.sync?.register(SYNC_TAG);
    } catch {
      /* not supported or not allowed */
    }
  }

  async registerPeriodicSync(): Promise<void> {
    if (!this.sharing || !standalone()) return;
    try {
      const reg = (await navigator.serviceWorker?.ready) as ServiceWorkerRegistration & {
        periodicSync?: { register(tag: string, options: { minInterval: number }): Promise<void> };
      };
      if (!reg?.periodicSync) return;
      const status = await navigator.permissions
        ?.query({ name: 'periodic-background-sync' as PermissionName })
        .catch(() => null);
      if (status && status.state !== 'granted') return;
      await reg.periodicSync.register(SYNC_TAG, { minInterval: 12 * 60 * 60 * 1000 });
    } catch {
      /* not supported or not allowed */
    }
  }
}

export const usage = new UsageCollector();
