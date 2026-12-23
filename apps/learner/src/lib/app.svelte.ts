/**
 * Boot and account orchestration. A returning learner opens straight from local storage:
 * no authentication, sync or update request sits on the path to the first card. Only a phone with no history right
 * after sign-in waits, for at most RESTORE_WAIT_MS, for the progress on the server (decision 0114).
 */
import { endListen } from './listen/listen-entry.ts';
import type { GoogleHandoff, GoogleStart, MeResponse, SignInOptions } from '@fluent/shared/api';
import { beginHandoff, clearHandoff, pendingHandoff } from '@fluent/shared/google-sign-in';
import { ApiFailure, api } from './api.ts';
import { prepareInterface } from './i18n/i18n.svelte.ts';
import { BUILD_MARK } from './release/build-mark.ts';
import {
  readLocalAccount,
  writeLocalAccount,
  UserDb,
  type LocalAccount,
  type PersonalExpression,
  type OutboxRecord
} from './storage/db.ts';
import { queued } from './progress/progress-log.ts';
import type { SyncHost } from './progress/progress-sync.ts';
import { removePersonal, savePersonal } from './study/study-writes.ts';
import { resumeSync, startSync, stopSync, syncNow } from './progress/sync-status.svelte.ts';
import {
  alphabeticalCatalog,
  clip,
  loadContent,
  registerPersonal,
  SignedOutError,
  unregisterPersonal,
  type Card
} from './study/content.ts';
import { whenIdle } from './platform/idle.ts';
import { watchForReleases } from './release/release-watch.ts';
import { googleCancelled, signUpPaused } from './sign-in/sign-in-outcome.ts';
import { SIGN_IN_CHECKED_KEY, confirmSignIn, signInCheckDue } from './sign-in/sign-in-check.ts';
import { typeset } from '@fluent/shared/typeset';
import { router } from './router.svelte.ts';
import { settings } from './settings.svelte.ts';
import { reminders } from './reminders.svelte.ts';
import { study } from './study/study.svelte.ts';
import { forgetLibrary } from './library/library-memo.ts';
import { forgetDraft } from './library/add-draft.ts';
import { forgetReportDraft } from './usage/report-draft.ts';
import { homeScreen } from './platform/home-screen.svelte.ts';
import { readLocal, removeLocal, writeLocal } from './storage/local-record.ts';
import { runShown } from './usage/last-run.ts';
import { sw } from './release/sw-client.svelte.ts';
import { usage } from './usage/usage.ts';
import { records as usageRecords } from './usage/usage-store.ts';
import { buildProfile, type LearnerProfile } from './progress/profile.ts';
import { HOUR_MS, pause } from '@fluent/shared/time';

/** How long a new phone waits after sign-in for its progress from the server before the first card (decision 0114) */
const RESTORE_WAIT_MS = 15_000;
/** After this long the splash says the wait is longer than usual and that Fluent opens anyway (decision 0188) */
const RESTORE_SLOW_MS = 4_000;
/** How long Sign out waits for unsent progress to reach the account before it signs out anyway */
const SIGN_OUT_SAVE_MS = 3_000;

/** Kept because Google's page replaces this one: see `confirming` */
const CONFIRMING_KEY = 'fluent.confirming';

/** Nothing studied on this phone yet and Your way never answered: the first sign-in here (decision 0079) */
function firstRun(): boolean {
  return study.states.size === 0 && !settings.prefs.choicesMade;
}

export type BootState = 'booting' | 'signed-out' | 'ready' | 'failed';

