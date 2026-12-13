<script lang="ts">
  import GestureGuide from '../components/GestureGuide.svelte';
  import InstallNote from '../components/InstallNote.svelte';
  import Offer from '../components/Offer.svelte';
  import Icon from '../components/Icon.svelte';
  import TopBar from '../components/TopBar.svelte';
  import ProgressRing from '../components/ProgressRing.svelte';
  import AudioRow from '../components/AudioRow.svelte';
  import MiniPlay from '../components/MiniPlay.svelte';
  import Sheet, { SHEET_CLOSE_MS } from '../components/Sheet.svelte';
  import SwipeResult from '../components/SwipeResult.svelte';
  import { dismissToast, toast } from '../components/Toast.svelte';
  import { app } from '../lib/app.svelte.ts';
  import { player } from '../lib/audio.svelte.ts';
  import { card as cardById } from '../lib/content.ts';
  import { LANGUAGE_NAMES, t, when } from '../lib/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import { study, type Face } from '../lib/study.svelte.ts';
  import { swipe, type SwipeDirection, type SwipeNode } from '../lib/swipe.ts';
  import { highlight, meaningOf, translations } from '../lib/translations.svelte.ts';
  import { frameProbe } from '../lib/frames.ts';
  import { whenIdle } from '../lib/idle.ts';
  import {
    ACTION_KEYS,
    ACTION_LABELS,
    ACTIONS,
    DIRECTION_ICONS,
    DIRECTIONS,
    directionOf,
    dragIcon,
    guideReplay,
    type GestureAction
  } from '../lib/gestures.ts';
  import { usage } from '../lib/usage.ts';
  import { homeScreen } from '../lib/home-screen.svelte.ts';
  import { readPrompts } from '../lib/platform.ts';
  import { reminders } from '../lib/reminders.svelte.ts';
  import { listenAccess, listenPublished, readListenList, type ListenAccess } from '../lib/listen-entry.ts';
  import { shareFluent } from '../lib/share.ts';
  import { declineInvitation, invitationDue, markInvited } from '../lib/share-invitation.ts';

  /** The learner's swipe layout (Settings › Swipe guide) */
  const layout = $derived(settings.prefs.gestures);

  let cardEl: SwipeNode | undefined = $state();
  let resultLayer: SwipeResult | undefined = $state();
  let shownId = $state<string | null>(study.currentId);
  let shownFace = $state<Face>(study.face);
  let translationOpen = $state(false);
  let animating = false;
  let lockedUntil = 0;
  /** How the next commit was asked for, for usage statistics */
  let via: 'swipe' | 'menu' | 'key' = 'swipe';
  let stopProbe: (() => void) | null = null;

  let guideOpen = $state(false);
  let reviewOpen = $state(false);
  let menuOpen = $state(false);
  /** Whether Listen is open for this learner, read when the menu opens (decision 0046) */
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
  /** The heading and answer need more room than the card has, so they scroll (and vertical drags there scroll) */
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
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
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

  // The gesture guide opens over the first study card a learner ever sees, and when Settings asks for a replay.
  $effect(() => {
    if (study.status !== 'card' || guideOpen) return;
    if (guideReplay.pending) {
      guideReplay.pending = false;
      openGuide(true);
    } else if (!settings.prefs.swipeGuideSeen) openGuide();
  });

  const active = () => study.status === 'card' && !!shownId && !hideOpen && !reviewOpen && !menuOpen && !guideOpen;

  /** Ratings need the answer face; Hide works on either face, whichever direction carries it. */
  function permitted(action: GestureAction): boolean {
    return active() && (action === 'hide' || shownFace === 'answer');
  }

  /** On the question face a rating swipe pulls the card a little and springs back, so it never looks frozen. */
  function resists(): Record<SwipeDirection, boolean> {
    const waiting = active() && shownFace === 'question';
    return { left: waiting, right: waiting, up: waiting, down: waiting };
  }

  let showButton: HTMLButtonElement | undefined = $state();

  /** A rating swipe before the card is turned: Show meaning gives a small bounce to say it comes first. */
  function refused(): void {
    usage.count('swipe.beforeReveal');
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    showButton?.animate(
      [
        { transform: 'scale(1)' },
        { transform: 'scale(1.05)', offset: 0.35 },
        { transform: 'scale(0.98)', offset: 0.7 },
        { transform: 'scale(1)' }
      ],
      { duration: 420, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
    );
  }

  function allowed(): Record<SwipeDirection, boolean> {
    return {
      left: permitted(layout.left),
      right: permitted(layout.right),
      up: permitted(layout.up),
      down: permitted(layout.down)
    };
  }

  const needsConfirm = (dir: SwipeDirection) => layout[dir] === 'hide' && settings.prefs.confirmHide;

  function confirm(dir: SwipeDirection): Promise<boolean> {
    if (!needsConfirm(dir)) return Promise.resolve(true);
    dismissToast();
    dontAsk = false;
    hideOpen = true;
    return new Promise((resolve) => (hideResolve = resolve));
  }

  function answerHide(ok: boolean): void {
    hideOpen = false;
    hideResolve?.(ok);
    hideResolve = null;
  }

  async function commit(dir: SwipeDirection): Promise<boolean> {
    const action = layout[dir];
    animating = true;
    player.stop();
    const ok = action === 'hide' ? await study.hide() : await study.rate(action);
    if (!ok) {
      animating = false;
      toast(t('saveFailed'));
      return false;
    }
    if (action === 'hide' && dontAsk) void settings.set('confirmHide', false);
    usage.count(`via.${via}`);
    if (via === 'swipe') usage.count(`swipe.${dir}`);
    return true;
  }

  function motionStart(): void {
    landTurn();
    stopProbe = frameProbe('swipe');
  }

  function motionEnd(result: 'committed' | 'returned' | 'declined'): void {
    stopProbe?.();
    stopProbe = null;
    if (result === 'returned') usage.count('swipe.cancelled');
    via = 'swipe';
  }

  /** Performs an action without a gesture, with the same motion and Undo, remembering how it was asked for. */
  function runAs(source: 'menu' | 'key', action: GestureAction): void {
    if (!cardEl?.swipeRun || !permitted(action)) return;
    landTurn();
    via = source;
    void cardEl.swipeRun(directionOf(layout, action));
  }

  function flown(dir: SwipeDirection): void {
    shownId = study.currentId;
    shownFace = study.face;
    translationOpen = false;
    animating = false;
    const action = layout[dir];
    if (settings.prefs.swipeFeedback) resultLayer?.show(dir, action);
    toast(action === 'hide' ? t('cardHidden') : t(ACTION_LABELS[action]), { label: t('undo'), run: undo });
  }

  /** The turn of the card from front to back: the front folds away, then the back unfolds (decision 0021). */
  const TURN_MS = 380;
  let turning: Animation[] = [];

  function reveal(): void {
    if (study.status !== 'card' || shownFace === 'answer') return;
    const front = frontCopy();
    study.reveal();
    shownFace = 'answer';
    lockedUntil = performance.now() + 200;
    if (front) void turn(front);
  }

  /** A still copy of the front, laid over the card, so the back can render at once underneath */
  function frontCopy(): HTMLElement | null {
    if (!cardEl) return null;
    const copy = document.createElement('div');
    copy.className = cardEl.className;
    copy.classList.add('front-copy');
    copy.setAttribute('aria-hidden', 'true');
    copy.inert = true;
    for (const child of cardEl.children) copy.append(child.cloneNode(true));
    for (const el of copy.querySelectorAll('[class]')) el.classList.remove('show');
    cardEl.after(copy);
    return copy;
  }

  async function turn(front: HTMLElement): Promise<void> {
    try {
      if (!cardEl || matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const fade = front.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' });
        turning = [fade];
        await fade.finished;
        return;
      }
      const half = TURN_MS / 2;
      const away = front.animate(
        [{ transform: 'perspective(1400px) rotateY(0deg)' }, { transform: 'perspective(1400px) rotateY(90deg)' }],
        { duration: half, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' }
      );
      const back = cardEl.animate(
        [{ transform: 'perspective(1400px) rotateY(-90deg)' }, { transform: 'perspective(1400px) rotateY(0deg)' }],
        { duration: half, delay: half, easing: 'cubic-bezier(0, 0, 0.2, 1)', fill: 'backwards' }
      );
      turning = [away, back];
      await Promise.all([away.finished, back.finished]);
    } catch {
      // Cancelled by a rating that came first; the card is already on its back.
    } finally {
      front.remove();
      turning = [];
    }
  }

  /** A rating that arrives mid-turn lands the turn first, so the card never flies out edge-on. */
  function landTurn(): void {
    for (const a of turning) a.finish();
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
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    cardEl?.animate(
      still
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [
            { opacity: 0, transform: 'scale(0.97)' },
            { opacity: 1, transform: 'none' }
          ],
      { duration: still ? 120 : 220, easing: 'cubic-bezier(0.2,0.8,0.2,1)' }
    );
  }

  /** Review sheet: the non-gesture equivalent of each swipe. */
  async function act(action: GestureAction): Promise<void> {
    reviewOpen = false;
    // The card moves once the sheet has left, so it never departs under a half-closed sheet
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    await new Promise((r) => setTimeout(r, still ? 0 : SHEET_CLOSE_MS));
    runAs('menu', action);
  }

  function openGuide(replay = false): void {
    dismissToast();
    guideOpen = true;
    usage.count(replay ? 'guide.replayed' : 'guide.shown');
  }

  function closeGuide(): void {
    guideOpen = false;
    usage.count('guide.dismissed');
    if (!settings.prefs.swipeGuideSeen) void settings.set('swipeGuideSeen', true);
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
    if ((e.key === ' ' || e.key === 'Enter') && shownFace === 'question') {
      e.preventDefault();
      reveal();
      return;
    }
    const action = ACTIONS.find((a) => ACTION_KEYS[a] === e.key.toUpperCase());
    if (action) runAs('key', action);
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
    allowed,
    resists,
    refused,
    commit,
    confirm,
    needsConfirm,
    flown,
    lockedUntil: () => lockedUntil,
    motionStart,
    motionEnd
  };
</script>

<svelte:window onkeydown={onKey} />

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
    <article
      class="card"
      class:guiding={guideOpen}
      bind:this={cardEl}
      use:swipe={swipeOptions}
      data-face={shownFace}
      aria-live="polite"
    >
      {#each DIRECTIONS as dir (dir)}
        <span class="label label-{dir}" aria-hidden="true">
          <Icon name={dragIcon(dir, layout[dir])} size={22} stroke={2.4} />{t(ACTION_LABELS[layout[dir]])}
        </span>
      {/each}

      {#if study.status === 'card' && current}
        <!-- Heading and answer scroll together when they need more room than the card has; actions stay pinned. -->
        <div class="reading" class:scrolls={readingScrolls} bind:this={readingEl}>
          <div class="reading-inner">
            <div class="head">
              <h2 class="hero" lang="en">{current.t}</h2>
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
        {#if shownFace === 'answer'}
          <div class="actions">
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
            {:else}<span></span>{/if}
            <button
              class="review"
              onclick={() => {
                reviewOpen = true;
                usage.count('study.reviewMenu');
              }}
            >
              {t('review')}
              <Icon name="more" size={20} />
            </button>
          </div>
        {:else}
          <div class="question-foot">
            <button class="btn-primary show" bind:this={showButton} onclick={reveal}>
              {t('showMeaning')}
            </button>
          </div>
        {/if}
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

{#if guideOpen}<GestureGuide {layout} card={cardEl} onclose={closeGuide} />{/if}

<Sheet open={reviewOpen} onclose={() => (reviewOpen = false)} label={t('review')}>
  <h2 class="sheet-title">{t('review')}</h2>
  <ul class="rows guide">
    {#each ACTIONS as action (action)}
      <li>
        <button class="row" onclick={() => act(action)}>
          <span class="arrow"><Icon name={DIRECTION_ICONS[directionOf(layout, action)]} size={26} /></span>{t(
            ACTION_LABELS[action]
          )}<kbd>{ACTION_KEYS[action]}</kbd>
        </button>
      </li>
    {/each}
  </ul>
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
      <button
        class="row"
        onclick={() => {
          menuOpen = false;
          openGuide(true);
        }}
      >
        <Icon name="arrow-left" />{t('swipeGuide')}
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
    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
    transform-origin: 50% 85%;
    --swipe: 0;
  }
  .reading {
    flex: 1;
    min-height: 0;
    overflow: hidden;
    overscroll-behavior: contain;
  }
  /* Only a reading area that overflows takes vertical drags for scrolling; otherwise they stay swipes. */
  .reading.scrolls {
    overflow-y: auto;
    touch-action: pan-y;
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
  .head .hero {
    font-size: var(--fs-display);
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
    padding-top: 4px;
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
  .actions {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 12px;
    padding: 10px var(--pad) 24px;
  }
  .translate {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    min-height: 48px;
    color: var(--accent-text);
    font-size: var(--fs-row);
    font-weight: 560;
  }
  .review {
    /* With large text, Review moves under Translate and stays on the right */
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    gap: 10px;
    min-height: 50px;
    padding: 0 18px 0 22px;
    border-radius: var(--radius-control);
    background: var(--chip);
    font-size: var(--fs-row);
    font-weight: 600;
    transition: transform var(--dur-fast) var(--ease-out);
  }
  .review:active {
    transform: scale(0.96);
  }
  .question-foot {
    flex: none;
    padding: 0 var(--pad) 24px;
  }
  .stage :global(.front-copy) {
    pointer-events: none;
    backface-visibility: hidden;
  }
  .show {
    min-height: 64px;
    font-size: var(--fs-reading);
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
    .actions {
      padding-bottom: 16px;
    }
    .question-foot {
      padding-bottom: 16px;
    }
    .show {
      min-height: 56px;
    }
  }

  /* While the gesture guide is open its arrows own the card, so the content steps back. */
  /* The outcome labels are left out: they follow the finger directly, with no easing to lag behind it. */
  .card > :global(:not(.label)) {
    transition: opacity 240ms ease;
  }
  @media (prefers-reduced-motion: reduce) {
    .card > :global(:not(.label)) {
      transition: none;
    }
  }
  .card.guiding > :global(:not(.label)) {
    opacity: 0.05;
  }

  /* Outcome labels follow --swipe (0..1), written by the gesture engine without re-rendering */
  .label {
    position: absolute;
    z-index: 2;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: var(--fs-row);
    font-weight: 600;
    color: var(--accent-text);
    opacity: 0;
    pointer-events: none;
  }
  .label-left {
    top: 26px;
    right: 26px;
  }
  .label-right {
    top: 26px;
    left: 26px;
  }
  /* Covers Translate and Review while it shows, so the two never read as one line */
  .label-up {
    bottom: 0;
    left: 0;
    right: 0;
    justify-content: center;
    padding: 24px 0 30px;
    background: var(--surface);
  }
  .label-down {
    top: 26px;
    left: 0;
    right: 0;
    justify-content: center;
  }
  .card:global([data-swipe='left']) .label-left,
  .card:global([data-swipe='right']) .label-right,
  .card:global([data-swipe='up']) .label-up,
  .card:global([data-swipe='down']) .label-down {
    opacity: var(--swipe);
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

  .guide .row {
    gap: 26px;
    font-size: var(--fs-reading);
    min-height: 66px;
  }
  .guide .arrow {
    display: grid;
    place-items: center;
    width: 40px;
    color: var(--accent);
  }
  .guide kbd {
    margin-left: auto;
    font: inherit;
    font-size: var(--fs-caption);
    color: var(--ink-2);
  }
  @media (pointer: coarse) {
    .guide kbd {
      display: none;
    }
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
    min-height: 44px;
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
