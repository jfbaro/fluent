<script lang="ts">
  import AudioRow from '../components/AudioRow.svelte';
  import Icon from '../components/Icon.svelte';
  import MiniPlay from '../components/MiniPlay.svelte';
  import Sheet from '../components/Sheet.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { toast } from '../components/Toast.svelte';
  import { app } from '../lib/app.svelte.ts';
  import { card as cardById, categoryName } from '../lib/content.ts';
  import { LANGUAGE_NAMES, t, when } from '../lib/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import { study } from '../lib/study.svelte.ts';
  import { highlight, translations } from '../lib/translations.svelte.ts';

  let { id }: { id: string } = $props();
  let menuOpen = $state(false);

  const c = $derived(cardById(id));
  const cardState = $derived.by(() => {
    void study.revision;
    return study.card(id);
  });
  const hidden = $derived(!!cardState?.hidden);
  const mine = $derived(app.mine.find((m) => m.id === id));
  const parts = $derived(c ? highlight(c.x, c.t) : null);
  const tr = $derived(c && !c.mine ? translations.get(settings.prefs.translateTo, c.i) : null);
  const meaning = $derived.by(() => {
    if (!c) return '';
    const lang = settings.prefs.explanations;
    return lang === 'en' || c.mine ? c.m : (translations.get(lang, c.i)?.[0] ?? c.m);
  });
  const reviewLine = $derived.by(() => {
    const m = cardState?.memory;
    if (!m || m.state === 0) return t('notStudied');
    return t('nextReview', { when: when(m.dueAt.getTime()) });
  });

  async function restore() {
    await study.restore(id);
    toast(t('restored'));
  }

  async function hide() {
    menuOpen = false;
    await study.hide(id);
    toast(t('cardHidden'), { label: t('undo'), run: () => void study.restore(id) });
  }

  async function remove() {
    menuOpen = false;
    await app.deleteMine(id);
    router.back('/library');
  }
</script>

<div class="screen">
  <TopBar>
    {#snippet left()}
      <button class="back" onclick={() => router.back('/library')}><Icon name="back" size={28} />{t('library')}</button>
    {/snippet}
    {#snippet right()}
      {#if c}<button class="icon-btn" aria-label={t('moreActions')} onclick={() => (menuOpen = true)}><Icon name="more" size={26} /></button>{/if}
    {/snippet}
  </TopBar>
  <div class="surface">
    {#if c}
      <div class="scroll">
        {#if hidden}
          <p class="badge"><Icon name="eye-off" size={24} />{t('hiddenFromStudy')}</p>
        {/if}
        <h1 class="hero title" lang="en">{c.t}</h1>
        <div class="player"><AudioRow cardId={c.i} /></div>
        <hr class="divider" />
        {#if meaning}
          <div class="line">
            <p class="meaning">{meaning}</p>
            <MiniPlay cardId={c.i} slot="meaning" label={t('playMeaning')} />
          </div>
        {:else if c.mine}
          <p class="caption">{t('meaningNeeded')}</p>
        {/if}
        {#if c.x}
          <div class="line">
            <p class="example" lang="en">{#if parts}{parts.before}<strong>{parts.match}</strong>{parts.after}{:else}{c.x}{/if}</p>
            <MiniPlay cardId={c.i} slot="example" label={t('playExample')} />
          </div>
        {/if}
        {#if tr}
          <div class="translation">
            <p class="lang">{LANGUAGE_NAMES[settings.prefs.translateTo]}</p>
            <p class="tr">{tr[0]}</p>
            <p class="tr muted">{tr[1]}</p>
          </div>
        {/if}
        {#if c.mine && c.n}
          <div class="translation">
            <p class="lang">{t('privateNote')}</p>
            <p class="tr">{c.n}</p>
          </div>
        {:else if c.n}
          <div class="translation">
            <p class="lang">{t('usage')}</p>
            <p class="tr muted">{c.n}</p>
          </div>
        {/if}
        <p class="meta">
          {#if !c.mine}{categoryName(c.c)} · {/if}{reviewLine}
          {#if mine} · {t(mine.private ? 'statusPrivate' : mine.status === 'queued' ? 'statusQueued' : mine.status === 'accepted' ? 'statusAccepted' : mine.status === 'rejected' ? 'statusRejected' : 'statusWithEditor')}{/if}
        </p>
      </div>
      {#if hidden}
        <div class="foot"><button class="btn-primary" onclick={restore}>{t('restoreToStudy')}</button></div>
      {/if}
    {/if}
  </div>
</div>

<Sheet open={menuOpen} onclose={() => (menuOpen = false)} label={t('moreActions')}>
  <ul class="rows menu">
    {#if hidden}
      <li><button class="row" onclick={() => { menuOpen = false; void restore(); }}><Icon name="undo" />{t('restoreToStudy')}</button></li>
    {:else}
      <li><button class="row" onclick={hide}><Icon name="eye-off" />{t('hideFromStudy')}</button></li>
    {/if}
    {#if c?.mine}
      <li><button class="row danger" onclick={remove}><Icon name="trash" />{t('deleteExpression')}</button></li>
    {/if}
  </ul>
</Sheet>

<style>
  .back {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: var(--tap);
    font-size: 20px;
    color: var(--ink);
  }
  .badge {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 2px 0 26px;
    font-size: 18px;
    color: var(--ink-2);
  }
  .title {
    font-size: clamp(40px, 11.5vw, 54px);
  }
  .player {
    margin: 28px 0 28px;
  }
  .divider {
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
  }
  .example {
    color: var(--ink-2);
  }
  .example strong {
    color: var(--accent-text);
    font-weight: 700;
  }
  .translation {
    margin-bottom: 20px;
  }
  .lang {
    margin: 0 0 6px;
    font-size: 16px;
    color: var(--ink-2);
  }
  .tr {
    margin: 0 0 6px;
    font-size: 19px;
    line-height: 1.4;
  }
  .meta {
    margin: 26px 0 0;
    font-size: 15px;
    color: var(--ink-3);
  }
  .foot {
    flex: none;
    padding: 12px var(--pad) 24px;
  }
  .menu .row {
    gap: 18px;
  }
  .danger {
    color: var(--danger) !important;
  }
</style>