class AppState {
  boot = $state<BootState>('booting');
  account = $state<LocalAccount | null>(null);
  /** How this learner studies, built on the phone and never uploaded (profile.ts) */
  profile = $state<LearnerProfile | null>(null);
  personal = $state<PersonalExpression[]>([]);
  pendingEmail = $state('');
  /** When the last code was requested, and until when the Worker refuses another one for an address, for the Resend countdown */
  codeSentAt = $state(0);
  codeWait = $state(0);
  codeRefused = $state<{ email: string; until: number } | null>(null);
  invitationInfo = $state<MeResponse['invitations']>();
  saveInvitations(info: MeResponse['invitations']) {
    if (!info || !this.db) return;
    const { mode, available, earned } = info;
    this.invitationInfo = { mode, available, earned };
    void this.db.setMeta('invitationInfo', { mode, available, earned }).catch(() => undefined);
  }
  invitation = $state('');
  invitationLink = $state<string | null>(null);
  needsInvitation = $state(false);
  alreadyJoined = $state(false);
  signInOptions = $state<SignInOptions | null>(null);
  /** The last sign-in was refused because sign-up is paused and the person has no account: Sign in says why (decision 0045) */
  signUpRefused = $state(false);
  /** The person closed Google's page without choosing an account: Sign in offers its ways again (decision 0188) */
  googleCancelled = $state(false);
  /** The Worker said this phone's session has ended: All done offers Sign in, and new releases wait for it (0106) */
  sessionEnded = $state(false);
  /** The person signs in again to change their passkeys, which they then return to (decision 0534) */
  confirming = $state(readLocal(CONFIRMING_KEY) === true);
  /** Someone has just signed in: whether to ask about a passkey is still to be decided, or the question is up (0537) */
  passkeyOffer = $state(false);
  /** A new phone right after sign-in: the splash says its progress is on the way (decision 0114) */
  restoring = $state(false);
  /** That wait has passed RESTORE_SLOW_MS: the splash says Fluent opens anyway (decision 0188) */
  restoreSlow = $state(false);
  /** The wait ended before the progress came: the first screen says it keeps coming (decision 0188) */
  restoreContinues = $state(false);
  online = $state(navigator.onLine);
  db: UserDb | null = null;

  readonly buildMark = BUILD_MARK;

  async start(): Promise<void> {
    const link = location.pathname === '/invite' ? location.hash.slice(1) : null;
    if (link !== null) router.go('/sign-in', { replace: true, direction: 'none' });
    addEventListener('online', () => {
      this.online = true;
      if (settings.prefs.downloadAll) void sw.request({ type: 'status' });
      void this.flushOutbox();
    });
    addEventListener('offline', () => (this.online = false));
    void sw.register((err) => usage.fault('worker', err, 'register'));
    watchForReleases(() => router.route.name);
    // The worker was refused a new release: ask the Worker whether this phone's session has ended (decision 0106)
    $effect.root(() => {
      $effect(() => {
        if (sw.status.updateWaitsFor === 'sign-in' && this.boot === 'ready') void this.checkSignIn(true);
      });
    });
    let readable = true;
    // The phone's language, loaded while the account is read: what someone signed out sees (decision 0083)
    const copy = prepareInterface();
    const account = await readLocalAccount().catch((err: unknown) => {
      // The learner's data could not be read: Sign in shows, as if signed out (decision 0116 counts it)
      readable = false;
      usage.fault('boot', err, 'account');
      return undefined;
    });
    if (!account || account.locked) {
      this.pendingEmail = account?.email ?? '';
      await copy;
      this.invitationLink = link;
      this.boot = 'signed-out';
      // Someone new on this phone starts at the welcome; someone who signed out goes straight to Sign in (0079).
      const name = router.route.name;
      if (!name.startsWith('sign-in') && name !== 'welcome')
        router.go(account ? '/sign-in' : '/welcome', { replace: true, direction: 'none' });
      if (readable) this.started();
      else runShown();
      return;
    }
    this.alreadyJoined = link !== null;
    await this.open(account);
  }

  /**
   * Tells the service worker that this release started: Sign in or the first card is on screen. A release that never
   * says so twice is rolled back, so Sign in counts too, or a learner who is signed out would lose a new release by
   * opening Fluent three times (R53).
   */
  private started(): void {
    runShown();
    requestAnimationFrame(() => {
      sw.booted();
      // The first open of the Home Screen app counts before anyone has signed in there (decision 0119)
      homeScreen.launched();
    });
  }

