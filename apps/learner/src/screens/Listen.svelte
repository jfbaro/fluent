<script lang="ts">
  /**
   * Listen's first screen (decisions 0050, 0051 and 0071): the learner's playlist, how long a pass lasts and the three
   * choices, or why it cannot play yet. It prepares the first expression while it is open, so Play starts at once;
   * Resume picks up the pass where it stopped, and Start from the beginning starts a new pass.
   */
  import ButtonLabel from '../components/ButtonLabel.svelte';
  import Icon from '../components/Icon.svelte';
  import ListenChoices from '../components/ListenChoices.svelte';
  import ProgressRing from '../components/ProgressRing.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { app } from '../lib/app.svelte.ts';
  import { languageName, t } from '../lib/i18n.svelte.ts';
  import { listenAccess, readListenList } from '../lib/listen-entry.ts';
  import { ListenProblem, type ProblemKind } from '../lib/listen-media.ts';
  import { passOrder, type PassOrder } from '../lib/listen-pass.ts';
  import { listen, type ListenPlan } from '../lib/listen-player.svelte.ts';
  import { UNLOCK_CARDS } from '../lib/listen-selection.ts';
  import type { Opening } from '../lib/listen-script.ts';
  import { overflows } from '../lib/overflow.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import { study } from '../lib/study.svelte.ts';
  import { joinMeta } from '@fluent/shared/typeset';
  import { usage } from '../lib/usage.ts';
  import type { ListenLocale } from '@fluent/shared/release';
  import { untrack } from 'svelte';

  type View =
    | { kind: 'loading' }
    | { kind: 'locked'; have: number }
    | { kind: 'empty' }
    | { kind: 'problem'; problem: ProblemKind; language: ListenLocale | null }
    | { kind: 'ready'; ids: string[]; plan: ListenPlan; order: PassOrder };

  let view = $state<View>({ kind: 'loading' });
  /** The last start, for Try again */
  let attempt: { order: PassOrder; opening: Opening } | null = null;

  function problemOf(err: unknown): View {
    const p = err instanceof ListenProblem ? err : null;
    return { kind: 'problem', problem: p?.kind ?? 'failed', language: p?.language ?? null };
  }

  /** A new pass opens with the welcome; a pass that has played some picks up where it stopped */
  const openingOf = (order: PassOrder): Opening => (order.fresh ? 'welcome' : 'resume.session');

  /** The playlist of now, hardest first: what a pass plays, and what the next pass will */
  async function ranked(): Promise<string[]> {
    const db = app.db;
    return db ? (await readListenList(db, study.states)).map((d) => d.cardId) : [];
  }

  async function load(): Promise<void> {
    const db = app.db;
    if (!db) return;
    try {
      const list = await readListenList(db, study.states);
      const access = listenAccess(list);
      if (!access.open) {
        view = { kind: 'locked', have: access.have };
        usage.listen('locked');
        return;
      }
      const ids = list.map((d) => d.cardId);
      if (!ids.length) {
        view = { kind: 'empty' };
        return;
      }
      const plan = await listen.plan(ids);
      const order = passOrder(plan.cards, await listen.savedPlace());
      view = { kind: 'ready', ids, plan, order };
      listen.preload(order, openingOf(order));
    } catch (err) {
      view = problemOf(err);
    }
  }

  $effect(() => void load());

  // The length depends on the choices: recount it when they change (and only then, not when the view does).
  $effect(() => {
    void settings.prefs.listenThink;
    void settings.prefs.listenSpeed;
    void settings.prefs.listenGuidance;
    const v = untrack(() => view);
    if (v.kind !== 'ready') return;
    void listen.plan(v.ids).then(
      (plan) => {
        if (view === v) view = { ...v, plan };
      },
      () => undefined
    );
  });

  /** Call from the tap: the phone lets the pass play once its first expression is ready */
  async function begin(order: PassOrder, opening: Opening) {
    listen.unlock();
    attempt = { order, opening };
    if (await listen.start(order, opening, ranked)) router.go('/listen/player');
  }

  function retry() {
    if (!attempt) return void load();
    const { order, opening } = attempt;
    // A saved place that failed to start says, once ready, that it picks up again.
    void begin(order, opening === 'resume.session' ? 'resume.retry' : opening);
  }

  function play(order: PassOrder) {
    if (listen.resumable) {
      void listen.play();
      router.go('/listen/player');
    } else void begin(order, openingOf(order));
  }

  function fromBeginning(plan: ListenPlan) {
    void listen.forgetPlace();
    void begin(passOrder(plan.cards, null), 'resume.restart');
  }

  const length = (plan: ListenPlan) => {
    const minutes = Math.round(plan.seconds / 60);
    return joinMeta([
      plan.cards.length === 1 ? t('oneExpression') : t('manyExpressions', { n: plan.cards.length }),
      plan.seconds < 60
        ? t('underAMinute')
        : minutes < 60
          ? t('aboutMinutes', { n: minutes })
          : minutes % 60 === 0
            ? t('aboutHours', { h: minutes / 60 })
            : t('aboutHoursMinutes', { h: Math.floor(minutes / 60), m: minutes % 60 })
    ]);
  };

  /** The surface's text runs past its bottom edge, under the buttons: it fades there */
  let cut = $state(false);
  const fade = (more: boolean) => (cut = more);

  const resumeAt = $derived(
    listen.resumable
      ? { i: Math.max(1, listen.track + 1), n: listen.list.length }
      : view.kind === 'ready' && !view.order.fresh
        ? { i: view.order.from + 1, n: view.order.cards.length }
        : null
  );

  const problemText = (kind: ProblemKind, language: ListenLocale | null) =>
    kind === 'missing'
      ? t('audioMissing', { language: languageName(language ?? 'en') })
      : kind === 'offline'
        ? t('audioOffline')
        : kind === 'invalid'
          ? t('audioInvalid')
          : kind === 'storage'
            ? t('audioStorage')
            : t('listFailed');

  const starting = $derived(listen.stage === 'starting');
  const failed = $derived(listen.stage === 'problem' && listen.problem ? listen.problem : null);
