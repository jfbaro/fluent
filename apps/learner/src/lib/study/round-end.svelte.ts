/**
 * What the end of a round adds under its summary: two notes, and at most one offer in a visit. First Sign in again, when
 * the Worker said this phone's session has ended, so new releases and recordings come again (decision 0106, R108); in a
 * browser tab, adding Fluent to the Home Screen, which never sits under the card (decision 0075, R73); then, after two
 * weeks of study without one, a backup (decision 0089); otherwise, once per phone and right after a strong day, an
 * invitation to share Fluent (decision 0044). Reminders are never offered: they are on only when the learner turns them
 * on in Settings (decision 0112).
 */
import { app } from '../app.svelte.ts';
import { t } from '../i18n/i18n.svelte.ts';
import { sameLocalDay } from '../local-day.ts';
import { homeScreen } from '../platform/home-screen.svelte.ts';
import { backupOfferDue, markBackupOffered } from '../progress/backup-offer.ts';
import { saveBackup } from '../progress/backup.ts';
import { router } from '../router.svelte.ts';
import { assistanceHintDue } from '../settings.svelte.ts';
import { declineInvitation, invitationDue, markInvited } from '../share-invitation.ts';
import { shareFluent } from '../share.ts';
import { readPrompts, writePrompts } from '../storage/device-prompts.ts';
import { usage } from '../usage/usage.ts';
import { study } from './study.svelte.ts';

export interface RoundOffer {
  icon: 'person' | 'phone' | 'download' | 'share';
  title: string;
  body: string;
  /** Label of the offer's button */
  action: string;
  /** The button's work is running */
  busy?: boolean;
  onaction: () => unknown;
  onnotnow: () => unknown;
}

/** Made by the study screen as it opens, not by the summary: an offer is one per visit, not one per round */
export class RoundEnd {
  readonly #say: (text: string) => void;

  /** Someone this learner invited joined today: said once */
  earned = $state(false);
  /**
   * The first round's end also says, once per phone, where an English interface finds Translation assistance: help is a
   * choice there (decision 0118), and nothing else would tell a learner who reads Portuguese or Spanish (decision 0538).
   * It waits for a summary with no offer on it, and stays while the learner is on that summary.
   */
  assistance = $state(false);

  #due = $state<'sign-in' | 'install' | 'backup' | 'share' | null>(null);
  #answered = $state(false);
  #saving = $state(false);
  /** A card was on screen during this visit, so the summary means the learner has just finished */
  #finishedHere = false;
  /** The backup and the invitation were considered for this summary; again only after another card */
  #laterChecked = false;

  readonly #inviting = $derived(app.invitationInfo?.mode === 'invitations');
  readonly #canShare = $derived(
    this.#inviting ? !!app.invitationInfo?.available : app.invitationInfo?.mode !== 'paused'
  );

  /** The offer on screen, until it is answered */
  readonly offer = $derived.by((): RoundOffer | null => {
    if (this.#answered) return null;
    const answered = () => (this.#answered = true);
    switch (this.#due) {
      case 'sign-in':
        return {
          icon: 'person',
          title: t('signInAgainTitle'),
          body: t('signInAgainBody'),
          action: t('signIn'),
          onaction: () => app.signInAgain(),
          onnotnow: answered
        };
      case 'install':
        return {
          icon: 'phone',
          title: t('installTitle'),
          body: t('welcomeInstallNote'),
          action: t(homeScreen.way === 'prompt' ? 'install' : 'showMe'),
          // One tap: the browser's own prompt on Android, the steps on iPhone, which stay open over the summary
          onaction: () => {
            if (homeScreen.way === 'prompt') answered();
            void homeScreen.add();
          },
          onnotnow: () => {
            homeScreen.notNow();
            answered();
          }
        };
      case 'backup':
        return {
          icon: 'download',
          title: t('backupOfferTitle'),
          body: t('backupOfferBody'),
          action: t('saveBackup'),
          busy: this.#saving,
          onaction: () => this.#saveBackup(),
          onnotnow: () => {
            usage.count('backup.notNow');
            answered();
          }
        };
      case 'share':
        if (!this.#canShare) return null;
        return {
          icon: 'share',
          title: t('shareOfferTitle'),
          body: t(this.#inviting ? 'inviteTerms' : 'shareOfferBody'),
          action: t(this.#inviting ? 'invite' : 'shareFluent'),
          onaction: () => {
            answered();
            if (this.#inviting) router.go('/settings/invitations');
            else void shareFluent('invitation', this.#say);
          },
          onnotnow: () => {
            declineInvitation();
            answered();
          }
        };
      default:
        return null;
    }
  });

  constructor(say: (text: string) => void) {
    this.#say = say;
    $effect(() => this.#noteEarned());
    $effect(() => this.#noteAssistance());
    $effect(() => {
      if (study.status !== 'card') return;
      this.#finishedHere = true;
      this.#laterChecked = false;
    });
    $effect(() => this.#choose());
  }

  #noteEarned(): (() => void) | undefined {
    const earned = app.invitationInfo?.earned;
    const db = app.db;
    if (!db || !this.#inviting || !earned || study.status !== 'done' || !sameLocalDay(earned, Date.now())) {
      this.earned = false;
      return;
    }
    let live = true;
    void db
      .meta<number>('invitationShown')
      .then((shown) => {
        if (!live || shown === earned) return;
        this.earned = true;
        return db.setMeta('invitationShown', earned);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }

  #noteAssistance(): void {
    if (study.status === 'card') this.assistance = false;
    if (study.status !== 'done' || study.progress.total === 0 || this.assistance) return;
    if (app.sessionEnded || homeScreen.offerDue || readPrompts().assistanceNoted || !assistanceHintDue()) return;
    this.assistance = true;
    writePrompts({ assistanceNoted: true });
  }

  #choose(): void {
    if (study.status !== 'done' || study.progress.total === 0 || this.#due) return;
    if (app.sessionEnded) {
      this.#due = 'sign-in';
      return;
    }
    if (homeScreen.offerDue) {
      this.#due = 'install';
      usage.count('install.shown');
      return;
    }
    if (!app.db || this.#laterChecked) return;
    this.#laterChecked = true;
    void this.#chooseLater(app.db);
  }

  async #chooseLater(db: NonNullable<typeof app.db>): Promise<void> {
    const finishedHere = this.#finishedHere;
    const still = () => study.status === 'done' && !this.#due;
    if (finishedHere && (await backupOfferDue(db))) {
      if (!still()) return;
      this.#due = 'backup';
      return markBackupOffered(db);
    }
    if (!this.#canShare) return;
    if (!(await invitationDue(db, { finishedHere, otherOffer: homeScreen.offerDue })) || !still()) return;
    this.#due = 'share';
    markInvited();
  }

  async #saveBackup(): Promise<void> {
    const { db, account } = app;
    if (!db || !account || this.#saving) return;
    this.#saving = true;
    const result = await saveBackup(db, account.id);
    this.#saving = false;
    if (result === 'failed') return this.#say(t('backupFailed'));
    if (result === 'cancelled') return;
    this.#answered = true;
    this.#say(t('backupSaved'));
  }
}
