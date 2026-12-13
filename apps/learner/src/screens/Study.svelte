<script lang="ts">
  import InstallNote from '../components/InstallNote.svelte';
  import Offer from '../components/Offer.svelte';
  import Icon from '../components/Icon.svelte';
  import TopBar from '../components/TopBar.svelte';
  import ProgressRing from '../components/ProgressRing.svelte';
  import AudioRow from '../components/AudioRow.svelte';
  import ExpressionTitle from '../components/ExpressionTitle.svelte';
  import MiniPlay from '../components/MiniPlay.svelte';
  import Sheet, { SHEET_CLOSE_MS } from '../components/Sheet.svelte';
  import SwipeResult from '../components/SwipeResult.svelte';
  import { dismissToast, toast } from '../components/Toast.svelte';
  import type { Outcome } from '@fluent/shared/fsrs-settings';
  import { app } from '../lib/app.svelte.ts';
  import { player } from '../lib/audio.svelte.ts';
  import { card as cardById } from '../lib/content.ts';
  import { LANGUAGE_NAMES, t, when } from '../lib/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings, TIPS_SHOWN, type TwoRatingsNote } from '../lib/settings.svelte.ts';
  import { study, type Face } from '../lib/study.svelte.ts';
  import { swipe, type Exit, type MotionResult, type SwipeNode } from '../lib/swipe.ts';
  import { highlight, meaningOf, translations } from '../lib/translations.svelte.ts';
  import { frameProbe } from '../lib/frames.ts';
  import { whenIdle } from '../lib/idle.ts';
  import { CardTurn, TURN_MS, type TurnStart } from '../lib/card-turn.ts';
  import {
    HIDE_KEY,
    RATING_KEYS,
    RATING_LABELS,
    RATINGS,
    SIDE_ICONS,
    SIDES,
    sideOf,
    type Side
  } from '../lib/gestures.ts';
  import { usage } from '../lib/usage.ts';
  import { homeScreen } from '../lib/home-screen.svelte.ts';
  import { prefersReducedMotion, readPrompts } from '../lib/platform.ts';
  import { reminders } from '../lib/reminders.svelte.ts';
  import { listenAccess, listenPublished, readListenList, type ListenAccess } from '../lib/listen-entry.ts';
  import { shareFluent } from '../lib/share.ts';
  import { declineInvitation, invitationDue, markInvited } from '../lib/share-invitation.ts';
  import { DUR_MS, EASE_OUT } from '../lib/motion.ts';
  import { fitText } from '@fluent/shared/fit-text';

  /** The rating each side carries on the back (Settings › Swipe guide) */
  const layout = $derived(settings.prefs.gestures);
  /** The hints on the card, for a learner's first ratings and after Show tips (decision 0030) */
  const tips = $derived(settings.prefs.tipsLeft > 0);

  let cardEl: SwipeNode | undefined = $state();
  let resultLayer: SwipeResult | undefined = $state();
  let shownId = $state<string | null>(study.currentId);
  let shownFace = $state<Face>(study.face);
  let translationOpen = $state(false);
  let animating = false;
  /**
   * Taps and releases right after the card turns, or comes back with Undo, are ignored: a double tap never becomes a
   * rating, and the second tap of a double tap on Undo never turns over the card it brought back.
   */
  let lockedUntil = 0;
  /** How the next exit was asked for, for usage statistics */
  let via: 'swipe' | 'button' | 'key' = 'swipe';
  let stopProbe: (() => void) | null = null;

  let menuOpen = $state(false);
  /** Whether Listen is open for this learner, read when the menu opens (decision 0050) */
  let listenState = $state<ListenAccess | null>(null);
  const listenShown = listenPublished();
  $effect(() => {
    if (!menuOpen || !listenShown || !app.db) return;
    let current = true;
    void readListenList(app.db, study.states).then((list) => {
      if (current) listenState = listenAccess(list);
    });
    return () => (current = false);
  });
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

  /** The card turns over from front to back (decisions 0021 and 0030); an action that arrives mid-turn lands it. */
  const turn = new CardTurn();

  function reveal(how: 'tap' | 'swipe' | 'button' | 'key', start?: TurnStart): void {
    if (study.status !== 'card' || shownFace === 'answer') return;
    const front = cardEl ? turn.cover(cardEl) : null;
    study.reveal();
    usage.count(`reveal.${how}`);
    shownFace = 'answer';
    lockedUntil = performance.now() + TURN_MS;
    if (front && cardEl) void turn.play(cardEl, front, start);
  }

  function tap(): void {
    if (shownFace === 'question') reveal('tap');
  }

  function turnOver(side: Side, fromDeg: number): void {
    reveal('swipe', { side, fromDeg });
  }

  /** A click from a finger or a mouse right after the card turned, rather than from the keyboard */
  const tooSoon = (e: MouseEvent) => e.detail > 0 && performance.now() < lockedUntil;

  async function commit(exit: Exit): Promise<boolean> {
    animating = true;
    player.stop();
    const ok = exit === 'down' ? await study.hide() : await study.rate(layout[exit]);
    if (!ok) {
      animating = false;
      toast(t('saveFailed'));
      return false;
    }
    if (exit === 'down' && dontAsk) void settings.set('confirmHide', false);
    if (exit !== 'down' && settings.prefs.tipsLeft > 0) void settings.set('tipsLeft', settings.prefs.tipsLeft - 1);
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
    shownId = study.currentId;
    shownFace = study.face;
    translationOpen = false;
    animating = false;
    const result = exit === 'down' ? 'hide' : layout[exit];
    if (settings.prefs.swipeFeedback) resultLayer?.show(exit, result);
    toast(result === 'hide' ? t('cardHidden') : t(RATING_LABELS[result]), { label: t('undo'), run: undo });
  }

  /** Rates the card with a button or a key: the card leaves toward the side that rating lives on */
  function rate(source: 'button' | 'key', outcome: Outcome): void {
    if (!cardEl?.swipeRun || !active() || shownFace !== 'answer') return;
    turn.land();
    via = source;
    void cardEl.swipeRun(sideOf(layout, outcome));
  }

  /** Hide card, on either face: asks first unless the learner chose "Don't ask me again" */
  async function hide(source: 'button' | 'key'): Promise<void> {
    if (!cardEl?.swipeRun || !active()) return;
    turn.land();
    if (settings.prefs.confirmHide) {
      dismissToast();
      dontAsk = false;
      hideOpen = true;
      const ok = await new Promise<boolean>((resolve) => (hideResolve = resolve));
      if (!ok) return;
      // The card leaves once the sheet has gone, so it never departs under a half-closed sheet
      await new Promise((r) => setTimeout(r, prefersReducedMotion() ? 0 : SHEET_CLOSE_MS));
    }
    via = source;
    await cardEl.swipeRun('down');
  }

  function answerHide(ok: boolean): void {
    hideOpen = false;
    hideResolve?.(ok);
    hideResolve = null;
  }

  async function undo(): Promise<void> {
    if (animating || !study.canUndo) return;
    let kind: Awaited<ReturnType<typeof study.undo>>;
    try {
      kind = await study.undo();
    } catch {
      // Still in the Undo history: offer it again.
      toast(t('undoFailed'), { label: t('undo'), run: () => void undo() });
      return;
    }
    if (!kind) return;
    // Whichever way Undo came (toast, Z, More actions), the toast for the action it took back goes with it.
    dismissToast();
    shownId = study.currentId;
    shownFace = study.face;
    lockedUntil = performance.now() + TURN_MS;
    const still = prefersReducedMotion();
    cardEl?.animate(
      still
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [
            { opacity: 0, transform: 'scale(0.97)' },
            { opacity: 1, transform: 'none' }
          ],
      { duration: still ? 120 : DUR_MS, easing: EASE_OUT }
    );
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
    if (activation && shownFace === 'question') {
      e.preventDefault();
      reveal('key');
      return;
    }
    const key = e.key.toUpperCase();
    if (key === HIDE_KEY) return void hide('key');
    const outcome = RATINGS.find((r) => RATING_KEYS[r] === key);
    if (outcome) rate('key', outcome);
  }

  // After a finished session, the All done card makes at most one offer in a visit: a weekly reminder, once per phone
  // (decision 0024); otherwise, once per phone and right after a strong day, an invitation to share Fluent (decision
  // 0044), which never shows beside the Add to Home Screen note.
  let offer = $state<'reminders' | 'share' | null>(null);
  let offerAnswered = $state(false);
  let turningOn = $state(false);
  /** A card was on screen during this visit, so All done means the learner has just finished */
  let finishedHere = false;
  /** The invitation was considered for this All done; it is considered again only after another card */
  let invitationChecked = false;
  $effect(() => {
    if (study.status !== 'card') return;
    finishedHere = true;
    invitationChecked = false;
  });
  $effect(() => {
    if (study.status !== 'done' || study.progress.total === 0 || offer) return;
    if (reminders.choice === 'off' && !readPrompts().remindersAsked && reminders.askable) {
      void reminders.prepare().then((ready) => {
        if (!ready || study.status !== 'done' || offer) return;
        offer = 'reminders';
        usage.count('reminders.asked');
      });
      return;
    }
    const db = app.db;
    if (!db || invitationChecked) return;
    invitationChecked = true;
    void invitationDue(db, { finishedHere, otherOffer: homeScreen.noteVisible }).then((due) => {
      if (!due || study.status !== 'done' || offer) return;
      offer = 'share';
      markInvited();
    });
  });

  async function remindWeekly(): Promise<void> {
    turningOn = true;
    const result = await reminders.turnOn('weekly');
    turningOn = false;
    if (result === 'failed') return toast(t('remindersFailed'));
    offerAnswered = true;
    toast(result === 'on' ? t('remindersOnToast') : t('remindersDenied'));
  }

  function noReminder(): void {
    reminders.notNow();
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
    face: () => shownFace,
    active,
    tap,
    turn: turnOver,
    commit,
    flown,
    lockedUntil: () => lockedUntil,
    motionStart,
    motionEnd
  };