</script>

{#snippet backToStudy()}
  <button class="btn-secondary" onclick={() => router.back()}>{t('backToStudy')}</button>
{/snippet}

<div class="screen">
  <TopBar title={t('listen')}>
    {#snippet left()}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back()}>
        <Icon name="back" size={28} />
      </button>{/snippet}
  </TopBar>
  <div class="surface">
    {#if failed || view.kind === 'problem'}
      {@const p = failed
        ? { problem: failed.kind, language: failed.language }
        : (view as { problem: ProblemKind; language: ListenLocale | null })}
      <div class="scroll state" class:fade-end={cut} use:overflows={fade}>
        <h2 class="state-title">{t('yourListeningList')}</h2>
        <p class="body" role="alert">{problemText(p.problem, p.language)}</p>
        {#if p.problem === 'missing'}<p class="body muted">{t('audioMissingHint')}</p>{/if}
      </div>
      <div class="foot">
        {#if p.problem !== 'missing'}
          <button class="btn-primary" onclick={retry}>{t('tryAgain')}</button>
        {/if}
        {@render backToStudy()}
      </div>
    {:else if view.kind === 'locked'}
      <div class="scroll state" class:fade-end={cut} use:overflows={fade}>
        <span class="state-mark" aria-hidden="true"><Icon name="headphones" size={34} /></span>
        <h2 class="state-title">{t('yourListeningList')}</h2>
        <p class="body">{t('listenLockedBody', { label: t('missedIt') })}</p>
        <p class="count">
          <ProgressRing value={view.have / UNLOCK_CARDS} size={26} />
          <span>{t('listenLockedProgress', { n: view.have })}</span>
        </p>
      </div>
      <div class="foot">{@render backToStudy()}</div>
    {:else if view.kind === 'ready' || view.kind === 'empty'}
      <div class="scroll" class:fade-end={cut} use:overflows={fade}>
        {#if view.kind === 'ready'}
          <p class="meta"><Icon name="headphones" size={26} />{length(view.plan)}</p>
          <h2 class="state-title">{t('yourListeningList')}</h2>
          <p class="lead">{view.plan.cards.length === 1 ? t('listenSingle') : t('listenReady')}</p>
          {#if view.plan.leftOut === 1}<p class="fact">{t('listenLeftOutOne')}</p>
          {:else if view.plan.leftOut > 1}<p class="fact">{t('listenLeftOutMany', { n: view.plan.leftOut })}</p>{/if}
        {:else}
          <h2 class="state-title">{t('yourListeningList')}</h2>
          <p class="lead">{t('noRecentMisses')}</p>
        {/if}
        {#if resumeAt}<p class="paused">{t('listenPausedAt', resumeAt)}</p>{/if}
        <hr class="divider sep" />
        <ListenChoices onchange={() => listen.choicesChanged()} />
      </div>
      <div class="foot">
        {#if view.kind === 'ready'}
          {@const { plan, order } = view}
          <p class="note">{t('noStudyChange')}</p>
          <button class="btn-primary" disabled={starting} aria-busy={starting} onclick={() => play(order)}>
            <Icon name="play" size={24} /><ButtonLabel
              text={starting ? t('preparingAudio') : resumeAt ? t('resumeList') : t('playMyList')}
            />
          </button>
          {#if resumeAt}
            <button class="btn-secondary" disabled={starting} onclick={() => fromBeginning(plan)}>
              <ButtonLabel text={t('startFromBeginning')} />
            </button>
          {/if}
        {:else}
          {@render backToStudy()}
        {/if}
      </div>
    {/if}
  </div>
</div>

<style>
  .state {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .meta {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 0 0 14px;
    color: var(--ink-2);
    font-size: var(--fs-callout);
    font-variant-numeric: tabular-nums;
  }
  .meta :global(svg) {
    color: var(--accent);
    flex: none;
  }
  .lead,
  .body {
    margin: 10px 0 0;
    font-size: var(--fs-callout);
    line-height: 1.45;
    color: var(--ink-2);
  }
  .state .body {
    margin: 0;
  }
  .body:first-of-type {
    color: var(--ink);
  }
  .paused {
    margin: 12px 0 0;
    font-size: var(--fs-callout);
    font-weight: 600;
    color: var(--accent-text);
  }
  .sep {
    margin: 24px 0 4px;
  }
  .count {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0;
    font-size: var(--fs-row);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }
  .note {
    margin: 0;
    font-size: var(--fs-footnote);
    line-height: 1.4;
    color: var(--ink-2);
  }
  .note {
    margin-bottom: 6px;
  }
  .fact {
    margin: 8px 0 0;
    font-size: var(--fs-footnote);
    line-height: 1.4;
    color: var(--ink-2);
  }
</style>
