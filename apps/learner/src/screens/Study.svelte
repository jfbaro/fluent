<script lang="ts" module>
  /**
   * What Play automatically has played for the card on screen. It outlives the screen, so a visit to Library or
   * Settings never plays the same card again.
   */
  const autoPlayed = { id: '', term: false, meaning: false };
</script>

<script lang="ts">
  import { untrack } from 'svelte';
  import ButtonLabel from '../components/ButtonLabel.svelte';
  import Offer from '../components/Offer.svelte';
  import ConfirmSheet from '../components/ConfirmSheet.svelte';
  import DontAskAgain from '../components/DontAskAgain.svelte';
  import Icon from '../components/Icon.svelte';
  import TopBar from '../components/TopBar.svelte';
  import ProgressBar from '../components/ProgressBar.svelte';
  import AudioRow from '../components/AudioRow.svelte';
  import ExpressionTitle from '../components/ExpressionTitle.svelte';
  import MiniPlay from '../components/MiniPlay.svelte';
  import Sheet, { SHEET_CLOSE_MS } from '../components/Sheet.svelte';
  import SwipeResult from '../components/SwipeResult.svelte';
  import { dismissToast, toast } from '../components/Toast.svelte';
  import { SCHEDULER_DEFAULTS, type Outcome } from '@fluent/shared/fsrs-settings';
  import { app } from '../lib/app.svelte.ts';
  import { player } from '../lib/audio.svelte.ts';
  import { card as cardById } from '../lib/study/content.ts';
  import { LANGUAGE_NAMES, t, uiLanguage, when } from '../lib/i18n/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings, translateLanguage, type TwoRatingsNote } from '../lib/settings.svelte.ts';
  import { study, type Answers, type Face } from '../lib/study/study.svelte.ts';
  import { swipe, type MotionResult, type SwipeNode } from '../lib/study/swipe.ts';
  import { highlight, meaningOf, translations } from '../lib/i18n/translations.svelte.ts';
  import { frameProbe } from '../lib/usage/frames.ts';
  import { sw } from '../lib/release/sw-client.svelte.ts';
  import { whenIdle } from '../lib/platform/idle.ts';
  import { CardTurn, reachOf, type Flight } from '../lib/study/card-turn.ts';
  import {
    EXITS,
    HIDE_KEY,
    RATING_KEYS,
    RATING_LABELS,
    SWIPE_ICONS,
    actionOf,
    exitLabel,
    exitOf,
    type Action,
    type Exit
  } from '../lib/study/gestures.ts';
  import { usage } from '../lib/usage/usage.ts';
  import { homeScreen } from '../lib/platform/home-screen.svelte.ts';
  import { prefersReducedMotion } from '../lib/platform/platform.ts';
  import { readPrompts, writePrompts } from '../lib/storage/device-prompts.ts';
  import { DEMO_HOLD_MS, demoDue } from '../lib/study/gesture-demo.ts';
  import { demoReplay, replayGestures } from '../lib/study/gesture-demo-replay.svelte.ts';
  import type GestureDemo from '../components/GestureDemo.svelte';
  import { reminders } from '../lib/reminders.svelte.ts';
  import { shareFluent } from '../lib/share.ts';
  import { declineInvitation, invitationDue, markInvited } from '../lib/share-invitation.ts';
  import { backupOfferDue, markBackupOffered } from '../lib/progress/backup-offer.ts';
  import { saveBackup } from '../lib/progress/backup.ts';
  import { sameLocalDay } from '../lib/local-day.ts';
  import { DUR_BUMP_MS, DUR_TURN_MS, EASE_OUT } from '../lib/motion.ts';
  import { fitText, wholeWords } from '@fluent/shared/fit-text';
  import { openLibraryAt } from '../lib/library/library-memo.ts';
  import { isEcho, lockAt, type PointerAt, type TapLock } from '../lib/study/tap-lock.ts';

  /** The action each direction carries (Settings › Swipe guide) */
  const layout = $derived(settings.prefs.gestures);
  /** Shows or hides the translation on the back, as Translate does */
  const TRANSLATE_KEY = 'T';

  let cardEl: SwipeNode | undefined = $state();
  let resultLayer: SwipeResult | undefined = $state();
  let shownId = $state<string | null>(study.currentId);
  let shownFace = $state<Face>(study.face);
  /**
   * The gesture demonstration (decision 0290), loaded only when it plays: on a phone's first card, and again after
   * Show the gestures. While it plays the card takes no gesture, key or button, and its face is the demonstration's.
   */
  let Demo = $state<typeof GestureDemo | null>(null);
  let demoView = $state<{ stop: () => Promise<void> }>();
  let demoOn = $state(false);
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
  /** Where the tap that set the lock went down: only a tap there is ignored on the buttons (R146) */
  let tapLock: TapLock | null = null;
  /** Where and when the last pointer went down, so a lock knows which tap set it */
  let lastDown: PointerAt = { x: 0, y: 0, time: -Infinity };
  /** How the next exit was asked for, for usage statistics */
  let via: 'swipe' | 'button' | 'key' = 'swipe';
  let stopProbe: (() => void) | null = null;

  let menuOpen = $state(false);
  let planOpen = $state(false);
  // Mount the usage sheet on request. Keep its text while it slides away.
  let usageOpen = $state<boolean>();
  let hideOpen = $state(false);
  let dontAsk = $state(false);
  let hideResolve: ((ok: boolean) => void) | null = null;
  /** The one-time note about two ratings, and which version of it is open */
  let noteOpen = $state(false);
  let noteKind = $state<TwoRatingsNote>('none');

  const current = $derived(shownId ? cardById(shownId) : undefined);
  // A personal expression stores its private note in the same field.
  const usageCard = $derived(current?.n && !current.personal ? current : null);
  const meaning = $derived(current ? meaningOf(current, settings.prefs.explanations) : null);
  const parts = $derived(current ? highlight(current.x, current.t) : null);
  /** The language Translate shows; null when the learner has none, and then the card has no Translate (0093, 0118) */
  const translateTo = $derived(translateLanguage());
  /**
   * In an English interface Translate shows the meaning and example in place of the English, and back (decision 0118);
   * in the others it shows them under the English (decision 0093)
   */
  const inPlace = $derived(uiLanguage() === 'en');
  /** The card's meaning and example in that language: kept ready in place, read when asked for under the English */
  const translation = $derived(
    translateTo && current && !current.personal && (inPlace || translationOpen)
      ? translations.get(translateTo, current.i)
      : null
  );
  /** The back offers Translate: a catalog card, a language to show and, in place, its translation ready to swap in */
  const translatable = $derived(!!translateTo && !!current && !current.personal && (!inPlace || !!translation));
  // The plan counts distinct cards. Its detail and the round summary count every answer.
  const TALLY_WAYS: readonly Exit[] = ['left', 'up', 'right', 'down'];
  const kindOf = (way: Exit): keyof Answers => actionOf(layout, way);
  const tallyName = (kind: keyof Answers) => (kind === 'hide' ? t('hiddenToday') : t(RATING_LABELS[kind]));
  let tallyEl: HTMLSpanElement | undefined = $state();
  // Hold the visible plan still until the oldest dot lands, even if a second card is already saved (0149).
  type Pending = { kind: keyof Answers; before: number; goal: number };
  let flights = $state.raw<Pending[]>([]);
  let leavingResult: Pending | undefined;
  const shownDone = $derived(flights[0]?.before ?? study.progress.done);
  const goal = $derived(flights[0]?.goal ?? study.goal);
  const reached = $derived(goal > 0 && shownDone >= goal);
  const suffix = $derived(
    reached || !goal
      ? t(shownDone === 1 ? 'cardToday' : 'cardsToday')
      : t(goal === 1 ? 'ofOneCard' : 'ofCards', { n: goal })
  );

  function releaseFlight(flight: Pending): void {
    flights = flights.filter((f) => f !== flight);
  }
  const planLabel = $derived(
    [
      reached && t('planDone'),
      `${shownDone} ${suffix}`,
      study.progress.again && t('comingBack', { n: study.progress.again })
    ]
      .filter(Boolean)
      .join('. ')
  );

  /** A count goes up with a small bump as what a swipe did lands in it */
  function landed(flight: Pending): void {
    if (!flights.includes(flight)) return;
    releaseFlight(flight);
    if (flight.before === shownDone) return;
    tallyEl?.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.3)', offset: 0.35 }, { transform: 'scale(1)' }],
      { duration: DUR_BUMP_MS, easing: EASE_OUT }
    );
  }

  /** What letting go does once a drag has gone far enough, under the drag's label */
  function releaseText(way: Exit): string {
    return actionOf(layout, way) === 'hide' ? t('releaseToHide') : t('releaseToRate');
  }

  // Follow the session whenever no swipe animation owns the card.
  $effect(() => {
    const id = study.currentId;
    const face = study.face;
    void study.revision;
    if (animating || demoOn) return;
    if (id !== shownId) translationOpen = false;
    shownId = id;
    shownFace = face;
  });

  let readingEl: HTMLDivElement | undefined = $state();
  /** The heading and answer need more room than the card has, so they scroll under a fade */
  let readingScrolls = $state(false);
  let scrollTogether = $state(false);

  /** Measured when the reading area or its content changes size */
  function measureReading(): void {
    if (!readingEl || !cardEl) return;
    // Keep the cross in one piece. When it leaves less than two lines and their margins,
    // let the entire face scroll. Compare stable box sizes so switching cannot toggle back.
    const available = cardEl.clientHeight - (readingEl.nextElementSibling?.clientHeight ?? 0);
    // At large sizes also leave the expression itself clear of the fade. Its height
    // stays the same when the top padding changes and the buttons join the scroll.
    const em = parseFloat(getComputedStyle(readingEl).fontSize);
    const title = readingEl.querySelector<HTMLElement>(':root[data-large-text] .head .hero');
    scrollTogether = available < Math.max(4 * em, (title?.offsetHeight ?? 0) + 3 * em);
    readingScrolls = scrollTogether || readingEl.scrollHeight > readingEl.clientHeight + 1;
  }

  $effect(() => {
    const el = readingEl;
    if (!el) return;
    // Switching the scrolling area resizes the reading itself. Let the observer finish
    // before switching, or WebKit can drop its next notification (R197).
    let frame = 0;
    const observer = new ResizeObserver(() => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          measureReading();
        });
    });
    observer.observe(el);
    if (cardEl) observer.observe(cardEl);
    if (el.nextElementSibling) observer.observe(el.nextElementSibling);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    measureReading();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  });

  let translationEl: HTMLDivElement | undefined = $state();

  // Translate brings its answer into view inside the card, so the button never seems to do nothing.
  $effect(() => {
    const el = translationEl;
    const area = scrollTogether ? cardEl : readingEl;
    if (!el || !area || !translation) return;
    requestAnimationFrame(() => {
      const top = el.getBoundingClientRect().top - area.getBoundingClientRect().top;
      const bottom = top + el.offsetHeight;
      if (top >= 0 && bottom <= area.clientHeight) return;
      const still = prefersReducedMotion();
      area.scrollTo({ top: area.scrollTop + top - 12, behavior: still ? 'auto' : 'smooth' });
    });
  });

  // Each face starts with Usage closed. Resizing the reading area keeps it open.
  $effect(() => {
    void shownId;
    void shownFace;
    usageOpen = undefined;
  });

  // A new card or face starts at the top of its reading area.
  $effect(() => {
    void shownId;
    void shownFace;
    (scrollTogether ? cardEl : readingEl)?.scrollTo({ top: 0 });
  });

  // The languages of the back load while the phone is idle after the first card, so a back never shows English and
  // then, a moment later, its meaning in the Meaning language (R124) or the Translate it offers in place (0118).
  $effect(() => {
    const languages = [settings.prefs.explanations, inPlace ? translateTo : null];
    whenIdle(() => {
      for (const lang of languages) if (lang && lang !== 'en') translations.ensure(lang);
    });
  });

  /** Translate on the back: in place of the English and back in an English interface (0118), else under it (0093) */
  function toggleTranslation(): void {
    translationOpen = !translationOpen;
    if (translationOpen) usage.count('study.translate');
  }

  // Settings › Pronunciation › Play automatically (decision 0059): the expression once when a card arrives, the
  // meaning once when its back first shows. Turning the card back and forth, or Undo, never plays them again.
  $effect(() => {
    const id = shownId;
    const face = shownFace;
    void arrivals;
    if (!id || study.status !== 'card' || demoOn) return;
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

  // Prepare the next batch of audio (0148), off the critical path.
  $effect(() => {
    void shownId;
    if (app.online) whenIdle(() => app.prefetch());
  });

  // Refresh the long prediction once per two rounds. A new launch, reconnect or change of topics starts afresh.
  // Leave launch, the worker check and the first interactions clear. Brief visits need only the near queue.
  const SMART_DELAY_MS = 8000;
  let foreground = $state(!document.hidden);
  const offlineReady = $derived(sw.status.offlineReady);
  const windowKey = $derived(
    [
      app.online,
      offlineReady,
      settings.prefs.topics.join(),
      settings.prefs.bulkOnMobileData,
      settings.prefs.downloadAll,
      Math.floor(study.progress.done / (2 * SCHEDULER_DEFAULTS.moreNewCards))
    ].join(':')
  );
  $effect(() => {
    void windowKey;
    if (!foreground || !app.online || !offlineReady || settings.prefs.downloadAll) return;
    let cancelled = false;
    const timer = setTimeout(
      () =>
        whenIdle(() => {
          if (!cancelled && app.boot === 'ready') sw.smart(study.smartDay(), settings.prefs.bulkOnMobileData);
        }),
      SMART_DELAY_MS
    );
    return () => {
      clearTimeout(timer);
      cancelled = true;
    };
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

  const active = () =>
    study.status === 'card' && !!shownId && !hideOpen && !menuOpen && !noteOpen && !planOpen && !usageOpen && !demoOn;

  /** How the card moves: it turns like a coin between its faces (decision 0127) and slides away when rated (0072) */
  const turn = new CardTurn();

  /**
   * Turns the card to its other face (decisions 0021, 0059 and 0127): to the back toward the right, back to the front
   * toward the left. An action that arrives mid-turn lands it.
   */
  function turnOver(how: 'tap' | 'button' | 'key'): boolean {
    // Not while a rating or a hide is taking the card away, or a sheet is open
    if (animating || !active() || !cardEl) return false;
    if (shownFace === 'question') {
      study.reveal();
      usage.count(`reveal.${how}`);
    } else {
      study.showQuestion();
      usage.count('turn.front');
    }
    void turnFace(cardEl);
    return true;
  }

  /** Turns the card to its other face on screen only; the session is told by the caller, if at all */
  function turnFace(card: HTMLElement): Promise<void> {
    const toBack = shownFace === 'question';
    const copy = turn.cover(card);
    shownFace = toBack ? 'answer' : 'question';
    lockTaps();
    const way = toBack ? 'right' : 'left';
    return turn.play(card, copy, { way, mode: turn.mode(), reach: reachOf(card, way) });
  }

  // The gesture demonstration plays on this phone's first card, once (decision 0290), or when Show the gestures asks.
  // It waits until the card has been still on its front a moment, so it never starts over a card arriving or turning.
  $effect(() => {
    const wanted =
      (demoReplay.cardId && demoReplay.cardId === shownId) ||
      demoDue(readPrompts().gestureDemoShown, study.states.size);
    if (!wanted || demoOn || shownFace !== 'question' || !active() || router.route.name !== 'study') return;
    // A rating can start during the hold. Keep any extra wait for the turn
    // inside this effect so it cannot launch on another card (R368).
    let timer = window.setTimeout(startDemo, DEMO_HOLD_MS);
    async function startDemo(): Promise<void> {
      if (animating || turn.busy) {
        timer = window.setTimeout(startDemo, DEMO_HOLD_MS);
        return;
      }
      Demo ??= (await import('../components/GestureDemo.svelte')).default;
      if (!timer || demoOn || !active() || shownFace !== 'question' || router.route.name !== 'study') return;
      demoReplay.cardId = null;
      dismissToast();
      demoOn = true;
    }
    return () => {
      clearTimeout(timer);
      timer = 0;
    };
  });

  /** The demonstration has ended, watched or stopped: it is not shown again here, and the card is left on its front */
  async function endDemo(how: 'watched' | 'stopped'): Promise<void> {
    writePrompts({ gestureDemoShown: true });
    usage.count(how === 'watched' ? 'gestures.demoWatched' : 'gestures.demoStopped');
    if (shownFace === 'answer' && cardEl) await turnFace(cardEl);
    demoOn = false;
  }

  /** The buttons of the two sideways swipes sit side by side, those of up and down one above the other (R99) */
  const SIDE_EXITS: readonly Exit[] = ['left', 'right'];
  const keyOf = (action: Action) => (action === 'hide' ? HIDE_KEY : RATING_KEYS[action]);

  /** A button does what its swipe does: rates, or hides the card (which asks first) */
  function act(e: MouseEvent, way: Exit): void {
    const action = actionOf(layout, way);
    if (action === 'hide') void hide('button');
    else if (!tooSoon(e)) rate('button', action);
  }

  /** Ignores taps on the card while it turns, and on the buttons only at the place of the tap that turned it (R146) */
  function lockTaps(): void {
    const now = performance.now();
    lockedUntil = now + DUR_TURN_MS;
    tapLock = lockAt(lastDown, now, lockedUntil);
  }

  /** The second tap of a double tap that turned the card or took an answer back, from a finger or a mouse */
  const tooSoon = (e: MouseEvent) =>
    e.detail > 0 && isEcho(tapLock, { x: e.clientX, y: e.clientY, time: performance.now() });

  async function commit(exit: Exit): Promise<boolean> {
    animating = true;
    player.stop();
    const action = actionOf(layout, exit);
    // A swipe that hides asks first, as Hide card does, while the card waits where it went
    if (action === 'hide' && via === 'swipe' && !(await confirmHide())) {
      animating = false;
      undoOnLanding = false;
      return false;
    }
    if (settings.prefs.swipeFeedback && resultLayer && !prefersReducedMotion() && tallyEl) {
      leavingResult = { kind: action, before: study.progress.done, goal: study.goal };
      flights = [...flights, leavingResult];
    }
    const ok = action === 'hide' ? await study.hide() : await study.rate(action);
    if (!ok) {
      if (leavingResult) releaseFlight(leavingResult);
      leavingResult = undefined;
      animating = false;
      undoOnLanding = false;
      toast(t('saveFailed'));
      return false;
    }
    if (action === 'hide' && dontAsk) void settings.set('confirmHide', false);
    // "After a day without studying" moves its next reminder to a day from now (decision 0112)
    if (action !== 'hide') reminders.studied();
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

  function arriving(): void {
    autoPlayed.id = '';
    arrivals++;
    demoReplay.cardId = null;
    shownId = study.currentId;
    shownFace = study.face;
    translationOpen = false;
  }

  function flown(exit: Exit): void {
    animating = false;
    const result = actionOf(layout, exit);
    // What the swipe did flies into its count (decision 0111); with Reduce Motion it fades where it is
    const flight = leavingResult;
    leavingResult = undefined;
    if (settings.prefs.swipeFeedback && resultLayer) {
      resultLayer.show(exit, result, flight ? { to: () => tallyEl, landed: () => landed(flight) } : undefined);
    } else if (flight) releaseFlight(flight);
    toast(result === 'hide' ? t('cardHidden') : t(RATING_LABELS[result]), {
      label: t('undo'),
      run: undo,
      compact: !!flight
    });
    if (undoOnLanding) {
      undoOnLanding = false;
      void undo();
    }
  }

  /**
   * Rates the card with a button or a key, on either face, a front not turned yet included (decision 0096): the card
   * leaves the way that rating's swipe goes.
   */
  function rate(source: 'button' | 'key', outcome: Outcome): void {
    if (!cardEl?.swipeRun || !active()) return;
    turn.land();
    via = source;
    void cardEl.swipeRun(exitOf(layout, outcome));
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
    await cardEl.swipeRun(exitOf(layout, 'hide'));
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
    if (!restored || restored === 'restore') {
      leaving.remove();
      if (restored) toast(t('restored'));
      return;
    }
    // Undo replaces the visible card. Stop its sound along with the notice for the last answer.
    player.stop();
    dismissToast();
    const cancelled = flights.findLast((f) => f.kind === restored);
    if (cancelled) releaseFlight(cancelled);
    // The learner has already heard this card
    Object.assign(autoPlayed, { id: study.currentId ?? '', term: true, meaning: true });
    shownId = study.currentId;
    shownFace = study.face;
    translationOpen = false;
    lockTaps();
    const way = exitOf(layout, restored);
    const flight: Flight = { way, mode: turn.slideMode(), offset: 0, speed: 0, reach: reachOf(card, way) };
    void turn.comeBack(card, leaving, flight);
  }

  /** Library at its Hidden filter, from a study day with nothing to study */
  function showHidden(): void {
    openLibraryAt('hidden');
    router.toTab('/library');
  }

  /** Show the gestures, in the menu: the demonstration plays again over the card on screen (decision 0290) */
  function showGestures(): void {
    menuOpen = false;
    if (study.status !== 'card') return router.go('/settings/swipe-guide');
    if (shownFace === 'answer' && cardEl) void turnFace(cardEl);
    replayGestures();
  }

  /** Study shortcuts belong to the Study screen only, and never take a key from a focused control. */
  function onKey(e: KeyboardEvent): void {
    if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (router.route.name !== 'study') return;
    // Any key stops the gesture demonstration, and does nothing else
    if (demoOn) {
      e.preventDefault();
      void demoView?.stop();
      return;
    }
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
    if (key === TRANSLATE_KEY) {
      if (active() && !animating && shownFace === 'answer' && translatable) toggleTranslation();
      return;
    }
    const outcome = (Object.keys(RATING_KEYS) as Outcome[]).find((r) => RATING_KEYS[r] === key);
    if (outcome) rate('key', outcome);
  }

  // After a finished session, the All done card makes at most one offer in a visit: first Sign in again, when the Worker
  // said this phone's session has ended, so new releases and recordings come again (decision 0106, R108); in a browser
  // tab, adding Fluent to the Home Screen, which never sits under the card (decision 0075, R73); then, after two weeks
  // of study without one, a backup (decision 0089); otherwise, once per phone and right after a strong day, an
  // invitation to share Fluent (decision 0044). Reminders are never offered: they are on only when the learner turns
  // them on in Settings (decision 0112).
  const inviting = $derived(app.invitationInfo?.mode === 'invitations');
  const canShare = $derived(inviting ? !!app.invitationInfo?.available : app.invitationInfo?.mode !== 'paused');
  let earnedNote = $state(false);
  $effect(() => {
    const earned = app.invitationInfo?.earned;
    const db = app.db;
    if (!db || !inviting || !earned || study.status !== 'done' || !sameLocalDay(earned, Date.now())) {
      earnedNote = false;
      return;
    }
    let live = true;
    void db
      .meta<number>('invitationShown')
      .then((shown) => {
        if (!live || shown === earned) return;
        earnedNote = true;
        return db.setMeta('invitationShown', earned);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  });
  let offer = $state<'sign-in' | 'install' | 'backup' | 'share' | null>(null);
  let offerAnswered = $state(false);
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
    if (app.sessionEnded) {
      offer = 'sign-in';
      return;
    }
    if (homeScreen.offerDue) {
      offer = 'install';
      usage.count('install.shown');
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
      if (!canShare) return;
      if (!(await invitationDue(db, { finishedHere, otherOffer: homeScreen.offerDue }))) return;
      if (study.status !== 'done' || offer) return;
      offer = 'share';
      markInvited();
    })();
  });

  /** One tap: the browser's own prompt on Android, the steps on iPhone. The steps stay open over All done. */
  function addToHomeScreen(): void {
    if (homeScreen.way === 'prompt') offerAnswered = true;
    void homeScreen.add();
  }

  function notInstallingNow(): void {
    homeScreen.notNow();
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
    if (inviting) return router.go('/settings/invitations');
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
    commit,
    arriving,
    flown,
    lockedUntil: () => lockedUntil,
    motionStart,
    motionEnd
  };
</script>

<svelte:document onvisibilitychange={() => (foreground = !document.hidden)} />
<svelte:window
  onkeydown={onKey}
  onpointerdowncapture={(e) => (lastDown = { x: e.clientX, y: e.clientY, time: e.timeStamp })}
/>

<!--
  What a swipe does, with the arrow of its swipe on the outer side (before it for up and down), on its button and its
  label: every gesture, Hide card too, is named the same way (R99)
-->
{#snippet swipeName(way: Exit, stroke: number, size = 22)}
  {#if way !== 'right'}<Icon name={SWIPE_ICONS[way]} {size} {stroke} />{/if}
  <span class="swipe-name">{t(exitLabel(layout, way))}</span>
  {#if way === 'right'}<Icon name={SWIPE_ICONS[way]} {size} {stroke} />{/if}
{/snippet}

<div class="screen study">
  <TopBar>
    {#snippet center()}
      <button
        class="count"
        data-usage="plan"
        aria-label={reached ? planLabel : `${t('todaysPlan')}: ${planLabel}`}
        aria-haspopup="dialog"
        onclick={() => (planOpen = true)}
      >
        <span class="plan" use:fitText={{ min: 0.6, wrapMin: 0.4, text: planLabel }}>
          {#if reached}<Icon name="check" size={20} stroke={2.6} />{/if}
          <span class="tally" bind:this={tallyEl}>{shownDone}</span>
          {suffix}
        </span>
        {#if goal}<ProgressBar thin percent={(100 * shownDone) / goal} label="" />{/if}
      </button>
    {/snippet}
    {#snippet right()}
      <!-- While the gesture demonstration plays, Skip stands where More actions is, above the layer that takes every
           other touch (decision 0290) -->
      {#if demoOn}
        <button
          class="btn-text nav skip-demo"
          data-usage="skip-demo"
          aria-label={t('skipGestureDemo')}
          onclick={() => void demoView?.stop()}
        >
          {t('skip')}
        </button>
      {:else}
        <button class="icon-btn" data-usage="more" aria-label={t('moreActions')} onclick={() => (menuOpen = true)}>
          <Icon name="more" size={26} />
        </button>
      {/if}
    {/snippet}
  </TopBar>

  {#snippet studyCard()}
    <article
      class="card"
      class:text-scrolls={readingScrolls}
      class:together={scrollTogether}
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

      <!-- The session can finish during the save. Keep the outgoing face until arriving() hands it over. -->
      {#if current}
        <!-- A tap on the card turns it over; this button does the same for the keyboard and screen readers. -->
        <button class="turn" data-usage="turn" onclick={() => turnOver('button')}>
          {shownFace === 'question' ? t('showMeaning') : t('showExpression')}
        </button>
        <!-- A face scrolls when it needs more room than the card has; the buttons stay pinned. -->
        <div class="reading" class:scrolls={readingScrolls} bind:this={readingEl}>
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
                <!-- In place (0118), the translation lies under the English in the same room, and they change places -->
                {#key current.i}
                  <div class="lines explanation" class:translated={inPlace && translationOpen}>
                    <div class="original">
                      {#if meaning?.text}
                        <div class="line" class:kept={meaning.lang === translateTo}>
                          <p class="meaning" lang={meaning.lang}>
                            {wholeWords(meaning.text)}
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
                    </div>
                    {#if inPlace && translation}
                      <div class="in-translation" lang={translateTo}>
                        {#if meaning?.text}
                          <div class="line" class:kept={meaning.lang === translateTo}>
                            <p class="tr-meaning">{translation[0]}</p>
                            <MiniPlay cardId={current.i} slot="meaning" label={t('playMeaning')} />
                          </div>
                        {/if}
                        {#if current.x}
                          <div class="line">
                            <p class="tr-example">{translation[1]}</p>
                            <MiniPlay cardId={current.i} slot="example" label={t('playExample')} />
                          </div>
                        {/if}
                      </div>
                    {/if}
                  </div>
                {/key}
                <div class="hints">
                  {#if translatable}
                    <div>
                      <button
                        class="translate"
                        aria-keyshortcuts={TRANSLATE_KEY}
                        aria-expanded={inPlace ? undefined : translationOpen}
                        onclick={toggleTranslation}
                      >
                        <Icon name="translate" size={22} /><span class="whole-words">
                          {translationOpen ? t('hideTranslation') : t('translate')}
                        </span>
                      </button>
                    </div>
                  {/if}
                  {#if usageCard}
                    <button aria-haspopup="dialog" onclick={() => (usageOpen = true)}>{t('usage')}</button>
                  {/if}
                </div>
                {#if translationOpen && translateTo && !inPlace}
                  <div class="translation" lang={translateTo} bind:this={translationEl}>
                    <p class="lang" lang={translateTo}>{LANGUAGE_NAMES[translateTo]}</p>
                    {#if translation}
                      {#if settings.prefs.explanations !== translateTo}<p class="tr">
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
        <!-- The same buttons on both faces, as the swipes are the same on both (decision 0059) -->
        <div class="foot">
          <!--
            The actions sit where their swipes go (decision 0130): up above, left and right as buttons side by side, down
            below, centred, each with the arrow of its swipe. What a swipe carries is the learner's to choose, so a
            slot shows whichever action its swipe carries.
          -->
          <div class="pad">
            <button
              class="slot slot-up whole-words"
              use:fitText={{ min: 0.4, parts: '.swipe-name', text: t(exitLabel(layout, 'up')) }}
              data-usage="rate-{actionOf(layout, 'up')}"
              aria-keyshortcuts={keyOf(actionOf(layout, 'up'))}
              onclick={(e) => act(e, 'up')}
            >
              {@render swipeName('up', 2.2, 18)}
            </button>
            <div
              class="ratings"
              use:fitText={{
                min: 0.35,
                parts: '.swipe-name',
                text: SIDE_EXITS.map((way) => t(exitLabel(layout, way))).join(' ')
              }}
            >
              {#each SIDE_EXITS as way (way)}
                <button
                  class="rating rating-{way}"
                  data-usage="rate-{actionOf(layout, way)}"
                  aria-keyshortcuts={keyOf(actionOf(layout, way))}
                  onclick={(e) => act(e, way)}
                >
                  {@render swipeName(way, 2.2, 20)}
                </button>
              {/each}
            </div>
            <button
              class="slot slot-down whole-words"
              use:fitText={{ min: 0.4, parts: '.swipe-name', text: t(exitLabel(layout, 'down')) }}
              data-usage="rate-{actionOf(layout, 'down')}"
              aria-keyshortcuts={keyOf(actionOf(layout, 'down'))}
              onclick={(e) => act(e, 'down')}
            >
              {@render swipeName('down', 2.2, 18)}
            </button>
          </div>
        </div>
      {:else if study.status === 'done' || study.status === 'empty'}
        <!-- The end of a round: today's answers, and the missed cards come back only when asked (0370) -->
        {@const { done, total } = study.progress}
        {@const finished = total > 0 && done === total}
        <div class="state">
          {#if finished}
            <div class="completion">
              <span class="state-mark" aria-hidden="true"><Icon name="check" size={22} stroke={2.6} /></span>
              <span>{done} {t(total === 1 ? 'ofOneCard' : 'ofCards', { n: total })}</span>
            </div>
          {/if}
          <h2 class="state-title">
            {study.missed
              ? t('roundDoneTitle')
              : t(finished ? 'allDoneTitle' : study.canKeepGoing ? 'todaysPlan' : 'nothingTitle')}
          </h2>
          <p class="state-body">
            {study.missed
              ? t('roundDoneBody')
              : study.nextDueAt
                ? t('allDoneNext', { when: when(study.nextDueAt) })
                : t(study.canKeepGoing ? 'nextRound' : 'nothingBody')}
          </p>
          {#if done > 0}
            {@render answerRows(TALLY_WAYS.filter((way) => kindOf(way) !== 'hide' || study.answers.hide > 0))}
          {/if}
          {#if study.missed}
            <button class="btn-primary" data-usage="review-missed" onclick={() => study.reviewMissed()}>
              <ButtonLabel text={study.missed === 1 ? t('reviewMissedOne') : t('reviewMissed', { n: study.missed })} />
            </button>
          {/if}
          {#if study.canKeepGoing}
            <!-- The daily limit is a goal (0057). Another round stays available while new cards remain (0148). -->
            <button class="btn-secondary" data-usage="keep-going" onclick={() => void study.keepGoing()}>
              <Icon name="plus" size={20} /><ButtonLabel text={t('keepGoing')} />
            </button>
          {:else}
            {#if finished && !study.missed}<p class="state-body">{t('nothingTitle')}</p>{/if}
            {#if study.hiddenCount > 0}
              <button class="btn-secondary" data-usage="see-hidden" onclick={showHidden}>
                <ButtonLabel text={t('seeHiddenCards')} />
              </button>
            {/if}
          {/if}
          {#if done > 0}
            <button class="btn-text see-progress" data-usage="see-progress" onclick={() => router.toTab('/progress')}>
              <ButtonLabel text={t('seeProgress')} />
            </button>
          {/if}
          {#if earnedNote}<p class="state-body">{t('inviteEarned')}</p>{/if}
          {#if offer === 'sign-in' && !offerAnswered}
            <Offer
              icon="person"
              title={t('signInAgainTitle')}
              body={t('signInAgainBody')}
              action={t('signIn')}
              onaction={() => app.signInAgain()}
              onnotnow={() => (offerAnswered = true)}
            />
          {:else if offer === 'install' && !offerAnswered}
            <Offer
              icon="phone"
              title={t('installTitle')}
              body={t('welcomeInstallNote')}
              action={homeScreen.way === 'prompt' ? t('install') : t('showMe')}
              onaction={addToHomeScreen}
              onnotnow={notInstallingNow}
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
          {:else if offer === 'share' && canShare && !offerAnswered}
            <Offer
              icon="share"
              title={t('shareOfferTitle')}
              body={t(inviting ? 'inviteTerms' : 'shareOfferBody')}
              action={t(inviting ? 'invite' : 'shareFluent')}
              onaction={shareFromInvitation}
              onnotnow={noShare}
            />
          {/if}
        </div>
      {/if}
    </article>
  {/snippet}

  <div class="stage">
    {#if current}
      <div class="under-card" aria-hidden="true" inert></div>
    {/if}
    <div class="rail">{@render studyCard()}</div>
    <SwipeResult bind:this={resultLayer} />
  </div>
  {#if demoOn && Demo && cardEl}
    <Demo
      bind:this={demoView}
      card={cardEl}
      {layout}
      verticalAllowed={!readingScrolls}
      turn={() => (cardEl ? turnFace(cardEl) : Promise.resolve())}
      label={(way: Exit) => cardEl?.querySelector<HTMLElement>(`.label-${way}`) ?? null}
      onend={endDemo}
    />
  {/if}
</div>

<!-- Today's answers, each with its swipe's arrow and count: in Today's plan, and as the summary at the end of a round -->
{#snippet answerRows(ways: readonly Exit[])}
  <ul class="rows answers" aria-label={t('todaysAnswers')}>
    {#each ways as way (way)}
      {@const kind = kindOf(way)}
      <li class="row" data-kind={kind}>
        <Icon name={SWIPE_ICONS[way]} size={22} stroke={2.4} />
        <span class="answer-name whole-words">{tallyName(kind)}</span>
        <span class="answer-count">{study.answers[kind]}</span>
      </li>
    {/each}
  </ul>
{/snippet}

{#if usageOpen !== undefined && usageCard}
  <Sheet open={usageOpen} onclose={() => (usageOpen = false)} label={t('usage')} close textOnly>
    <h2 class="sheet-title" lang="en">{usageCard.t}</h2>
    <p class="sheet-body" lang="en">{usageCard.n}</p>
  </Sheet>
{/if}

<Sheet open={planOpen} onclose={() => (planOpen = false)} label={t('todaysPlan')}>
  <h2 class="sheet-title">{t('todaysPlan')}</h2>
  <p class="sheet-body">{planLabel}.</p>
  {@render answerRows(TALLY_WAYS)}
  <p class="sheet-body">{t('todaysPlanNote')}</p>
  <button class="btn-primary sheet-cta" onclick={() => (planOpen = false)}>{t('gotIt')}</button>
</Sheet>

<Sheet open={noteOpen} onclose={closeNote} label={t('twoRatingsTitle')}>
  <h2 class="sheet-title">{t('twoRatingsTitle')}</h2>
  <p class="sheet-body">{t('twoRatingsBody')}</p>
  {#if noteKind === 'pendingLeftChanged'}<p class="sheet-body">{t('leftChange')}</p>{/if}
  <button class="btn-primary sheet-cta" onclick={closeNote}>{t('gotIt')}</button>
</Sheet>

<!-- The question names the card, which may be turned to its back or under the sheet (design audit E07) -->
<ConfirmSheet
  open={hideOpen}
  onclose={() => answerHide(false)}
  title={t('hideTitle', { term: current?.t ?? '' })}
  body={t('hideBody')}
  confirm={{ label: t('hideCard'), onclick: () => answerHide(true) }}
>
  <DontAskAgain bind:checked={dontAsk} />
</ConfirmSheet>

<!-- The card's own actions; the rest of Fluent is in the tabs (decision 0084) -->
<Sheet open={menuOpen} onclose={() => (menuOpen = false)} label={t('moreActions')} close>
  <ul class="rows menu">
    <li>
      <button class="row" data-usage="gestures" onclick={showGestures}>
        <Icon name="help" />{t(study.status === 'card' ? 'showGestures' : 'swipeGuide')}
      </button>
    </li>
    <li>
      <button
        class="row"
        data-usage="undo"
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
  .study :global(header.bar) {
    grid-template-columns: 0 minmax(0, 1fr) auto;
  }
  .count {
    display: flex;
    align-items: center;
    min-width: 0;
    width: 100%;
    min-height: var(--tap);
    color: var(--ink);
    gap: var(--text-gap);
    text-align: start;
  }
  .plan {
    margin-left: var(--grid);
    min-width: 45%;
    white-space: nowrap;
    font-size: calc(var(--fs-subhead) * var(--fit, 1));
    font-weight: 600;
    letter-spacing: var(--track-small);
    font-variant-numeric: tabular-nums;
  }
  .plan :global(svg) {
    vertical-align: -0.2em;
    color: var(--accent-text);
    margin-right: var(--grid);
  }
  /* Two lines must still clear Undo at triple text, even when the plan has four digits. */
  .plan:global([data-overfull]) {
    line-height: 1.1;
    max-height: 2lh;
    white-space: normal;
    text-wrap: balance;
  }
  .count :global(.bar.thin) {
    flex: 1 0 var(--tap);
    height: var(--grid);
    background: var(--track);
  }
  .tally {
    display: inline-block;
    /* Keep this context when the count finishes growing during the next swipe (0342). */
    isolation: isolate;
  }
  .stage {
    position: relative;
    flex: 1;
    min-height: 0;
    margin: 0 var(--inset) calc(var(--inset) + var(--below, env(safe-area-inset-bottom)));
  }
  /* A single paper edge. The actual next face can change with this answer (0423). */
  .under-card {
    position: absolute;
    inset: var(--grid) calc(3 * var(--grid)) calc(-1 * var(--grid));
    border-radius: var(--radius-surface);
    background: var(--chip);
    box-shadow: inset 0 0 0 var(--hairline) var(--line);
    pointer-events: none;
    transition: transform var(--dur) var(--ease-out);
  }
  @media (prefers-reduced-motion: no-preference) {
    .stage:has(article:global([data-swipe]:not([data-swipe='']))) .under-card {
      transform: translateY(calc(-2 * var(--grid))) scaleX(1.025);
    }
  }
  .rail {
    display: contents;
  }
  /* The centre cell is the stage. Room above and below lets the vertical toss clear the screen.
     Only the real article accepts a touch. The fixed snap point never follows the tilt (0423). */
  .rail:global(.pan) {
    position: absolute;
    inset: -100% calc(-1 * var(--inset));
    display: grid;
    grid-template: repeat(3, 1fr) / repeat(3, 100%);
    overflow: scroll hidden;
    scrollbar-width: none;
    overscroll-behavior-x: none;
    scroll-snap-type: x mandatory;
    pointer-events: none;
  }
  .rail:global(.pan)::before {
    content: '';
    grid-area: 2 / 2;
    scroll-snap-align: center;
  }
  .rail:global(.pan) .card {
    grid-area: 2 / 2 / 3 / 3;
    inset: 0 var(--inset);
  }
  .rail:global(.pan) article {
    pointer-events: auto;
  }
  /* Keep the same stacking contexts as the drag starts and its release label appears (R297). */
  .card,
  .under-card,
  .label-armed {
    isolation: isolate;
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
   * Every drag is the card's while its text fits: it does what its direction carries (decisions 0059, 0130). A scroll
   * container decides touches on its own text, so the reading area says the same.
   */
  .card,
  .reading {
    touch-action: pinch-zoom;
  }
  @media (prefers-reduced-motion: no-preference) {
    .rail:global(.pan) article:not(.text-scrolls):has(.reading),
    .rail:global(.pan) article:not(.text-scrolls) .reading {
      touch-action: pan-x pinch-zoom;
      overscroll-behavior-x: auto;
    }
    .rail:global(.pan) article:not(.text-scrolls):has(.reading) :global(button:not([data-swipe])) {
      touch-action: pinch-zoom;
    }
  }
  /* Text that needs more room keeps up and down for scrolling; their actions are then their buttons */
  .card.text-scrolls,
  .card.text-scrolls .reading {
    touch-action: pan-y pinch-zoom;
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
  .card.together {
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .card.together .reading {
    flex: none;
    overflow: visible;
    mask-image: none;
  }
  .reading-inner {
    display: flex;
    flex-direction: column;
    min-height: 100%;
  }
  /* Leave room for Undo above both faces and the round total. Keep the last line above the fade (0324). */
  .head,
  .body,
  .state {
    flex: none;
    margin-block: auto;
    padding: var(--topbar) var(--pad) var(--section-gap);
  }
  /* Give the front its extra space below Play only when it fits. Empty space must
     never make a downward swipe scroll instead of moving the card (R412). */
  .card:not(.together) .reading:has(.head) {
    display: grid;
    grid-template: minmax(min-content, 1fr) minmax(0, calc(4 * var(--grid))) / minmax(0, 1fr);
  }
  .player {
    margin-top: calc(10 * var(--grid));
  }
  .player :global(.audio) {
    padding: var(--grid) calc(5 * var(--grid)) var(--grid) var(--grid);
  }
  .player :global(.audio),
  .hints button {
    border-radius: var(--radius-pill);
    background: var(--field);
  }
  .line {
    display: flex;
    justify-content: space-between;
    gap: var(--text-gap);
    margin-bottom: calc(4 * var(--grid));
  }
  .line + .line {
    border-top: var(--hairline) solid var(--line);
    padding-top: calc(4 * var(--grid));
  }
  .line :global(.mini) {
    margin-top: calc(-2 * var(--grid));
    margin-inline-end: calc(-1 * var(--grid));
  }
  /*
   * Translate in place (decision 0118): the card's lines and their translation lie in one cell, as tall as the taller
   * of the two, so nothing on the card moves when they change places. The words leave with a short lift and fade, and
   * the others rise in once they have gone, as a face's words once did when the card turned (0100); back to English, the
   * same in reverse. With Reduce Motion the durations are 1 ms, so the lines simply change places. The play buttons,
   * which play English, go with the English and keep their room in the translation, so both wrap alike. A line
   * already in the language stays.
   */
  .lines {
    display: grid;
  }
  .lines > div {
    grid-area: 1 / 1;
    min-width: 0;
  }
  .lines .line {
    transition:
      opacity var(--dur) var(--ease-out) var(--dur-fast),
      transform var(--dur) var(--ease-out) var(--dur-fast);
  }
  /* This grid cell keeps the line breaks stable. The English play buttons underneath it take the taps. */
  .in-translation {
    pointer-events: none;
  }
  .in-translation .line,
  .translated .original .line:not(.kept) {
    opacity: 0;
    visibility: hidden;
    transform: translate3d(0, calc(var(--face-rise) / 4), 0);
    transition:
      opacity var(--dur-fast) var(--ease-in),
      transform var(--dur-fast) var(--ease-in),
      visibility 0s linear var(--dur-fast);
  }
  .translated .original .line:not(.kept) {
    transform: translate3d(0, calc(var(--face-rise) / -4), 0);
  }
  .translated .in-translation .line:not(.kept) {
    opacity: 1;
    visibility: visible;
    transform: none;
    transition:
      opacity var(--dur) var(--ease-out) var(--dur-fast),
      transform var(--dur) var(--ease-out) var(--dur-fast);
  }
  .in-translation :global(.mini) {
    visibility: hidden;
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
    letter-spacing: var(--track-small);
    color: var(--ink-2);
  }
  .translation .tr {
    margin: 0 0 8px;
    font-size: var(--fs-row);
    line-height: 1.45;
  }
  .hints {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: calc(2 * var(--grid));
    font-size: var(--fs-subhead);
  }
  /* Choose one row or two before Translate changes its label (0118). */
  .hints > div {
    flex: 1 1 11em;
    min-width: 0;
  }
  .slot,
  .hints button {
    min-height: var(--tap);
    color: var(--accent-text);
    padding: 0 var(--text-gap);
    font-weight: 600;
  }
  .translate {
    display: inline-grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    max-width: 100%;
    gap: calc(2 * var(--grid));
  }
  /* Reserve both lines of the longer label so it stays above the fade (0301). */
  :global([data-large-text]) .translate {
    min-height: max(var(--tap), 2lh);
    text-align: start;
  }
  .foot {
    flex: none;
    display: grid;
    gap: calc(2 * var(--grid));
    padding: calc(2 * var(--grid)) var(--pad);
  }
  /* Out of sight until the keyboard reaches it; a screen reader finds it before the card's text */
  .turn {
    position: absolute;
    z-index: 3;
    top: 12px;
    left: 12px;
    min-height: var(--tap);
    padding: 0 calc(4 * var(--grid));
    border-radius: var(--radius-control);
    background: var(--accent-soft);
    color: var(--accent-text);
    font-size: var(--fs-subhead);
    letter-spacing: var(--track-small);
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
    gap: calc(2 * var(--grid));
    min-height: 60px;
    padding: 0 8px;
    border-radius: var(--radius-pill);
    background: var(--accent-soft);
    color: var(--accent-text);
    font-size: max(var(--fs-action-min), calc(var(--fs-row) * var(--fit, 1)));
    font-weight: 600;
    letter-spacing: var(--track-list);
    line-height: 1.2;
    text-align: center;
    transition: transform var(--dur-fast) var(--ease-out);
  }
  .rating:active {
    transform: scale(0.97);
  }
  /* Both names share one size that fits on one line, down to the standard 17 px of a button (fitText, decision 0048) */
  .rating .swipe-name {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
  }
  /* At the reading floor, borrow room from the two outer insets and the gap between them before wrapping a name.
     Keep the side arrows in place even while the face scrolls (0176, 0318). */
  .ratings:global([data-overfull]) {
    margin-inline: -8px;
    gap: var(--grid);
  }
  .ratings:global([data-overfull]) .rating {
    gap: var(--grid);
    padding: 6px 4px;
  }
  .ratings:global([data-overfull]) .rating :global(svg) {
    width: 18px;
    flex: none;
  }
  .ratings:global([data-overfull]) .rating .swipe-name {
    white-space: normal;
    text-wrap: balance;
  }
  /*
   * The pad (decision 0130): up above, left and right as buttons, down below, centred. Up and down are plain text,
   * up in the accent colour and down quieter, by where they stand and not by what they carry. A name too long for
   * the card's width wraps between words.
   */
  .pad {
    border-top: var(--hairline) solid var(--line);
    display: grid;
    gap: var(--grid);
  }
  .slot {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    font-size: max(var(--fs-action-min), calc(var(--fs-subhead) * var(--fit, 1)));
    text-align: center;
  }
  .slot .swipe-name {
    min-width: 0;
  }
  .slot-down {
    color: var(--ink-2);
  }
  .slot :global(svg) {
    flex: none;
  }
  /* Leave the space so that the two tap targets and their labels stay put. */
  .text-scrolls .slot :global(svg) {
    visibility: hidden;
  }
  /* An empty twin of the arrow on the other side, so the name stands on the card's middle line and up and down line up */
  .slot::after {
    content: '';
    flex: none;
    width: 18px;
  }
  .stage :global(.card-copy) {
    pointer-events: none;
    backface-visibility: hidden;
  }
  .stage :global(.departing) {
    box-shadow:
      0 0 0 var(--hairline) var(--line),
      var(--menu-shadow);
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
    gap: calc(2 * var(--grid));
    font-size: var(--fs-row);
    font-weight: 700;
    color: var(--accent-text);
  }
  .label-armed {
    font-size: var(--fs-footnote);
    letter-spacing: var(--track-small);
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
    max-height: 100%;
    overflow-y: auto;
    overscroll-behavior: contain;
    touch-action: pan-y;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
    justify-items: start;
  }
  .completion {
    display: flex;
    align-items: center;
    gap: 12px;
    color: var(--accent-text);
    font-size: var(--fs-row);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .completion .state-mark {
    width: 36px;
    height: 36px;
    flex: none;
  }
  .state-body {
    margin: 0;
    font-size: var(--fs-row);
    line-height: 1.45;
    color: var(--ink-2);
  }
  /* Today's plan: each answer with its swipe's arrow, in its colour, and its count at the end */
  .answers {
    margin: 4px 0 14px;
  }
  /* The summary at the end of a round spans the state's width, as the buttons under it do */
  .state .answers {
    justify-self: stretch;
    margin: 0;
  }
  /* A flex box gives the label a width, so a long translation at large text gets smaller, then wraps (ButtonLabel) */
  .see-progress {
    justify-self: center;
    display: flex;
    justify-content: center;
    max-width: 100%;
  }
  .answers .row {
    gap: 14px;
    font-size: var(--fs-row);
    color: var(--act-knew);
  }
  .answers .row[data-kind='missed'] {
    color: var(--act-missed);
  }
  .answers .row[data-kind='hide'] {
    color: var(--act-hide);
  }
  /* A long name at large text gets smaller before it breaks ("Retrouvé", fit-text.ts) */
  .answer-name {
    flex: 1;
    min-width: 0;
    color: var(--ink);
  }
  .answer-count {
    color: var(--ink);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .menu .row:disabled {
    color: var(--ink-3);
  }
  /* Above the gesture demonstration's touch catcher (GestureDemo.svelte, z-index 30) */
  .skip-demo {
    position: relative;
    z-index: 32;
  }

  /* Leave room for the next action on short screens, even at the end of a round. */
  @media (max-height: 700px) {
    .player {
      margin-top: calc(5 * var(--grid));
    }
    .foot {
      padding-block: var(--grid);
    }
    .rating {
      min-height: 52px;
    }
    .state {
      gap: var(--grid);
    }
    /* The answer counts are static. Keep full touch targets when the title and date both wrap. */
    .state .row {
      min-height: 0;
      padding-block: var(--grid);
    }
  }
</style>
