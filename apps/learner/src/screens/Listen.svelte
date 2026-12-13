<script lang="ts">
  /**
   * Listen's first screen (decisions 0044 and 0045): the learner's listening list, how long it lasts and the three
   * choices, or why it cannot play yet. Play my list prepares the list here, then opens the player.
   */
  import Icon from '../components/Icon.svelte';
  import ListenChoices from '../components/ListenChoices.svelte';
  import ProgressBar from '../components/ProgressBar.svelte';
  import ProgressRing from '../components/ProgressRing.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { app } from '../lib/app.svelte.ts';
  import { card } from '../lib/content.ts';
  import { formatBytes, languageName, t } from '../lib/i18n.svelte.ts';
  import { listenAccess, readListenList } from '../lib/listen-entry.ts';
  import { ListenProblem, type ProblemKind } from '../lib/listen-media.ts';
  import { listen, type ListenPlan } from '../lib/listen-player.svelte.ts';
  import { UNLOCK_CARDS } from '../lib/listen-selection.ts';
  import type { Opening } from '../lib/listen-script.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import { study } from '../lib/study.svelte.ts';
  import type { ListenLocale } from '@fluent/shared/release';
  import { untrack } from 'svelte';

  type View =
    | { kind: 'loading' }
    | { kind: 'locked'; have: number }
    | { kind: 'empty' }
    | { kind: 'problem'; problem: ProblemKind; language: ListenLocale | null }
    | { kind: 'ready'; ids: string[]; plan: ListenPlan };

  let view = $state<View>({ kind: 'loading' });
  /** An unfinished list saved before the app closed, ready to restart at its expression */
  let saved = $state<{ plan: ListenPlan; from: number } | null>(null);
  /** The last start, for Try again */
  let attempt: { plan: ListenPlan; opts: { from?: number; opening?: Opening; heardKnown?: boolean } } | null = null;

  const eligible = (id: string) => {
    const c = card(id);
    return !!c && !c.personal && !study.states.get(id)?.hidden;
  };

  function problemOf(err: unknown): View {
    const p = err instanceof ListenProblem ? err : null;
    return { kind: 'problem', problem: p?.kind ?? 'failed', language: p?.language ?? null };
  }

  async function load(): Promise<void> {
    const db = app.db;
    if (!db) return;
    try {
      const list = await readListenList(db, study.states);
      const access = listenAccess(list);
      if (!access.open) {
        view = { kind: 'locked', have: access.have };
        return;
      }
      saved = listen.resumable ? null : await savedList();
      const ids = list.map((d) => d.cardId);
      view = ids.length ? { kind: 'ready', ids, plan: await listen.plan(ids) } : { kind: 'empty' };
    } catch (err) {
      view = problemOf(err);
    }
  }

  /** The saved place as it stands now; its expression, or the next one that can still play */
  async function savedList(): Promise<{ plan: ListenPlan; from: number } | null> {
    const place = await listen.savedPlace(eligible);
    if (!place) return null;
    const plan = await listen.plan(place.cards);
    const next = place.cards.slice(place.from).find((id) => plan.cards.includes(id));
    return { plan, from: next ? plan.cards.indexOf(next) : 0 };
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

  async function start(plan: ListenPlan, opts: { from?: number; opening?: Opening; heardKnown?: boolean } = {}) {
    // Inside the tap, so the phone lets the list play once it is ready.
    listen.unlock();
    attempt = { plan, opts };
    if (await listen.start(plan, opts)) router.go('/listen/player');
  }

  function retry() {
    if (!attempt) return void load();
    const { plan, opts } = attempt;
    // A saved list that failed to prepare says, once ready, that it picks up again.
    void start(plan, { ...opts, opening: opts.opening === 'resume.session' ? 'resume.retry' : opts.opening });
  }

  function resume() {
    if (listen.resumable) {
      void listen.play();
      router.go('/listen/player');
    } else if (saved) {
      void start(saved.plan, { from: saved.from, opening: 'resume.session', heardKnown: false });
    }
  }

  async function newList() {
    await listen.startOver();
    saved = null;
    view = { kind: 'loading' };
    await load();
  }

  const length = (plan: ListenPlan) =>
    `${plan.cards.length === 1 ? t('oneExpression') : t('manyExpressions', { n: plan.cards.length })} · ${
      plan.seconds < 60 ? t('underAMinute') : t('aboutMinutes', { n: Math.round(plan.seconds / 60) })
    }`;

  const resumeAt = $derived(
    listen.resumable
      ? { i: Math.max(1, listen.track + 1), n: listen.list.length }
      : saved
        ? { i: saved.from + 1, n: saved.plan.cards.length }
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

  const preparing = $derived(listen.stage === 'preparing');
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
    {#if preparing}
      <div class="scroll state" aria-live="polite">
        <h2 class="title">{t('yourListeningList')}</h2>
        <p class="status">
          {listen.prepared.total === 1 || listen.prepared.done === 0
            ? t('preparingAudio')
            : t('preparingList', { i: listen.prepared.done, n: listen.prepared.total })}
        </p>
        <ProgressBar
          percent={Math.floor((listen.prepared.done / Math.max(1, listen.prepared.total)) * 100)}
          label={t('preparingAudio')}
        />
      </div>
      <div class="foot">
        <button class="btn-secondary" onclick={() => listen.cancel()}>{t('cancel')}</button>
      </div>
    {:else if failed || view.kind === 'problem'}
      {@const p = failed
        ? { problem: failed.kind, language: failed.language }
        : (view as { problem: ProblemKind; language: ListenLocale | null })}
      <div class="scroll state">
        <h2 class="title">{t('yourListeningList')}</h2>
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
      <div class="scroll state">
        <span class="badge" aria-hidden="true"><Icon name="headphones" size={30} /></span>
        <p class="body">{t('listenLockedBody', { label: t('reallyHard') })}</p>
        <p class="count">
          <ProgressRing value={view.have / UNLOCK_CARDS} size={26} />
          <span>{t('listenLockedProgress', { n: view.have })}</span>
        </p>
      </div>
      <div class="foot">{@render backToStudy()}</div>
    {:else if view.kind === 'ready' || view.kind === 'empty'}
      <div class="scroll">
        {#if view.kind === 'ready'}
          <p class="meta"><Icon name="headphones" size={26} />{length(view.plan)}</p>
          <h2 class="title">{t('yourListeningList')}</h2>
          <p class="lead">{view.plan.cards.length === 1 ? t('listenSingle') : t('listenReady')}</p>
          {#if !resumeAt}
            {#if view.plan.leftOut === 1}<p class="fact">{t('listenLeftOutOne')}</p>
            {:else if view.plan.leftOut > 1}<p class="fact">{t('listenLeftOutMany', { n: view.plan.leftOut })}</p>{/if}
            {#if view.plan.download > 0}
              <p class="fact">{t('listenDownload', { size: formatBytes(view.plan.download) })}</p>
            {/if}
          {/if}
        {:else}
          <h2 class="title">{t('yourListeningList')}</h2>
          <p class="lead">{t('noRecentMisses')}</p>
        {/if}
        {#if resumeAt}<p class="paused">{t('listenPausedAt', resumeAt)}</p>{/if}
        <hr class="divider sep" />
        <ListenChoices onchange={() => listen.choicesChanged()} />
      </div>
      <div class="foot">
        {#if view.kind === 'ready'}
          <p class="note">{t('noStudyChange')}</p>
        {/if}
        {#if resumeAt}
          <button class="btn-primary" onclick={resume}><Icon name="play" size={24} />{t('resumeList')}</button>
          {#if view.kind === 'ready'}<button class="btn-secondary" onclick={newList}>{t('newList')}</button>{/if}
        {:else if view.kind === 'ready'}
          {@const plan = view.plan}
          <button class="btn-primary" onclick={() => start(plan)}>
            <Icon name="play" size={24} />{t('playMyList')}
          </button>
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
  .title {
    margin: 0;
    font-size: var(--fs-title);
    font-weight: 800;
    letter-spacing: var(--track-title);
    line-height: 1.1;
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
  .status {
    margin: 0;
    font-size: var(--fs-callout);
    color: var(--ink-2);
    font-variant-numeric: tabular-nums;
  }
  .sep {
    margin: 24px 0 4px;
  }
  .badge {
    display: grid;
    place-items: center;
    width: 64px;
    height: 64px;
    border-radius: 50%;
    background: var(--accent-soft);
    color: var(--accent);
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
  .foot {
    flex: none;
    display: grid;
    gap: 10px;
    padding: 12px var(--pad) 24px;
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