  /** Rebuilds the learner profile from the review log and the stored usage days, once per launch. */
  private async refreshProfile(): Promise<void> {
    const db = this.db;
    const account = this.account;
    if (!db || !account) return;
    try {
      const [reviews, days] = await Promise.all([db.allReviews(), usageRecords(account.id)]);
      const profile = buildProfile({
        reviews,
        days: days.map((d) => d.data),
        newPerDay: settings.prefs.newPerDay,
        retention: settings.prefs.retention,
        now: Date.now()
      });
      await db.setMeta('profile', profile);
      if (this.db === db) this.profile = profile;
    } catch (err) {
      console.error('profile failed', err);
    }
  }

  /** Progress sync for an open account (decision 0114): what the merge changes, the app takes over */
  private syncHost(db: UserDb, accountId: string): Omit<SyncHost, 'report'> {
    return {
      db,
      accountId,
      auto: () => settings.prefs.autoSync,
      signedOut: () => {
        if (this.db === db && !this.sessionEnded) {
          this.sessionEnded = true;
          usage.count('signIn.ended');
        }
      },
      hooks: {
        settings: async (changes) => {
          const changed = await settings.applySynced(db, changes);
          if (changed.includes('newPerDay') || changed.includes('topics')) study.planChanged();
        },
        personal: (saved, deleted) => this.adoptPersonal(db, saved, deleted),
        cards: (ids) => void study.adopt(db, ids),
        relevel: () => void study.relevel(db),
        startAsNew: (erase) => this.startAsNew(db, erase)
      }
    };
  }

  /**
   * An administrator made this account start as new, on staging only (decision 0402). What could still write from the
   * screen stops first. Then the phone forgets the account and opens on the welcome, as for someone new to Fluent.
   */
  private async startAsNew(db: UserDb, erase: () => Promise<unknown>): Promise<void> {
    if (this.db !== db) return;
    endListen();
    stopSync();
    study.dispose();
    if (reminders.choice !== 'off') await reminders.turnOff();
    await usage.stop();
    await erase();
    await api('/api/v1/auth/logout', { method: 'POST' }).catch(() => undefined);
    await writeLocalAccount(null);
    location.replace('/');
  }

