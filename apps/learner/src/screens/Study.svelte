<script lang="ts" module>
  /**
   * What Play automatically has played for the card on screen. It outlives the screen, so a visit to Library or
   * Settings never plays the same card again.
   */
  const autoPlayed = { id: '', term: false, meaning: false };
</script>

<script lang="ts">
  import { untrack } from 'svelte';
  import Offer from '../components/Offer.svelte';
  import CoachTip from '../components/CoachTip.svelte';
  import Icon from '../components/Icon.svelte';
  import TopBar from '../components/TopBar.svelte';
  import ProgressRing from '../components/ProgressRing.svelte';
  import AudioRow from '../components/AudioRow.svelte';
  import ExpressionTitle from '../components/ExpressionTitle.svelte';
  import MiniPlay from '../components/MiniPlay.svelte';
  import Sheet, { SHEET_CLOSE_MS } from '../components/Sheet.svelte';
  import SwipeResult from '../components/SwipeResult.svelte';
  import { dismissToast, toast } from '../components/Toast.svelte';
  import { SCHEDULER_DEFAULTS, type Outcome } from '@fluent/shared/fsrs-settings';
  import { app } from '../lib/app.svelte.ts';
  import { player } from '../lib/audio.svelte.ts';
  import { card as cardById } from '../lib/content.ts';
  import { LANGUAGE_NAMES, t, when } from '../lib/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings, TIPS_SHOWN, type TwoRatingsNote } from '../lib/settings.svelte.ts';
  import { study, type Face } from '../lib/study.svelte.ts';
  import { swipe, type MotionResult, type SwipeNode } from '../lib/swipe.ts';
  import { highlight, meaningOf, translations } from '../lib/translations.svelte.ts';
  import { frameProbe } from '../lib/frames.ts';
  import { whenIdle } from '../lib/idle.ts';
  import { CardTurn, reachOf, type Flight, type TurnStart } from '../lib/card-turn.ts';
  import {
    EXITS,
    HIDE_KEY,
    HIDE_WAY,
    RATING_KEYS,
    RATING_LABELS,
    SIDES,
    SWIPE_ICONS,
    UP_RATING,
    exitLabel,
    ratingOf,
    sideOf,
    swipeOf,
    turnsFirst,
    type Exit
  } from '../lib/gestures.ts';
  import { usage } from '../lib/usage.ts';
  import { homeScreen } from '../lib/home-screen.svelte.ts';
  import { prefersReducedMotion, readPrompts } from '../lib/platform.ts';
  import { reminders } from '../lib/reminders.svelte.ts';
  import { shareFluent } from '../lib/share.ts';
  import { declineInvitation, invitationDue, markInvited } from '../lib/share-invitation.ts';
  import { backupOfferDue, markBackupOffered } from '../lib/backup-offer.ts';
  import { saveBackup } from '../lib/backup.ts';
  import { DUR_TURN_MS } from '../lib/motion.ts';
  import { fitText } from '@fluent/shared/fit-text';

  /** The rating each side carries (Settings › Swipe guide) */
  const layout = $derived(settings.prefs.gestures);

  let cardEl: SwipeNode | undefined = $state();
  let resultLayer: SwipeResult | undefined = $state();
  let shownId = $state<string | null>(study.currentId);
  let shownFace = $state<Face>(study.face);
  /**
   * The guided first card (decisions 0030, 0079), and again after Show tips: try to remember, then tap (on the front);
   * which button or swipe says how it went (on the back); on the next card, Know it by heart, once.
   */
  const tipStep = $derived(
    study.status !== 'card' || settings.prefs.tipsLeft <= 0
      ? 0
      : settings.prefs.tipsLeft >= TIPS_SHOWN
        ? shownFace === 'question'
          ? 1
          : 2
        : 3
  );
  const sideName = (side: 'left' | 'right') => t(side === 'left' ? 'sideLeft' : 'sideRight');
  let translationOpen = $state(false);
  /** Counts each card that arrives, the same card coming back included, so Play automatically plays it again */
  let arrivals = $state(0);
  let animating = false;
  /** Undo is bringing a card back: the session may show it before undo() goes on */
  let undoing = false;
  /** An Undo that came while a card was leaving: it takes that card back once it has gone (R89) */
  let undoOnLanding = false;
  /**
   * Taps and releases right after the card turns, or comes back with Undo, are ignored: a double tap never turns the
   * card over and straight back or becomes a rating, and the second tap of a double tap on Undo never turns over the
   * card it brought back.
   */
  let lockedUntil = 0;
  /** How the next exit was asked for, for usage statistics */
  let via: 'swipe' | 'button' | 'key' = 'swipe';
  let stopProbe: (() => void) | null = null;

  let menuOpen = $state(false);
  let hideOpen = $state(false);
  let dontAsk = $state(false);
  let hideResolve: ((ok: boolean) => void) | null = null;
  /** The one-time note about two ratings, and which version of it is open */
  let noteOpen = $state(false);
  let noteKind = $state<TwoRatingsNote>('none');

  const current = $derived(shownId ? cardById(shownId) : undefined);
  const meaning = $derived(current ? meaningOf(current, settings.prefs.explanations) : null);
  const parts = $derived(current ? highlight(current.x, current.t) : null);
  const translation = $derived(
    translationOpen && current && !current.personal ? translations.get(settings.prefs.translateTo, current.i) : null
  );
  const ratio = $derived(study.progress.total ? study.progress.done / study.progress.total : 0);
  /** Whether a swipe or a press of Missed it now turns the card to its meaning instead of rating it (decision 0070) */
  const missedTurns = $derived(turnsFirst('missed', shownFace, study.checked));

  /** What letting go does once a drag has gone far enough, under the drag's label */
  function releaseText(way: Exit): string {
    if (way === HIDE_WAY) return t('releaseToHide');
    return missedTurns && ratingOf(layout, way) === 'missed' ? t('releaseToSeeMeaning') : t('releaseToRate');
  }

  // Follow the session whenever no swipe animation owns the card.
  $effect(() => {
    const id = study.currentId;
    const face = study.face;
    void study.revision;
    if (animating) return;
    if (id !== shownId) translationOpen = false;
    shownId = id;
    shownFace = face;
  });

  let readingEl: HTMLDivElement | undefined = $state();
  /** The heading and answer need more room than the card has, so they scroll under a fade */
  let readingScrolls = $state(false);

  $effect(() => {
    const el = readingEl;
    if (!el) return;
    const measure = () => {
      readingScrolls = el.scrollHeight > el.clientHeight + 1;
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    measure();
    return () => observer.disconnect();
  });

  let translationEl: HTMLDivElement | undefined = $state();

  // Translate brings its answer into view inside the card, so the button never seems to do nothing.
  $effect(() => {
    const el = translationEl;
    const area = readingEl;
    if (!el || !area || !translation) return;
    requestAnimationFrame(() => {
      const top = el.getBoundingClientRect().top - area.getBoundingClientRect().top;
      const bottom = top + el.offsetHeight;
      if (top >= 0 && bottom <= area.clientHeight) return;
      const still = prefersReducedMotion();
      area.scrollTo({ top: area.scrollTop + top - 12, behavior: still ? 'auto' : 'smooth' });
    });
  });

  // A new card or face starts at the top of its reading area.
  $effect(() => {
    void shownId;
    void shownFace;
    readingEl?.scrollTo({ top: 0 });
  });

  // Settings › Pronunciation › Play automatically (decision 0059): the expression once when a card arrives, the
  // meaning once when its back first shows. Turning the card back and forth, or Undo, never plays them again.
  $effect(() => {
    const id = shownId;
    const face = shownFace;
    void arrivals;
    if (!id || study.status !== 'card') return;
    untrack(() => {
      // A card that Undo brings back has been heard already
      if (autoPlayed.id !== id) Object.assign(autoPlayed, { id, term: undoing, meaning: undoing });
      const slot = face === 'question' ? 'term' : 'meaning';
      if (autoPlayed[slot]) return;
      autoPlayed[slot] = true;
      const { autoPlayExpression, autoPlayMeaning } = settings.prefs;
      if (slot === 'term' ? autoPlayExpression : autoPlayMeaning) player.autoPlay(id, slot);
    });
  });

  /** A phone plays sound on its own only after a tap has played some: the learner's first tap lets it (iOS Safari) */
  function allowSound(): void {
    if (settings.prefs.autoPlayExpression || settings.prefs.autoPlayMeaning) player.unlock();
  }

  // Keep the next two cards' audio ready (spec 9.3), off the critical path.
  $effect(() => {
    void shownId;
    whenIdle(() => app.prefetch());
  });

  // A learner who studied with the four swipes hears once, over the first card, what changed (decision 0030).
  $effect(() => {
    const pending = settings.prefs.twoRatingsNote;
    if (study.status !== 'card' || pending === 'none' || noteOpen) return;
    dismissToast();
    noteKind = pending;
    noteOpen = true;
    usage.count('note.twoRatings');
  });

  function closeNote(): void {
    noteOpen = false;
    if (settings.prefs.twoRatingsNote !== 'none') void settings.set('twoRatingsNote', 'none');
  }

  const active = () => study.status === 'card' && !!shownId && !hideOpen && !menuOpen && !noteOpen;

  /** How the card moves: it turns like a coin between its faces and slides away when rated (decision 0072) */
  const turn = new CardTurn(() => settings.prefs.coinAnimations);

  /**
   * Turns the card to its other face (decisions 0021 and 0059): to the back toward the right, back to the front
   * toward the left. An action that arrives mid-turn lands it. A swipe of Missed it on a front not turned yet turns it
   * from where the finger left it (`from`, decision 0070), back to the middle as it turns.
   */
  function turnOver(how: 'tap' | 'button' | 'key' | 'swipe', from?: TurnStart): boolean {
    // Not while a rating or a hide is taking the card away, or a sheet is open
    if (animating || !active() || !cardEl) return false;
    const toBack = shownFace === 'question';
    const copy = turn.cover(cardEl);
    if (toBack) {
      study.reveal();
      usage.count(`reveal.${how}`);
    } else {
      study.showQuestion();
      usage.count('turn.front');
    }
    shownFace = toBack ? 'answer' : 'question';
    lockedUntil = performance.now() + DUR_TURN_MS;
    const way = toBack ? 'right' : 'left';
    void turn.play(cardEl, copy, from ?? { way, mode: turn.mode(), reach: reachOf(cardEl, way) });
    return true;
  }

  /** A click from a finger or a mouse right after the card turned, rather than from the keyboard */
  const tooSoon = (e: MouseEvent) => e.detail > 0 && performance.now() < lockedUntil;

  async function commit(exit: Exit): Promise<boolean> {
    animating = true;
    player.stop();
    // A swipe down asks first, as Hide card does, while the card waits where it went
    if (exit === HIDE_WAY && via === 'swipe' && !(await confirmHide())) {
      animating = false;
      undoOnLanding = false;
      return false;
    }
    const ok = exit === HIDE_WAY ? await study.hide() : await study.rate(ratingOf(layout, exit));
    if (!ok) {
      animating = false;
      undoOnLanding = false;
      toast(t('saveFailed'));
      return false;
    }
    if (exit === HIDE_WAY && dontAsk) void settings.set('confirmHide', false);
    // The first answer moves the tips on to Know it by heart; the answer after that tip ends them
    if (exit !== HIDE_WAY && settings.prefs.tipsLeft > 0)
      void settings.set('tipsLeft', tipStep === 3 ? 0 : settings.prefs.tipsLeft - 1);
    usage.count(`via.${via}`);
    if (via === 'swipe') usage.count(`swipe.${exit}`);
    return true;
  }

  function motionStart(): void {
    turn.land();
    stopProbe = frameProbe('swipe');
  }

  function motionEnd(result: MotionResult): void {
    stopProbe?.();
    stopProbe = null;
    if (result === 'returned') usage.count('swipe.cancelled');
    via = 'swipe';
  }

  function flown(exit: Exit): void {
    autoPlayed.id = '';
    arrivals++;
    shownId = study.currentId;
    shownFace = study.face;
    translationOpen = false;
    animating = false;
    const result = exit === HIDE_WAY ? 'hide' : ratingOf(layout, exit);
    if (settings.prefs.swipeFeedback) resultLayer?.show(exit, result);
    toast(result === 'hide' ? t('cardHidden') : t(RATING_LABELS[result]), { label: t('undo'), run: undo });
    if (undoOnLanding) {
      undoOnLanding = false;
      void undo();
    }
  }

  /**
   * Rates the card with a button or a key, on either face: the card leaves the way that rating's swipe goes. Missed it
   * on a front not turned yet shows the meaning first (decision 0070).
   */
  function rate(source: 'button' | 'key', outcome: Outcome): void {
    if (!cardEl?.swipeRun || !active()) return;
    turn.land();
    if (turnsFirst(outcome, shownFace, study.checked)) {
      turnOver(source);
      return;
    }
    via = source;
    void cardEl.swipeRun(swipeOf(layout, outcome));
  }

  /** A swipe of Missed it on a front not turned yet turns the card on to its meaning instead of rating it */
  function turnInstead(exit: Exit, held: Flight): boolean {
    if (exit === HIDE_WAY || !turnsFirst(ratingOf(layout, exit), shownFace, study.checked)) return false;
    return turnOver('swipe', { way: exit, mode: turn.mode(), reach: held.reach, held: held.offset });
  }

  /** Asks before a hide unless the learner chose "Don't ask me again"; resolves whether to hide */
  async function confirmHide(): Promise<boolean> {
    if (!settings.prefs.confirmHide) return true;
    dismissToast();
    dontAsk = false;
    hideOpen = true;
    return new Promise<boolean>((resolve) => (hideResolve = resolve));
  }

  /** Hide card, on either face, with its button or its key */
  async function hide(source: 'button' | 'key'): Promise<void> {
    if (!cardEl?.swipeRun || !active()) return;
    turn.land();
    const asks = settings.prefs.confirmHide;
    if (!(await confirmHide())) return;
    // The card leaves once the sheet has gone, so it never departs under a half-closed sheet
    if (asks) await new Promise((r) => setTimeout(r, prefersReducedMotion() ? 0 : SHEET_CLOSE_MS));
    via = source;
    await cardEl.swipeRun(HIDE_WAY);
  }

  function answerHide(ok: boolean): void {
    hideOpen = false;
    hideResolve?.(ok);
    hideResolve = null;
  }

  /** Takes back the latest rating or hide: the card slides back in from where it left, over the card it replaces */
  async function undo(): Promise<void> {
    // Undo on the toast before, or Z, while the next card is still leaving: that card comes back once it has gone, so
    // the tap is never lost (R89)
    if (animating) {
      undoOnLanding = true;
      return;
    }
    if (!study.canUndo || !cardEl) return;
    const card = cardEl;
    const leaving = turn.cover(card, true);
    let restored: Awaited<ReturnType<typeof study.undo>> = null;
    undoing = true;
    try {
      restored = await study.undo();
    } catch {
      // Still in the Undo history: offer it again.
      toast(t('undoFailed'), { label: t('undo'), run: () => void undo() });
    } finally {
      undoing = false;
    }
    if (!restored) {
      leaving.remove();
      return;
    }
    // Whichever way Undo came (toast, Z, More actions), the toast for the action it took back goes with it.
    dismissToast();
    // The learner has already heard this card
    Object.assign(autoPlayed, { id: study.currentId ?? '', term: true, meaning: true });
    shownId = study.currentId;
    shownFace = study.face;
    translationOpen = false;
    lockedUntil = performance.now() + DUR_TURN_MS;
    const way = restored === 'hide' ? HIDE_WAY : swipeOf(layout, restored);
    const flight: Flight = { way, mode: turn.slideMode(), offset: 0, speed: 0, reach: reachOf(card, way) };
    void turn.comeBack(card, leaving, flight);
  }

  /** Skip tips puts the guided first card away; Show tips in the menu brings it back */
  function skipTips(): void {
    usage.count('tips.skipped');
    void settings.set('tipsLeft', 0);
  }

  function endTips(): void {
    void settings.set('tipsLeft', 0);
  }

  function showTips(): void {
    menuOpen = false;
    usage.count('tips.replayed');
    void settings.set('tipsLeft', TIPS_SHOWN);
  }

  /** Study shortcuts belong to the Study screen only, and never take a key from a focused control. */
  function onKey(e: KeyboardEvent): void {
    if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (router.route.name !== 'study') return;
    const target = e.target as HTMLElement;
    // A sheet that is sliding away no longer owns the keyboard
    if (
      target.closest(
        'input, textarea, select, dialog:not([data-closing]), [contenteditable]:not([contenteditable="false"])'
      )
    )
      return;
    // Enter and Space activate whatever has focus (Library, More actions, Translate…); only the page itself reveals.
    const activation = e.key === ' ' || e.key === 'Enter';
    if (activation && target.closest('button, a, [role="button"], [role="link"], [role="radio"], [role="switch"]'))
      return;
    if ((e.key === 'z' || e.key === 'Z') && !e.repeat) {
      e.preventDefault();
      void undo();
      return;
    }
    if (e.repeat || study.status !== 'card') return;
    if (activation) {
      e.preventDefault();
      turnOver('key');
      return;
    }
    const key = e.key.toUpperCase();
    if (key === HIDE_KEY) return void hide('key');
    const outcome = (Object.keys(RATING_KEYS) as Outcome[]).find((r) => RATING_KEYS[r] === key);
    if (outcome) rate('key', outcome);
  }

  // After a finished session, the All done card makes at most one offer in a visit: in a browser tab, adding Fluent to
  // the Home Screen, which never sits under the card (decision 0075, R73); then a weekly reminder, once per phone
  // (decision 0024); then, after two weeks of study without one, a backup (decision 0089); otherwise, once per phone
  // and right after a strong day, an invitation to share Fluent (decision 0044).
  let offer = $state<'install' | 'reminders' | 'backup' | 'share' | null>(null);
  let offerAnswered = $state(false);
  let turningOn = $state(false);
  let savingBackup = $state(false);
  /** A card was on screen during this visit, so All done means the learner has just finished */
  let finishedHere = false;
  /** The backup and the invitation were considered for this All done; again only after another card */
  let laterOffersChecked = false;
  $effect(() => {
    if (study.status !== 'card') return;
    finishedHere = true;
    laterOffersChecked = false;
  });
  $effect(() => {
    if (study.status !== 'done' || study.progress.total === 0 || offer) return;
    if (homeScreen.offerDue) {
      offer = 'install';
      usage.count('install.shown');
      return;
    }
    if (reminders.choice === 'off' && !readPrompts().remindersAsked && reminders.askable) {
      void reminders.prepare().then((ready) => {
        if (!ready || study.status !== 'done' || offer) return;
        offer = 'reminders';
        usage.count('reminders.asked');
      });
      return;
    }
    const db = app.db;
    if (!db || laterOffersChecked) return;
    laterOffersChecked = true;
    void (async () => {
      if (finishedHere && (await backupOfferDue(db))) {
        if (study.status !== 'done' || offer) return;
        offer = 'backup';
        return void markBackupOffered(db);
      }
      if (!(await invitationDue(db, { finishedHere, otherOffer: homeScreen.offerDue }))) return;
      if (study.status !== 'done' || offer) return;
      offer = 'share';
      markInvited();
    })();
  });

  async function remindWeekly(): Promise<void> {
    turningOn = true;
    const result = await reminders.turnOn('weekly');
    turningOn = false;
    if (result === 'failed') return toast(t('remindersFailed'));
    offerAnswered = true;
    toast(result === 'on' ? t('remindersOnToast') : t('remindersDenied'));
  }

  /** One tap: the browser's own prompt on Android, the steps on iPhone. The steps stay open over All done. */
  function addToHomeScreen(): void {
    if (homeScreen.way === 'prompt') offerAnswered = true;
    void homeScreen.add();
  }

  function notInstallingNow(): void {
    homeScreen.notNow();
    offerAnswered = true;
  }

  function noReminder(): void {
    reminders.notNow();
    offerAnswered = true;
  }

  async function saveBackupNow(): Promise<void> {
    const db = app.db;
    const account = app.account;
    if (!db || !account || savingBackup) return;
    savingBackup = true;
    const result = await saveBackup(db, account.id);
    savingBackup = false;
    if (result === 'failed') return toast(t('backupFailed'));
    if (result === 'cancelled') return;
    offerAnswered = true;
    toast(t('backupSaved'));
  }

  function noBackup(): void {
    usage.count('backup.notNow');
    offerAnswered = true;
  }

  function shareFromInvitation(): void {
    offerAnswered = true;
    void shareFluent('invitation', toast);
  }

  function noShare(): void {
    declineInvitation();
    offerAnswered = true;
  }

  const swipeOptions = {
    active,
    verticalAllowed: () => !readingScrolls,
    tap: () => void turnOver('tap'),
    turn,
    turnInstead,
    commit,
    flown,
    lockedUntil: () => lockedUntil,
    motionStart,
    motionEnd
  };
</script>

<svelte:window onkeydown={onKey} onpointerup={allowSound} ontouchend={allowSound} onclick={allowSound} />

<!--
  What a swipe does, with the arrow of its swipe on the outer side (before it for up and down), on its button and its
  label: every gesture, Hide card too, is named the same way (R99)
-->
{#snippet swipeName(way: Exit, stroke: number)}
  {#if way !== 'right'}<Icon name={SWIPE_ICONS[way]} size={22} {stroke} />{/if}
  <span class="swipe-name">{t(exitLabel(layout, way))}</span>
  {#if way === 'right'}<Icon name={SWIPE_ICONS[way]} size={22} {stroke} />{/if}
{/snippet}

<div class="screen study">
  <TopBar>
    {#snippet center()}
      <!-- Every card answered today counts; the small number is how many missed ones come back (decision 0070) -->
      <div
        class="count"
        role="img"
        aria-label={study.progress.again
          ? `${t('progressCount', { done: study.progress.done, total: study.progress.total })}. ${t('comingBack', { n: study.progress.again })}`
          : t('progressCount', { done: study.progress.done, total: study.progress.total })}
      >
        <ProgressRing value={ratio} size={26} />
        <span>{study.progress.done} / {study.progress.total}</span>
        {#if study.progress.again}<span class="again">
            <Icon name="repeat" size={16} stroke={2.2} />{study.progress.again}
          </span>{/if}
      </div>
    {/snippet}
    {#snippet right()}
      <button class="icon-btn" aria-label={t('moreActions')} onclick={() => (menuOpen = true)}>
        <Icon name="more" size={26} />
      </button>
    {/snippet}
  </TopBar>

  <div class="stage">
    <article
      class="card"
      class:text-scrolls={readingScrolls}
      bind:this={cardEl}
      use:swipe={swipeOptions}
      data-face={shownFace}
      aria-live="polite"
    >
      {#each EXITS as way (way)}
        <span class="label label-{way}" aria-hidden="true">
          <span class="label-name">{@render swipeName(way, 2.4)}</span>
          <span class="label-armed">{releaseText(way)}</span>
        </span>
      {/each}

      {#if study.status === 'card' && current}
        <!-- A tap on the card turns it over; this button does the same for the keyboard and screen readers. -->
        <button class="turn" onclick={() => turnOver('button')}>
          {shownFace === 'question' ? t('showMeaning') : t('showExpression')}
        </button>
        <!-- A face scrolls when it needs more room than the card has; the buttons stay pinned. -->
        <div class="reading" class:scrolls={readingScrolls} class:before-tip={tipStep === 1} bind:this={readingEl}>
          <div class="reading-inner">
            {#if shownFace === 'question'}
              <div class="head">
                <ExpressionTitle text={current.t} />
                <div class="player"><AudioRow cardId={current.i} /></div>
              </div>
            {:else}
              <!-- The back leaves the expression to the front (decision 0059); a screen reader still hears it first. -->
              <div class="body">
                <h2 class="hero visually-hidden" lang="en">{current.t}</h2>
                {#if meaning?.text}
                  <div class="line">
                    <p class="meaning" lang={meaning.lang}>
                      {meaning.text}
                    </p>
                    <MiniPlay cardId={current.i} slot="meaning" label={t('playMeaning')} />
                  </div>
                {/if}
                {#if current.x}
                  <div class="line">
                    <p class="example" lang="en">
                      {#if parts}{parts.before}<strong>{parts.match}</strong>{parts.after}{:else}{current.x}{/if}
                    </p>
                    <MiniPlay cardId={current.i} slot="example" label={t('playExample')} />
                  </div>
                {/if}
                {#if !current.personal}
                  <button
                    class="translate"
                    onclick={() => {
                      translationOpen = !translationOpen;
                      if (translationOpen) usage.count('study.translate');
                    }}
                    aria-expanded={translationOpen}
                  >
                    <Icon name="translate" size={22} />{translationOpen ? t('hideTranslation') : t('translate')}
                  </button>
                {/if}
                {#if translationOpen}
                  <div class="translation" lang={settings.prefs.translateTo} bind:this={translationEl}>
                    <p class="lang">{LANGUAGE_NAMES[settings.prefs.translateTo]}</p>
                    {#if translation}
                      {#if settings.prefs.explanations !== settings.prefs.translateTo}<p class="tr">
                          {translation[0]}
                        </p>{/if}
                      <p class="tr muted">{translation[1]}</p>
                    {:else}
                      <p class="tr muted">…</p>
                    {/if}
                  </div>
                {/if}
              </div>
            {/if}
          </div>
        </div>
        <!--
          The first tip points up at the card it is about, under its sound (mockup 30). It stands outside the scrolling
          text, so a long expression or a short phone scrolls the text and never the tip (R94).
        -->
        {#if tipStep === 1}
          <div class="first-tip">
            <CoachTip text={t('tipFront')} step={1} total={3} point="up" onskip={skipTips} />
          </div>
        {/if}
        <!-- The same buttons on both faces, as the swipes are the same on both (decision 0059) -->
        <div class="foot">
          {#if tipStep === 2}
            <CoachTip
              text={t('tipBack', {
                knewSide: sideName(sideOf(layout, 'knew')),
                missedSide: sideName(sideOf(layout, 'missed'))
              })}
              bold={{ knew: t('knewIt') }}
              step={2}
              total={3}
              point="down"
              onskip={skipTips}
            />
          {/if}
          <div
            class:quiet={tipStep === 1}
            class="ratings"
            use:fitText={{
              min: 0.8,
              parts: '.swipe-name',
              text: SIDES.map((side) => t(RATING_LABELS[layout[side]])).join(' ')
            }}
          >
            {#each SIDES as side (side)}
              {@const outcome = layout[side]}
              <button
                class="rating rating-{side}"
                aria-keyshortcuts={RATING_KEYS[outcome]}
                onclick={(e) => {
                  if (!tooSoon(e)) rate('button', outcome);
                }}
              >
                {@render swipeName(side, 2.2)}
              </button>
            {/each}
          </div>
          {#if tipStep === 3}
            <CoachTip
              text={t('tipHeart')}
              bold={{ heart: t('knowItByHeart') }}
              step={3}
              total={3}
              point="down"
              onskip={skipTips}
              ondone={endTips}
            />
          {/if}
          <!-- Up above down, as the swipes go, in one type with their arrows in one column (R99) -->
          <div class="extras" class:quiet={tipStep === 1}>
            <button
              class="known"
              aria-keyshortcuts={RATING_KEYS[UP_RATING]}
              onclick={(e) => {
                if (!tooSoon(e)) rate('button', UP_RATING);
              }}
            >
              {@render swipeName('up', 2.2)}
            </button>
            <button class="hide" aria-keyshortcuts={HIDE_KEY} onclick={() => void hide('button')}>
              {@render swipeName(HIDE_WAY, 2.2)}
            </button>
          </div>
        </div>
      {:else if study.status === 'done'}
        <div class="state">
          <span class="state-mark" aria-hidden="true"><Icon name="check" size={34} stroke={2.4} /></span>
          <h2 class="state-title">{t('allDoneTitle')}</h2>
          <p class="state-body">
            {study.nextDueAt ? t('allDoneNext', { when: when(study.nextDueAt) }) : t('allDoneTomorrow')}
          </p>
          {#if study.canLearnMore}
            <button class="btn-secondary" onclick={() => void study.learnMore()}>
              {t('learnMore', { n: SCHEDULER_DEFAULTS.moreNewCards })}
            </button>
          {/if}
          {#if offer === 'install' && !offerAnswered}
            <Offer
              icon="phone"
              title={t('installTitle')}
              body={t('installBody')}
              action={homeScreen.way === 'prompt' ? t('install') : t('showMe')}
              onaction={addToHomeScreen}
              onnotnow={notInstallingNow}
            />
          {:else if offer === 'reminders' && !offerAnswered}
            <Offer
              icon="bell"
              title={t('reminderOfferTitle')}
              body={t('reminderOfferBody')}
              action={t('remindWeekly')}
              busy={turningOn}
              onaction={remindWeekly}
              onnotnow={noReminder}
            />
          {:else if offer === 'backup' && !offerAnswered}
            <Offer
              icon="download"
              title={t('backupOfferTitle')}
              body={t('backupOfferBody')}
              action={t('saveBackup')}
              busy={savingBackup}
              onaction={saveBackupNow}
              onnotnow={noBackup}
            />
          {:else if offer === 'share' && !offerAnswered}
            <Offer
              icon="share"
              title={t('shareOfferTitle')}
              body={t('shareOfferBody')}
              action={t('shareFluent')}
              onaction={shareFromInvitation}
              onnotnow={noShare}
            />
          {/if}
        </div>
      {:else if study.status === 'empty'}
        <div class="state">
          <h2 class="state-title">{t('nothingTitle')}</h2>
          <p class="state-body">{t('nothingBody')}</p>
        </div>
      {/if}
    </article>
    <SwipeResult bind:this={resultLayer} />
  </div>
</div>

<Sheet open={noteOpen} onclose={closeNote} label={t('twoRatingsTitle')}>
  <h2 class="sheet-title">{t('twoRatingsTitle')}</h2>
  <p class="sheet-body">{t('twoRatingsBody')}</p>
  {#if noteKind === 'pendingLeftChanged'}<p class="sheet-body">{t('leftChange')}</p>{/if}
  <button class="btn-primary sheet-cta" onclick={closeNote}>{t('gotIt')}</button>
</Sheet>

<Sheet open={hideOpen} onclose={() => answerHide(false)} label={t('hideTitle')}>
  <h2 class="sheet-title">{t('hideTitle')}</h2>
  <p class="sheet-body">{t('hideBody')}</p>
  <label class="check">
    <input type="checkbox" bind:checked={dontAsk} />
    <span class="box" aria-hidden="true"><Icon name="check" size={18} stroke={2.6} /></span>
    {t('dontAskAgain')}
  </label>
  <button class="btn-primary sheet-cta" onclick={() => answerHide(true)}>{t('hideCard')}</button>
  <button class="btn-plain sheet-cancel" onclick={() => answerHide(false)}>{t('cancel')}</button>
</Sheet>

<!-- The card's own actions; the rest of Fluent is in the tabs (decision 0084) -->
<Sheet open={menuOpen} onclose={() => (menuOpen = false)} label={t('moreActions')}>
  <ul class="rows menu">
    <li>
      <button class="row" onclick={showTips}>
        <Icon name="help" />{t('showTips')}
      </button>
    </li>
    <li>
      <button
        class="row"
        disabled={!study.canUndo}
        onclick={() => {
          menuOpen = false;
          void undo();
        }}
      >
        <Icon name="undo" />{t('undo')}
      </button>
    </li>
  </ul>
</Sheet>

<style>
  .count {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: var(--fs-row);
    font-weight: 500;
    letter-spacing: 0;
    font-variant-numeric: tabular-nums;
    color: var(--ink);
  }
  .again {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    font-size: var(--fs-subhead);
    color: var(--ink-2);
  }
  .stage {
    position: relative;
    flex: 1;
    min-height: 0;
    margin: 0 var(--inset) calc(var(--inset) + var(--below, env(safe-area-inset-bottom)));
  }
  .card {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    background: var(--surface);
    border-radius: var(--radius-surface);
    box-shadow: var(--surface-shadow);
    overflow: hidden;
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
    --swipe: 0;
  }
  /*
   * Every drag is the card's while its text fits: sideways rates, up is Know it by heart (decision 0059). A scroll
   * container decides touches on its own text, so the reading area says the same.
   */
  .card,
  .reading {
    touch-action: none;
  }
  /* Text that needs more room keeps up and down for scrolling; Know it by heart is then its button */
  .card.text-scrolls,
  .card.text-scrolls .reading {
    touch-action: pan-y;
  }
  .reading {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  /* A reading area that overflows fades out at its bottom edge, so the cut never looks like the end */
  .reading.scrolls {
    mask-image: linear-gradient(to bottom, #000 calc(100% - 22px), transparent);
  }
  .reading-inner {
    display: flex;
    flex-direction: column;
    min-height: 100%;
  }
  /* The back's text starts where the expression stood on the front, so the eye finds it after the turn */
  .head {
    padding: clamp(36px, 13.6vh, 124px) var(--pad) 0;
  }
  /* The back has no expression heading (decision 0059): its meaning starts higher, with the room that leaves */
  .body {
    padding: clamp(28px, 6vh, 56px) var(--pad) 0;
  }
  .head {
    flex: none;
    /* Clears the fade when the front scrolls (a long expression under the first tip on a small phone), as .body does on
       the back (R91), and is the gap above that tip. Kept whether or not it scrolls: room that came and went with the
       fade would resize what decides it. */
    padding-bottom: 28px;
  }
  /*
   * While the first tip shows, the front's text takes only the room it needs and the tip follows it, under the sound
   * (mockup 30); the room left over goes below the tip, so the buttons stay where they always are. When nothing is
   * left over (a long expression, a short phone) the text gives way and scrolls, and the whole tip stays in sight (R94).
   */
  .reading.before-tip {
    flex: 0 1 auto;
  }
  .first-tip {
    flex: none;
    margin-bottom: auto;
    padding: 0 var(--pad);
  }
  .player {
    margin-top: 32px;
  }
  .body {
    flex: 1;
    /* Clears the fade at the bottom of a scrolling reading area, so the last line is never under it */
    padding-bottom: 28px;
  }
  .line {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 24px;
  }
  .meaning,
  .example {
    margin: 0;
    font-size: var(--fs-reading);
    line-height: 1.4;
    letter-spacing: var(--track-text);
  }
  .example {
    color: var(--ink-2);
  }
  .example strong {
    color: var(--accent-text);
    font-weight: 700;
  }
  @keyframes rise {
    from {
      opacity: 0;
      transform: translate3d(0, 10px, 0);
    }
  }
  .translation {
    padding-top: 8px;
    animation: rise var(--dur) var(--ease-out) both;
  }
  .translation .lang {
    margin: 0 0 6px;
    font-size: var(--fs-footnote);
    color: var(--ink-2);
  }
  .translation .tr {
    margin: 0 0 8px;
    font-size: var(--fs-row);
    line-height: 1.38;
  }
  .translate {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    min-height: var(--tap);
    color: var(--accent-text);
    font-size: var(--fs-row);
    font-weight: 560;
  }
  .foot {
    flex: none;
    display: grid;
    gap: 10px;
    padding: 8px var(--pad) 10px;
  }
  /* While the first tip asks to remember and tap the card, the buttons step back; they still work */
  .quiet {
    opacity: 0.45;
  }
  /* Out of sight until the keyboard reaches it; a screen reader finds it before the card's text */
  .turn {
    position: absolute;
    z-index: 3;
    top: 12px;
    left: 12px;
    min-height: var(--tap);
    padding: 0 16px;
    border-radius: var(--radius-control);
    background: var(--accent-soft);
    color: var(--accent-text);
    font-size: var(--fs-subhead);
    font-weight: 600;
  }
  .turn:not(:focus-visible) {
    width: 1px;
    height: 1px;
    min-height: 0;
    padding: 0;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }
  .ratings {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }
  .rating {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-height: 64px;
    padding: 0 10px;
    border-radius: var(--radius-control);
    background: var(--accent-soft);
    color: var(--accent-text);
    font-size: calc(var(--fs-row) * var(--fit, 1));
    font-weight: 680;
    letter-spacing: -0.016em;
    line-height: 1.15;
    text-align: center;
    transition: transform var(--dur-fast) var(--ease-out);
  }
  .rating:active {
    transform: scale(0.97);
  }
  /* Both names share one size that fits on one line (fitText, decision 0048) */
  .rating .swipe-name {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
  }
  /* Below the smallest size, on the narrowest phones, the arrows give way and a name may wrap */
  .ratings:global([data-overfull]) .rating :global(svg) {
    display: none;
  }
  .ratings:global([data-overfull]) .rating .swipe-name {
    white-space: normal;
    text-wrap: balance;
  }
  /*
   * Know it by heart above Hide card, as up is above down, in every language: one column as wide as the wider of the
   * two, centred under the ratings, so both arrows stand one over the other and both names start at the same place
   * (R99). A name too long for the card's width wraps between words.
   */
  .extras {
    display: grid;
    grid-template-columns: minmax(0, max-content);
    justify-content: center;
  }
  .known,
  .hide {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: var(--tap);
    padding: 0 12px;
    color: var(--accent-text);
    font-size: var(--fs-subhead);
    font-weight: 600;
    text-align: start;
  }
  .known :global(svg),
  .hide :global(svg) {
    flex: none;
  }
  .stage :global(.card-copy) {
    pointer-events: none;
    backface-visibility: hidden;
  }

  /* Short screens: tighter vertical rhythm first, so most cards fit without scrolling */
  @media (max-height: 700px) {
    .head {
      padding-top: clamp(20px, 5vh, 40px);
    }
    .player {
      margin-top: 20px;
    }
    .body {
      padding-top: clamp(20px, 5vh, 40px);
    }
    .line {
      margin-bottom: 16px;
    }
    .foot {
      gap: 6px;
      padding-bottom: 4px;
    }
    .rating {
      min-height: 56px;
    }
  }

  /*
   * What a drag is heading for (a rating, or Hide card going down), named as its button names it, at the top edge of
   * the card (its corner sideways, its middle going up or down), with "Release to rate" or "Release to hide" once the
   * drag has gone far enough. Both follow --swipe and data-armed, written by the gesture engine without re-rendering.
   */
  .label {
    position: absolute;
    z-index: 2;
    top: 24px;
    display: grid;
    gap: 2px;
    opacity: 0;
    pointer-events: none;
  }
  .label-left {
    right: 24px;
    justify-items: end;
  }
  .label-right {
    left: 24px;
    justify-items: start;
  }
  .label-up,
  .label-down {
    left: 24px;
    right: 24px;
    justify-items: center;
  }
  .label-name {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: var(--fs-row);
    font-weight: 700;
    color: var(--accent-text);
  }
  .label-armed {
    font-size: var(--fs-footnote);
    color: var(--ink-2);
    opacity: 0;
  }
  .card:global([data-swipe='left']) .label-left,
  .card:global([data-swipe='right']) .label-right,
  .card:global([data-swipe='up']) .label-up,
  .card:global([data-swipe='down']) .label-down {
    opacity: var(--swipe);
  }
  .card:global([data-armed='true']) .label-armed {
    opacity: 1;
  }

  /* All done with an offer can be taller than a small phone's card: it scrolls, by finger too, rather than cut off */
  .state {
    margin: auto 0;
    max-height: 100%;
    overflow-y: auto;
    overscroll-behavior: contain;
    touch-action: pan-y;
    padding: 24px var(--pad);
    display: grid;
    gap: 14px;
    justify-items: start;
  }
  .state-body {
    margin: 0 0 10px;
    font-size: var(--fs-row);
    line-height: 1.4;
    color: var(--ink-2);
  }

  .menu .row {
    gap: 18px;
    font-size: var(--fs-row);
  }
  .menu .row:disabled {
    color: var(--ink-3);
  }
  .check {
    position: relative;
    display: flex;
    align-items: center;
    gap: 14px;
    font-size: var(--fs-row);
    min-height: var(--tap);
  }
  .check input {
    position: absolute;
    opacity: 0;
    width: 28px;
    height: 28px;
    margin: 0;
  }
  .check .box {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border-radius: 7px;
    border: 2px solid var(--ink-3);
    color: transparent;
    transition:
      background var(--dur-fast),
      border-color var(--dur-fast);
  }
  .check input:checked + .box {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--accent-ink);
  }
  .check input:focus-visible + .box {
    outline: 2.5px solid var(--accent);
    outline-offset: 2px;
  }
</style>