</script>

<svelte:window onkeydown={onKey} />

<!-- A rating's name with the arrow of its swipe on the outer side, on its button and on its swipe label -->
{#snippet sideRating(side: Side, stroke: number)}
  {#if side === 'left'}<Icon name={SIDE_ICONS[side]} size={22} {stroke} />{/if}
  <span class="rating-name">{t(RATING_LABELS[layout[side]])}</span>
  {#if side === 'right'}<Icon name={SIDE_ICONS[side]} size={22} {stroke} />{/if}
{/snippet}

<div class="screen study">
  <TopBar>
    {#snippet left()}
      <button class="icon-btn" aria-label={t('library')} onclick={() => router.go('/library')}>
        <Icon name="cards" size={26} />
      </button>
    {/snippet}
    {#snippet center()}
      <div
        class="count"
        role="img"
        aria-label={t('progressCount', { done: study.progress.done, total: study.progress.total })}
      >
        <ProgressRing value={ratio} size={26} />
        <span>{study.progress.done} / {study.progress.total}</span>
      </div>
    {/snippet}
    {#snippet right()}
      <button class="icon-btn" aria-label={t('moreActions')} onclick={() => (menuOpen = true)}>
        <Icon name="more" size={26} />
      </button>
    {/snippet}
  </TopBar>

  <div class="stage" class:with-note={homeScreen.noteVisible}>
    <article class="card" bind:this={cardEl} use:swipe={swipeOptions} data-face={shownFace} aria-live="polite">
      {#each SIDES as side (side)}
        <span class="label label-{side}" aria-hidden="true">
          <span class="label-name">{@render sideRating(side, 2.4)}</span>
          <span class="label-armed">{t('releaseToRate')}</span>
        </span>
      {/each}

      {#if study.status === 'card' && current}
        <!-- Heading and answer scroll together when they need more room than the card has; the buttons stay pinned. -->
        <div class="reading" class:scrolls={readingScrolls} bind:this={readingEl}>
          <div class="reading-inner">
            <div class="head">
              <ExpressionTitle text={current.t} />
              <div class="player"><AudioRow cardId={current.i} /></div>
            </div>

            {#if shownFace === 'answer'}
              <div class="body">
                <hr class="divider" />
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
        <div class="foot">
          {#if shownFace === 'answer'}
            {#if tips}<p class="tip">{t('rememberedIt')}</p>{/if}
            <div
              class="ratings"
              use:fitText={{
                min: 0.8,
                parts: '.rating-name',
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
                  {@render sideRating(side, 2.2)}
                </button>
              {/each}
            </div>
          {:else}
            {#if tips}<p class="tip">{t('checkHint')}</p>{/if}
            <button class="btn-primary show" onclick={() => reveal('button')}>{t('showMeaning')}</button>
          {/if}
          <button class="hide" aria-keyshortcuts={HIDE_KEY} onclick={() => void hide('button')}>
            <Icon name="eye-off" size={22} />{t('hideCard')}
          </button>
        </div>
      {:else if study.status === 'wait'}
        <div class="state">
          <h2 class="state-title">
            {t('waitTitle', {
              minutes: Math.max(1, Math.ceil(((study.waitUntil ?? Date.now()) - Date.now()) / 60_000))
            })}
          </h2>
          <p class="state-body">{t('waitBody')}</p>
          {#if study.earlyId}<button class="btn-secondary" onclick={() => study.reviewEarly()}>
              {t('reviewNow')}
            </button>{/if}
        </div>
      {:else if study.status === 'done'}
        <div class="state">
          <span class="state-mark" aria-hidden="true"><Icon name="check" size={34} stroke={2.4} /></span>
          <h2 class="state-title">{t('allDoneTitle')}</h2>
          <p class="state-body">
            {study.nextDueAt ? t('allDoneNext', { when: when(study.nextDueAt) }) : t('allDoneTomorrow')}
          </p>
          {#if offer === 'reminders' && !offerAnswered}
            <Offer
              icon="bell"
              title={t('reminderOfferTitle')}
              body={t('reminderOfferBody')}
              action={t('remindWeekly')}
              busy={turningOn}
              onaction={remindWeekly}
              onnotnow={noReminder}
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
  <InstallNote />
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

<Sheet open={menuOpen} onclose={() => (menuOpen = false)} label={t('moreActions')}>
  <ul class="rows menu">
    <li>
      <button
        class="row"
        onclick={() => {
          menuOpen = false;
          router.go('/library');
        }}
      >
        <Icon name="cards" />{t('library')}
      </button>
    </li>
    {#if listenShown}
      <li>
        <!-- Locked, it stays focusable so its explanation can be read; it does nothing until open. -->
        <button
          class="row"
          aria-disabled={!listenState?.open}
          onclick={() => {
            if (!listenState?.open) return;
            menuOpen = false;
            router.go('/listen');
          }}
        >
          <Icon name="headphones" /><span class="grow">
            <span class="title">{t('listen')}</span>
            {#if listenState && !listenState.open}<span class="locked">
                {t('listenLockedRow', { n: listenState.have })}
              </span>{/if}
          </span>
        </button>
      </li>
    {/if}
    <li>
      <button
        class="row"
        onclick={() => {
          menuOpen = false;
          router.go('/progress');
        }}
      >
        <Icon name="chart" />{t('progress')}
      </button>
    </li>
    <li>
      <button
        class="row"
        onclick={() => {
          menuOpen = false;
          router.go('/settings');
        }}
      >
        <Icon name="gear" />{t('settings')}
      </button>
    </li>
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
  .stage {
    position: relative;
    flex: 1;
    min-height: 0;
    margin: 0 var(--inset) calc(var(--inset) + env(safe-area-inset-bottom));
  }
  .stage.with-note {
    margin-bottom: 12px;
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
    /* Sideways drags are the card's; up and down scroll the answer (decision 0030: no vertical gestures) */
    touch-action: pan-y;
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
    transform-origin: 50% 85%;
    --swipe: 0;
  }
  .reading {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    /* A scroll container decides touches on its own text, so it gives sideways drags to the card here too */
    touch-action: pan-y;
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
  .head {
    flex: none;
    padding: clamp(36px, 13.6vh, 124px) var(--pad) 0;
  }
  .player {
    margin-top: 32px;
  }
  .body {
    flex: 1;
    /* Clears the fade at the bottom of a scrolling reading area, so the last line is never under it */
    padding: 28px var(--pad) 28px;
  }
  .body .divider {
    margin-bottom: 26px;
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
  .tip {
    margin: 0 0 2px;
    text-align: center;
    font-size: var(--fs-subhead);
    font-weight: 500;
    color: var(--ink-2);
    animation: rise var(--dur) var(--ease-out) both;
  }
  .show {
    min-height: 64px;
    font-size: var(--fs-reading);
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
  .rating .rating-name {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
  }
  /* Below the smallest size, on the narrowest phones, the arrows give way and a name may wrap */
  .ratings:global([data-overfull]) .rating :global(svg) {
    display: none;
  }
  .ratings:global([data-overfull]) .rating .rating-name {
    white-space: normal;
    text-wrap: balance;
  }
  .hide {
    justify-self: center;
    display: inline-flex;
    align-items: center;
    gap: 10px;
    min-height: var(--tap);
    padding: 0 12px;
    color: var(--ink-2);
    font-size: var(--fs-subhead);
    font-weight: 500;
  }
  .stage :global(.front-copy) {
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
      padding-top: 20px;
    }
    .body .divider {
      margin-bottom: 20px;
    }
    .line {
      margin-bottom: 16px;
    }
    .foot {
      gap: 6px;
      padding-bottom: 4px;
    }
    .show,
    .rating {
      min-height: 56px;
    }
  }

  /*
   * The rating a drag on the back is heading for, in the corner the card leaves from, with "Release to rate" once
   * the drag has gone far enough. Both follow --swipe and data-armed, written by the gesture engine without
   * re-rendering.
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
  .card:global([data-swipe='right']) .label-right {
    opacity: var(--swipe);
  }
  .card:global([data-armed='true']) .label-armed {
    opacity: 1;
  }

  .state {
    margin: auto 0;
    padding: 0 var(--pad);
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
  .menu .row:disabled,
  .menu .row[aria-disabled='true'] {
    color: var(--ink-3);
  }
  .menu .title {
    display: block;
  }
  .menu .locked {
    display: block;
    margin-top: 2px;
    font-size: var(--fs-subhead);
    line-height: 1.35;
    color: var(--ink-2);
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