  /**
   * A phone with no history right after sign-in (a new phone, a reinstall, storage the browser cleared): the progress
   * on the server comes down before the first card, for at most RESTORE_WAIT_MS. What is left keeps coming after.
   * An account the server says has nothing saved (a new one) opens at once (decision 0188).
   */
  private async restore(db: UserDb, accountId: string, savedProgress: boolean | undefined): Promise<void> {
    if (savedProgress === false || !settings.prefs.autoSync || !navigator.onLine) return;
    const counts = await Promise.all((['cards', 'reviews', 'personal'] as const).map((store) => db.count(store)));
    if (counts.some((n) => n > 0)) return;
    this.restoring = true;
    const slow = setTimeout(() => (this.restoreSlow = true), RESTORE_SLOW_MS);
    try {
      const engine = startSync(this.syncHost(db, accountId));
      // False when the wait ran out, or the round failed or left some for later: either way it keeps coming
      const came = await Promise.race([
        engine.then((e) => e?.now()).then((done) => done !== false),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(false), RESTORE_WAIT_MS))
      ]);
      this.restoreContinues = !came;
    } catch (err) {
      console.warn('restore failed', err);
    } finally {
      clearTimeout(slow);
      this.restoring = false;
      this.restoreSlow = false;
    }
  }

  /** Opens an account's profile; `signIn` is the Worker's answer when this follows a sign-in on this phone */
  private async open(account: LocalAccount, signIn?: MeResponse): Promise<void> {
    if (this.account?.id !== account.id) {
      forgetLibrary();
      forgetDraft();
    }
    this.boot = 'booting';
    try {
      this.account = account;
      this.invitationInfo = undefined;
      this.db = await UserDb.open(account.id);
      // The account starts as new since this phone last looked: its old copy goes before anything reads it (0402)
      if (signIn?.erasedProgress)
        await (await import('./progress/progress-sync.ts')).eraseCopy(this.db, account.id, signIn.erasedProgress);
      await settings.load(this.db);
      // The learner's interface language loads beside the content, never after it (decision 0083)
      const copy = prepareInterface();
      void usage.start(account.id, settings.prefs.shareUsage);
      const restoring = signIn ? this.restore(this.db, account.id, signIn.savedProgress) : null;
      await loadContent();
      await restoring;
      await this.loadPersonal();
      await study.init(this.db, account.id);
      await copy;
      this.saveInvitations(signIn?.invitations);
      this.boot = 'ready';
      // Right after the first sign-in on this phone, Your way comes before the first card (decision 0079). Google's
      // answer to Sign in again stays, so its screen collects it (decision 0106).
      if (router.route.name.startsWith('sign-in') && !(router.route.name === 'sign-in-google' && this.googlePending()))
        router.go(firstRun() ? '/your-way' : '/', { replace: true, direction: 'none' });
      this.started();
      // Everything below is background work after the first card is on screen.
      const db = this.db;
      requestAnimationFrame(() => {
        if (!signIn)
          void db
            .meta<MeResponse['invitations']>('invitationInfo')
            .then((info) => {
              if (this.db === db && !this.invitationInfo) this.invitationInfo = info;
            })
            .catch(() => undefined);
        usage.launched();
        if (this.db === db) void startSync(this.syncHost(db, account.id));
        void sw.request({ type: 'setup' });
        void this.checkSignIn();
        void this.flushOutbox();
        void this.refreshSubmissions();
        void sw.persist();
        whenIdle(alphabeticalCatalog, 4000);
        whenIdle(() => void this.refreshProfile(), 8000);
        setTimeout(() => {
          void usage.upload();
          void usage.registerPeriodicSync();
        }, 3000);
      });
    } catch (err) {
      if (err instanceof SignedOutError) {
        this.pendingEmail = account.email;
        this.boot = 'signed-out';
        router.go('/sign-in', { replace: true, direction: 'none' });
        this.started();
        return;
      }
      console.error('boot failed', err);
      // Before usage.start this is kept for the next launch to count, as the learner's data may not have opened (R122)
      usage.fault('boot', err);
      runShown();
      this.boot = 'failed';
    }
  }

  async retry(): Promise<void> {
    const account = this.account ?? (await readLocalAccount());
    if (account) await this.open(account);
  }

  /** Sign-up mode and human check for the sign-in screens; kept from the last answer when offline */
  async loadSignInOptions(): Promise<SignInOptions | null> {
    try {
      this.signInOptions = await api<SignInOptions>('/api/v1/auth/options', { timeoutMs: 8000 });
    } catch {
      // Offline or unreachable: the screens keep what they had, and sending a code says why it failed.
    }
    return this.signInOptions;
  }

  async verify(email: string, code: string): Promise<void> {
    let res: MeResponse;
    try {
      res = await api<MeResponse>('/api/v1/auth/verify', { body: { email, code } });
    } catch (err) {
      this.signUpRefused = signUpPaused(err);
      this.needsInvitation = err instanceof ApiFailure && err.code === 'INVITATION_REQUIRED';
      throw err;
    }
    await this.signedIn(res);
  }

  /** Leaves for Google's account chooser (decision 0022); Google sends the person back to /sign-in/google */
  async startGoogle(): Promise<void> {
    const body: GoogleHandoff = {
      invitation: this.invitation || undefined,
      handoff: beginHandoff('learner'),
      returnTo: 'learner'
    };
    const { url } = await api<GoogleStart>('/api/v1/auth/google/start', { body });
    location.assign(url);
  }

  /** True when this app started a Google sign-in in the last 10 minutes that it has not collected yet */
  googlePending(): boolean {
    return pendingHandoff('learner') !== null;
  }

  /**
   * Collects the session of the Google sign-in this app started. Returns 'pending' while Google has not answered,
   * and 'elsewhere' when this page did not start one (Google's sheet on an installed iPhone app: the app collects it).
   */
  async finishGoogle(): Promise<'signed-in' | 'pending' | 'elsewhere'> {
    const handoff = pendingHandoff('learner');
    if (!handoff) return 'elsewhere';
    let res: MeResponse | { pending: true };
    try {
      res = await api<MeResponse | { pending: true }>('/api/v1/auth/google/collect', { body: { handoff } });
    } catch (err) {
      if (!(err instanceof ApiFailure) || err.status !== 0) clearHandoff('learner');
      this.signUpRefused = signUpPaused(err);
      this.needsInvitation = err instanceof ApiFailure && err.code === 'INVITATION_REQUIRED';
      this.googleCancelled = googleCancelled(err);
      throw err;
    }
    if ('pending' in res) return 'pending';
    clearHandoff('learner');
    await this.signedIn(res);
    return 'signed-in';
  }

  /** Takes the answer of any sign-in that worked: by code, by Google or with a passkey */
  async signedIn(res: MeResponse): Promise<void> {
    this.invitation = '';
    this.invitationLink = null;
    this.needsInvitation = false;
    const { confirming } = this;
    this.confirm(false);
    this.passkeyOffer = !confirming;
    const previous = await readLocalAccount();
    const account: LocalAccount = { ...res.user, signedInAt: Date.now(), locked: false };
    if (this.boot === 'ready' && this.account?.id === account.id) {
      // Signed in again while studying (decision 0106): the open profile stays, and the waiting release downloads now.
      await writeLocalAccount(account);
      this.account = account;
      this.saveInvitations(res.invitations);
      this.sessionEnded = false;
      void this.db?.setMeta(SIGN_IN_CHECKED_KEY, Date.now()).catch(() => undefined);
      if (confirming) router.returnTo('/settings/passkeys');
      else router.go('/', { replace: true, direction: 'back' });
      void sw.request({ type: 'setup' });
      resumeSync();
      return;
    }
    if (previous && previous.id !== account.id) {
      // Another account signs in on this device: close the previous profile without deleting it.
      endListen();
      stopSync();
      study.dispose();
      this.db?.close();
      this.db = null;
    }
    await writeLocalAccount(account);
    await this.open(account, res);
  }

  /**
   * Once a day online, after the first card, confirms with the Worker that this phone is still signed in, which also
   * keeps the session and its cookie for another 180 days (decision 0106, R108). `force` asks now, when the service
   * worker was refused a new release; at most once a minute.
   */
  private signInCheck: { at: number; running: boolean } = { at: 0, running: false };
  private async checkSignIn(force = false): Promise<void> {
    const db = this.db;
    if (!db || !navigator.onLine || this.signInCheck.running) return;
    if (force ? Date.now() - this.signInCheck.at < 60_000 : !signInCheckDue(await db.meta<number>(SIGN_IN_CHECKED_KEY)))
      return;
    this.signInCheck = { at: Date.now(), running: true };
    try {
      const result = await confirmSignIn((me) => {
        if (this.db === db && me.user.id === this.account?.id) this.saveInvitations(me.invitations);
      });
      if (this.db !== db) return;
      if (result === 'signed-in') {
        this.sessionEnded = false;
        await db.setMeta(SIGN_IN_CHECKED_KEY, Date.now());
      } else if (result === 'ended' && !this.sessionEnded) {
        this.sessionEnded = true;
        usage.count('signIn.ended');
      }
    } catch (err) {
      console.warn('sign-in check failed', err);
    } finally {
      this.signInCheck.running = false;
    }
  }

  /** Sign in again after the session ended, from All done or Check for updates. Study stays open behind Sign in. */
  signInAgain(): void {
    if (!this.account) return;
    this.confirm(false);
    usage.count('signIn.again');
    // Check for updates may ask before the Worker's answer is in: the worker was already refused the release
    this.sessionEnded = true;
    this.pendingEmail = this.account.email;
    router.go('/sign-in');
  }

  /** Signs in again to change the account's passkeys, and comes back to them (decision 0534) */
  confirmAccount(): void {
    this.confirm(true);
    this.pendingEmail = this.account?.email ?? '';
    router.go('/sign-in');
  }

  private confirm(on: boolean): void {
    this.confirming = on;
    if (on) writeLocal(CONFIRMING_KEY, true);
    else removeLocal(CONFIRMING_KEY);
  }

  /** Locks the local profile; study data stays on the device for the next sign-in with the same email. */
  async signOut(): Promise<void> {
    // Reminders belong to the account that turned them on; the next one on this phone chooses again.
    if (reminders.choice !== 'off') await reminders.turnOff();
    // What waits for the server goes now if it can, while the session still lets it; else at the next sign-in
    if (settings.prefs.autoSync && navigator.onLine) await Promise.race([syncNow(), pause(SIGN_OUT_SAVE_MS)]);
    stopSync();
    await api('/api/v1/auth/logout', { method: 'POST' }).catch(() => undefined);
    if (this.account) await writeLocalAccount({ ...this.account, locked: true });
    endListen();
    await usage.stop();
    this.pendingEmail = this.account?.email ?? '';
    forgetLibrary();
    forgetDraft();
    forgetReportDraft();
    study.dispose();
    settings.reset();
    this.db?.close();
    this.db = null;
    this.account = null;
    this.personal = [];
    this.boot = 'signed-out';
    router.go('/sign-in', { replace: true, direction: 'back' });
  }

  // Personal expressions --------------------------------------------------------------------

  private async loadPersonal(): Promise<void> {
    if (!this.db) return;
    this.personal = (await this.db.all<PersonalExpression>('personal')).sort((a, b) => b.createdAt - a.createdAt);
    registerPersonal(this.personal.map(toCard));
  }

  async addPersonal(input: {
    term: string;
    meaning: string;
    note: string;
    private: boolean;
  }): Promise<PersonalExpression> {
    if (!this.db) throw new Error('not ready');
    const now = Date.now();
    const record: PersonalExpression = {
      id: `u-${crypto.randomUUID()}`,
      term: input.term.trim(),
      meaning: input.meaning.trim(),
      note: input.note.trim(),
      private: input.private,
      status: input.private ? 'private' : 'queued',
      createdAt: now,
      updatedAt: now
    };
    // Only the term, its meaning and the meaning's language go to the editor, never the private note (0117)
    const outbox: OutboxRecord | undefined = record.private
      ? undefined
      : {
          id: record.id,
          kind: 'submission',
          payload: {
            clientId: record.id,
            term: record.term,
            meaning: record.meaning,
            explanationLanguage: settings.prefs.explanations
          },
          attempts: 0,
          nextAttemptAt: now
        };
    const saved = await savePersonal(this.db, record, outbox);
    queued();
    this.personal = [saved, ...this.personal];
    registerPersonal([toCard(record)]);
    usage.count('expression.added');
    if (!record.private) usage.count('expression.shared');
    if (record.meaning) await study.replan();
    void this.flushOutbox();
    return record;
  }

  /**
   * A personal expression's words changed by the learner (decision 0189): saved and queued like any change, so the
   * most recent one wins across phones (0115). One still waiting to go to the editor goes with the new words; one
   * already sent stays with the editor as it was sent.
   */
  async editPersonal(id: string, input: { term: string; meaning: string; note: string }): Promise<void> {
    const rec = this.personal.find((m) => m.id === id);
    if (!rec || !this.db) throw new Error('not found');
    const next: PersonalExpression = {
      ...$state.snapshot(rec),
      term: input.term.trim(),
      meaning: input.meaning.trim(),
      note: input.note.trim(),
      updatedAt: Date.now()
    };
    const waiting = rec.status === 'queued' ? await this.db.get<OutboxRecord>('outbox', id) : undefined;
    const outbox = waiting && { ...waiting, payload: { ...waiting.payload, term: next.term, meaning: next.meaning } };
    const saved = await savePersonal(this.db, next, outbox);
    queued();
    // The card first: the screens read it again when the list changes
    registerPersonal([toCard(saved)]);
    this.personal = this.personal.map((m) => (m.id === id ? saved : m));
    usage.count('expression.edited');
    if (rec.meaning !== saved.meaning) await study.replan();
    if (outbox) void this.flushOutbox();
  }

  async deletePersonal(id: string): Promise<void> {
    if (!this.db) return;
    // Nothing on screen changes until the deletion is on disk; an aborted transaction rejects.
    await removePersonal(this.db, id, Date.now());
    queued();
    const rec = this.personal.find((m) => m.id === id);
    this.personal = this.personal.filter((m) => m.id !== id);
    unregisterPersonal(id);
    study.states.delete(id);
    if (rec && rec.status === 'with_editor')
      void api(`/api/v1/submissions/${id}/withdraw`, { method: 'POST' }).catch(() => undefined);
    await study.replan();
  }

  async flushOutbox(): Promise<void> {
    if (!this.db || !navigator.onLine) return;
    const items = await this.db.all<OutboxRecord>('outbox');
    for (const item of items) {
      if (item.nextAttemptAt > Date.now()) continue;
      try {
        await api('/api/v1/submissions', { body: item.payload });
        await this.db.delete('outbox', item.id);
        await this.setPersonalStatus(item.id, 'with_editor');
      } catch (err) {
        const attempts = item.attempts + 1;
        await this.db.put('outbox', {
          ...item,
          attempts,
          nextAttemptAt: Date.now() + Math.min(HOUR_MS, 2 ** attempts * 30_000)
        });
        if ((err as { status?: number }).status === 401) return;
      }
    }
  }

  private async refreshSubmissions(): Promise<void> {
    if (!this.db || !navigator.onLine || !this.personal.some((m) => m.status === 'with_editor')) return;
    try {
      const res = await api<{ submissions: { clientId: string; status: PersonalExpression['status'] }[] }>(
        '/api/v1/submissions/mine'
      );
      for (const s of res.submissions) {
        const m = this.personal.find((x) => x.id === s.clientId);
        if (m && m.status !== s.status) await this.setPersonalStatus(m.id, s.status);
      }
    } catch {
      /* status refresh is opportunistic */
    }
  }

  private async setPersonalStatus(id: string, status: PersonalExpression['status']): Promise<void> {
    const rec = this.personal.find((m) => m.id === id);
    if (!rec || !this.db) return;
    const next = await savePersonal(this.db, { ...$state.snapshot(rec), status, updatedAt: Date.now() });
    queued();
    this.personal = this.personal.map((m) => (m.id === id ? next : m));
  }

  /**
   * Personal expressions another phone saved or deleted, once the merge saved them here (decision 0115). Their cards
   * are read again: ratings and hides can come before the expression itself.
   */
  private adoptPersonal(db: UserDb, saved: PersonalExpression[], deleted: string[]): void {
    if (this.db !== db) return;
    const gone = new Set(deleted);
    const fresh = new Map(saved.map((m) => [m.id, m]));
    const kept = this.personal.filter((m) => !gone.has(m.id) && !fresh.has(m.id));
    this.personal = [...saved, ...kept].sort((a, b) => b.createdAt - a.createdAt);
    for (const id of deleted) unregisterPersonal(id);
    registerPersonal(saved.map(toCard));
    void study.adopt(db, [...deleted, ...fresh.keys()]);
  }

  /** Keep current and next clips first, then the rest of the batch (0148). */
  prefetch(): void {
    const ids = study.lookahead();
    // Installed workers read at most 12 clips per message. Keep the first two priorities separate.
    for (let i = 0; i < ids.length;) {
      const priority = i === 0 ? 0 : i === 1 ? 1 : 2;
      const count = priority === 2 ? 4 : 1;
      const items = ids.slice(i, i + count).flatMap((id) =>
        (['term', 'meaning', 'example'] as const)
          .map((slot) => clip(id, slot))
          .filter((c): c is NonNullable<typeof c> => !!c)
          .map(([url, sha256, bytes]) => ({ url, sha256, bytes }))
      );
      sw.want(items, priority);
      i += count;
    }
  }
}

function toCard(m: PersonalExpression): Card {
  return {
    i: m.id,
    t: typeset(m.term),
    m: typeset(m.meaning),
    x: '',
    c: -1,
    p: 0,
    r: 1,
    n: m.note ? typeset(m.note) : undefined,
    personal: true
  };
}

export const app = new AppState();
