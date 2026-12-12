<script lang="ts">
  import type { Outcome } from '@fluent/shared/fsrs-settings';
  import Icon from '../components/Icon.svelte';
  import TopBar from '../components/TopBar.svelte';
  import ProgressRing from '../components/ProgressRing.svelte';
  import AudioRow from '../components/AudioRow.svelte';
  import MiniPlay from '../components/MiniPlay.svelte';
  import Sheet from '../components/Sheet.svelte';
  import { dismissToast, toast } from '../components/Toast.svelte';
  import { app } from '../lib/app.svelte.ts';
  import { player } from '../lib/audio.svelte.ts';
  import { card as cardById } from '../lib/content.ts';
  import { LANGUAGE_NAMES, t, when } from '../lib/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import { study, type Face } from '../lib/study.svelte.ts';
  import { swipe, type SwipeDirection, type SwipeNode } from '../lib/swipe.ts';
  import { highlight, translations } from '../lib/translations.svelte.ts';

  const OUTCOME: Record<Exclude<SwipeDirection, 'down'>, Outcome> = { left: 'effortless', right: 'recalled', up: 'reallyHard' };
  const LABEL: Record<SwipeDirection, () => string> = {
    left: () => t('effortless'),
    right: () => t('recalled'),
    up: () => t('reallyHard'),
    down: () => t('hideCard')
  };

  let cardEl: SwipeNode | undefined = $state();
  let shownId = $state<string | null>(study.currentId);
  let shownFace = $state<Face>(study.face);
  let translationOpen = $state(false);
  let animating = false;
  let lockedUntil = 0;

  let guideOpen = $state(!settings.prefs.swipeGuideSeen);
  let reviewOpen = $state(false);
  let menuOpen = $state(false);
  let hideOpen = $state(false);
  let dontAsk = $state(false);
  let hideResolve: ((ok: boolean) => void) | null = null;

  const current = $derived(shownId ? cardById(shownId) : undefined);
  const meaningText = $derived.by(() => {
    if (!current) return '';
    const lang = settings.prefs.explanations;
    if (lang === 'en' || current.mine) return current.m;
    return translations.get(lang, current.i)?.[0] ?? current.m;
  });
  const parts = $derived(current ? highlight(current.x, current.t) : null);
  const translation = $derived(translationOpen && current && !current.mine ? translations.get(settings.prefs.translateTo, current.i) : null);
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

  // Keep the next two cards' audio ready (spec 9.3), off the critical path.
  $effect(() => {
    void shownId;
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
    if (idle) idle(() => app.prefetch());
    else setTimeout(() => app.prefetch(), 200);
  });

  function allowed(): Record<SwipeDirection, boolean> {
    const active = study.status === 'card' && !!shownId && !hideOpen && !reviewOpen && !menuOpen && !guideOpen;
    const answer = active && shownFace === 'answer';
    return { left: answer, right: answer, up: answer, down: active };
  }

  const needsConfirm = (dir: SwipeDirection) => dir === 'down' && settings.prefs.confirmHide;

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
    animating = true;
    player.stop();
    const ok = dir === 'down' ? await study.hide() : await study.rate(OUTCOME[dir]);
    if (!ok) {
      animating = false;
      toast(t('saveFailed'));
      return false;
    }
    if (dir === 'down' && dontAsk) void settings.set('confirmHide', false);
    return true;
  }

  function flown(dir: SwipeDirection): void {
    shownId = study.currentId;
    shownFace = study.face;
    translationOpen = false;
    animating = false;
    toast(dir === 'down' ? t('cardHidden') : LABEL[dir](), { label: t('undo'), run: undo });
  }

  function reveal(): void {
    if (study.status !== 'card' || shownFace === 'answer') return;
    study.reveal();
    shownFace = 'answer';
    lockedUntil = performance.now() + 200;
  }

  async function undo(): Promise<void> {
    if (animating || !study.canUndo) return;
    const kind = await study.undo();
    if (!kind) return;
    shownId = study.currentId;
    shownFace = study.face;
    cardEl?.animate([{ opacity: 0, transform: 'scale(0.97)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(0.2,0.8,0.2,1)' });
  }

  /** Review menu: the non-gesture equivalent of each swipe, with the same motion and Undo. */
  async function act(dir: SwipeDirection): Promise<void> {
    reviewOpen = false;
    await new Promise((r) => setTimeout(r, 160));
    if (allowed()[dir]) await cardEl?.swipeRun?.(dir);
  }

  function closeGuide(): void {
    guideOpen = false;
    if (!settings.prefs.swipeGuideSeen) void settings.set('swipeGuideSeen', true);
  }

  function onKey(e: KeyboardEvent): void {
    if (e.defaultPrevented || (e.target as HTMLElement).closest('input, textarea, dialog')) return;
    if ((e.key === 'z' || e.key === 'Z') && !e.repeat) {
      e.preventDefault();
      void undo();
      return;
    }
    if (e.repeat || study.status !== 'card') return;
    if ((e.key === ' ' || e.key === 'Enter') && shownFace === 'question') {
      e.preventDefault();
      reveal();
    } else if (shownFace === 'answer' && e.key === '1') void cardEl?.swipeRun?.('up');
    else if (shownFace === 'answer' && e.key === '2') void cardEl?.swipeRun?.('right');
    else if (shownFace === 'answer' && e.key === '3') void cardEl?.swipeRun?.('left');
    else if (e.key === 'h' || e.key === 'H') void cardEl?.swipeRun?.('down');
  }

  const swipeOptions = { allowed, commit, confirm, needsConfirm, flown, lockedUntil: () => lockedUntil };
</script>

<svelte:window onkeydown={onKey} />

<div class="screen study">
  <TopBar>
    {#snippet left()}
      <button class="icon-btn" aria-label={t('library')} onclick={() => router.go('/library')}><Icon name="cards" size={26} /></button>
    {/snippet}
    {#snippet center()}
      <div class="count" role="img" aria-label={t('progressCount', { done: study.progress.done, total: study.progress.total })}>
        <ProgressRing value={ratio} size={26} />
        <span>{study.progress.done} / {study.progress.total}</span>
      </div>
    {/snippet}
    {#snippet right()}
      <button class="icon-btn" aria-label={t('moreActions')} onclick={() => (menuOpen = true)}><Icon name="more" size={26} /></button>
    {/snippet}
  </TopBar>

  <div class="stage">
    <article class="card" bind:this={cardEl} use:swipe={swipeOptions} data-face={shownFace} aria-live="polite">
      <span class="label label-left" aria-hidden="true"><Icon name="check" size={22} stroke={2.4} />{t('effortless')}</span>
      <span class="label label-right" aria-hidden="true"><Icon name="check" size={22} stroke={2.4} />{t('recalled')}</span>
      <span class="label label-up" aria-hidden="true"><Icon name="arrow-up" size={22} stroke={2.4} />{t('reallyHard')}</span>
      <span class="label label-down" aria-hidden="true"><Icon name="eye-off" size={22} stroke={2.2} />{t('hideCard')}</span>

      {#if study.status === 'card' && current}
        <div class="head">
          <h2 class="hero" lang="en">{current.t}</h2>
          <div class="player"><AudioRow cardId={current.i} /></div>
        </div>

        {#if shownFace === 'answer'}
          <div class="body">
            <hr class="divider" />
            {#if meaningText}
              <div class="line reveal-1">
                <p class="meaning" lang={settings.prefs.explanations === 'en' || current.mine ? 'en' : settings.prefs.explanations}>{meaningText}</p>
                <MiniPlay cardId={current.i} slot="meaning" label={t('playMeaning')} />
              </div>
            {/if}
            {#if current.x}
              <div class="line reveal-2">
                <p class="example" lang="en">
                  {#if parts}{parts.before}<strong>{parts.match}</strong>{parts.after}{:else}{current.x}{/if}
                </p>
                <MiniPlay cardId={current.i} slot="example" label={t('playExample')} />
              </div>
            {/if}
            {#if translationOpen}
              <div class="translation">
                <p class="lang">{LANGUAGE_NAMES[settings.prefs.translateTo]}</p>
                {#if translation}
                  {#if settings.prefs.explanations !== settings.prefs.translateTo}<p class="tr">{translation[0]}</p>{/if}
                  <p class="tr muted">{translation[1]}</p>
                {:else}
                  <p class="tr muted">…</p>
                {/if}
              </div>
            {/if}
          </div>
          <div class="actions">
            {#if !current.mine}
              <button class="translate" onclick={() => (translationOpen = !translationOpen)} aria-expanded={translationOpen}>
                <Icon name="translate" size={22} />{translationOpen ? t('hideTranslation') : t('translate')}
              </button>
            {:else}<span></span>{/if}
            <button class="review" onclick={() => (reviewOpen = true)}>{t('review')} <Icon name="more" size={20} /></button>
          </div>
        {:else}
          <div class="question-foot">
            <button class="btn-primary show" onclick={reveal}>{t('showMeaning')}</button>
          </div>
        {/if}
      {:else if study.status === 'wait'}
        <div class="state">
          <h2 class="state-title">{t('waitTitle', { minutes: Math.max(1, Math.ceil(((study.waitUntil ?? Date.now()) - Date.now()) / 60_000)) })}</h2>
          <p class="state-body">{t('waitBody')}</p>
          {#if study.earlyId}<button class="btn-secondary" onclick={() => study.reviewEarly()}>{t('reviewNow')}</button>{/if}
        </div>
      {:else if study.status === 'done'}
        <div class="state">
          <span class="done-mark" aria-hidden="true"><Icon name="check" size={34} stroke={2.4} /></span>
          <h2 class="state-title">{t('allDoneTitle')}</h2>
          <p class="state-body">{study.nextDueAt ? t('allDoneNext', { when: when(study.nextDueAt) }) : t('allDoneTomorrow')}</p>
        </div>
      {:else if study.status === 'empty'}
        <div class="state">
          <h2 class="state-title">{t('nothingTitle')}</h2>
          <p class="state-body">{t('nothingBody')}</p>
        </div>
      {/if}
    </article>
  </div>
</div>

<Sheet open={guideOpen} onclose={closeGuide} label={t('swipeToReview')}>
  <h2 class="sheet-title">{t('swipeToReview')}</h2>
  <ul class="rows guide">
    <li class="row"><span class="arrow"><Icon name="arrow-left" size={26} /></span>{t('effortless')}</li>
    <li class="row"><span class="arrow"><Icon name="arrow-right" size={26} /></span>{t('recalled')}</li>
    <li class="row"><span class="arrow"><Icon name="arrow-up" size={26} /></span>{t('reallyHard')}</li>
    <li class="row"><span class="arrow"><Icon name="arrow-down" size={26} /></span>{t('hideCard')}</li>
  </ul>
  <button class="btn-primary sheet-cta" onclick={closeGuide}>{t('gotIt')}</button>
</Sheet>

<Sheet open={reviewOpen} onclose={() => (reviewOpen = false)} label={t('review')}>
  <h2 class="sheet-title">{t('review')}</h2>
  <ul class="rows guide">
    <li><button class="row" onclick={() => act('left')}><span class="arrow"><Icon name="arrow-left" size={26} /></span>{t('effortless')}<kbd>3</kbd></button></li>
    <li><button class="row" onclick={() => act('right')}><span class="arrow"><Icon name="arrow-right" size={26} /></span>{t('recalled')}<kbd>2</kbd></button></li>
    <li><button class="row" onclick={() => act('up')}><span class="arrow"><Icon name="arrow-up" size={26} /></span>{t('reallyHard')}<kbd>1</kbd></button></li>
    <li><button class="row" onclick={() => act('down')}><span class="arrow"><Icon name="arrow-down" size={26} /></span>{t('hideCard')}</button></li>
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
    <li><button class="row" onclick={() => { menuOpen = false; router.go('/library'); }}><Icon name="cards" />{t('library')}</button></li>
    <li><button class="row" onclick={() => { menuOpen = false; router.go('/progress'); }}><Icon name="chart" />{t('progress')}</button></li>
    <li><button class="row" onclick={() => { menuOpen = false; router.go('/settings'); }}><Icon name="gear" />{t('settings')}</button></li>
    <li><button class="row" onclick={() => { menuOpen = false; guideOpen = true; }}><Icon name="arrow-left" />{t('swipeGuide')}</button></li>
    <li><button class="row" disabled={!study.canUndo} onclick={() => { menuOpen = false; void undo(); }}><Icon name="undo" />{t('undo')}</button></li>
  </ul>
</Sheet>

<style>
  .count {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 19px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--ink);
  }
  .stage {
    position: relative;
    flex: 1;
    min-height: 0;
    margin: 0 var(--inset) calc(var(--inset) + env(safe-area-inset-bottom));
  }
  .card {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    background: var(--surface);
    border-radius: var(--radius-surface);
    overflow: hidden;
    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
    transform-origin: 50% 85%;
    --swipe: 0;
  }
  .head {
    flex: none;
    padding: clamp(40px, 11vh, 118px) var(--pad) 0;
  }
  .head .hero {
    font-size: clamp(42px, 12.5vw, 60px);
  }
  .player {
    margin-top: 30px;
  }
  .body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    touch-action: pan-y;
    padding: 28px var(--pad) 12px;
    mask-image: linear-gradient(to bottom, #000 calc(100% - 22px), transparent);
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
    font-size: var(--t-body);
    line-height: 1.38;
    letter-spacing: -0.005em;
  }
  .example {
    color: var(--ink-2);
  }
  .example strong {
    color: var(--accent-text);
    font-weight: 700;
  }
  .reveal-1,
  .reveal-2 {
    animation: rise var(--dur-slow) var(--ease-out) both;
  }
  .reveal-2 {
    animation-delay: 50ms;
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
    font-size: 16px;
    color: var(--ink-2);
  }
  .translation .tr {
    margin: 0 0 8px;
    font-size: 19px;
    line-height: 1.38;
  }
  .actions {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px var(--pad) 24px;
  }
  .translate {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    min-height: 48px;
    color: var(--accent-text);
    font-size: 19px;
    font-weight: 500;
  }
  .review {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    min-height: 54px;
    padding: 0 20px 0 24px;
    border-radius: 14px;
    background: var(--chip);
    font-size: 19px;
    font-weight: 500;
    transition: transform var(--dur-fast) var(--ease-out);
  }
  .review:active {
    transform: scale(0.96);
  }
  .question-foot {
    margin-top: auto;
    padding: 0 var(--pad) 24px;
  }
  .show {
    min-height: 62px;
    font-size: 21px;
  }

  /* Outcome labels follow --swipe (0..1), written by the gesture engine without re-rendering */
  .label {
    position: absolute;
    z-index: 2;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 19px;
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
  .label-up {
    bottom: 30px;
    left: 0;
    right: 0;
    justify-content: center;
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
  .state-title {
    margin: 0;
    font-size: 36px;
    font-weight: 800;
    letter-spacing: -0.03em;
    line-height: 1.08;
  }
  .state-body {
    margin: 0 0 10px;
    font-size: 19px;
    line-height: 1.4;
    color: var(--ink-2);
  }
  .done-mark {
    display: grid;
    place-items: center;
    width: 64px;
    height: 64px;
    border-radius: 50%;
    background: var(--accent-soft);
    color: var(--accent);
  }

  .sheet-title {
    margin: 0 0 14px;
    font-size: 32px;
    font-weight: 800;
    letter-spacing: -0.03em;
  }
  .sheet-body {
    margin: 0 0 20px;
    font-size: 19px;
    line-height: 1.42;
    color: var(--ink-2);
  }
  .guide .row {
    gap: 26px;
    font-size: 21px;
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
    font-size: 14px;
    color: var(--ink-3);
  }
  @media (pointer: coarse) {
    .guide kbd {
      display: none;
    }
  }
  .menu .row {
    gap: 18px;
    font-size: 19px;
  }
  .menu .row:disabled {
    color: var(--ink-3);
  }
  .sheet-cta {
    margin-top: 26px;
  }
  .sheet-cancel {
    display: block;
    width: 100%;
    margin-top: 8px;
    min-height: 54px;
  }
  .check {
    position: relative;
    display: flex;
    align-items: center;
    gap: 14px;
    font-size: 18px;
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
    transition: background var(--dur-fast), border-color var(--dur-fast);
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
