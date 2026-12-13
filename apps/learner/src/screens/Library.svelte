<script lang="ts">
  import { frameProbe } from '../lib/frames.ts';
  import Icon from '../components/Icon.svelte';
  import Segmented from '@fluent/shared/components/Segmented.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { app } from '../lib/app.svelte.ts';
  import {
    alphabeticalCatalog,
    card as cardById,
    compareCards,
    mergeOrdered,
    search,
    type Card
  } from '../lib/content.ts';
  import { personalStatus, t } from '../lib/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { study } from '../lib/study.svelte.ts';
  import { recallLibrary, rememberLibrary, type LibraryFilter } from '../lib/library-memo.ts';

  type Filter = LibraryFilter;
  const ROW = 92;
  const OVERSCAN = 6;

  // The query, filter and place come back only on Back from an expression, for the same account.
  const memo = recallLibrary(app.account?.id, router.direction === 'back');
  let query = $state(memo.q);
  let filter = $state<Filter>(memo.f);
  let scroller: HTMLDivElement | undefined = $state();
  let searchInput: HTMLInputElement | undefined = $state();
  /** Exact scroll offset, kept for coming back; not reactive, so scrolling within a row re-renders nothing */
  let scrollTop = 0;
  /** First row at the top of the list: the rendered window changes only when this does */
  let topRow = $state(0);
  let viewport = $state(600);

  const sorted = $derived.by(() => {
    void study.revision;
    const personal = app.personal
      .map((m) => cardById(m.id))
      .filter((c): c is Card => !!c)
      .sort(compareCards);
    if (filter === 'mine') return personal;
    const all = mergeOrdered(personal, alphabeticalCatalog());
    return filter === 'hidden'
      ? all.filter((c) => study.card(c.i)?.hidden)
      : all.filter((c) => !study.card(c.i)?.hidden);
  });
  const results = $derived(query.trim() ? search(query, sorted) : sorted);
  const first = $derived(Math.max(0, topRow - OVERSCAN));
  const last = $derived(Math.min(results.length, topRow + Math.ceil(viewport / ROW) + 1 + OVERSCAN));
  const visible = $derived(results.slice(first, last));

  $effect(() => {
    if (!scroller) return;
    viewport = scroller.clientHeight;
    scroller.scrollTop = memo.top;
    scrollTop = memo.top;
    topRow = Math.floor(memo.top / ROW);
    const ro = new ResizeObserver(() => scroller && (viewport = scroller.clientHeight));
    ro.observe(scroller);
    return () => ro.disconnect();
  });

  $effect(() => {
    void topRow;
    rememberLibrary(app.account?.id, { q: query, f: filter, top: scrollTop });
  });

  /** A new search starts at the top of its results */
  function onQuery(): void {
    scrollTop = 0;
    topRow = 0;
    if (scroller) scroller.scrollTop = 0;
  }

  function clearQuery(): void {
    query = '';
    onQuery();
    searchInput?.focus();
  }

  // Usage statistics: frame pacing while the list scrolls.
  let stopScrollProbe: (() => void) | null = null;
  let scrollIdle: ReturnType<typeof setTimeout> | undefined;
  function onScroll() {
    if (!scroller) return;
    scrollTop = scroller.scrollTop;
    const row = Math.floor(scrollTop / ROW);
    if (row !== topRow) topRow = row;
    stopScrollProbe ??= frameProbe('scroll');
    clearTimeout(scrollIdle);
    scrollIdle = setTimeout(() => {
      stopScrollProbe?.();
      stopScrollProbe = null;
    }, 160);
  }
  $effect(() => () => {
    clearTimeout(scrollIdle);
    stopScrollProbe?.();
  });

  function setFilter(f: Filter) {
    filter = f;
    scrollTop = 0;
    topRow = 0;
    if (scroller) scroller.scrollTop = 0;
  }
</script>

<div class="screen">
  <TopBar title={t('library')}>
    {#snippet left()}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back()}>
        <Icon name="back" size={28} />
      </button>{/snippet}
    {#snippet right()}<button
        class="icon-btn add"
        aria-label={t('addExpression')}
        onclick={() => router.go('/library/new')}
      >
        <Icon name="plus" size={28} />
      </button>{/snippet}
  </TopBar>
  <div class="surface">
    <div class="controls">
      <label class="search">
        <Icon name="search" size={24} />
        <span class="visually-hidden">{t('searchExpressions')}</span>
        <input
          type="search"
          placeholder={t('searchExpressions')}
          bind:value={query}
          bind:this={searchInput}
          oninput={onQuery}
          autocapitalize="off"
          autocomplete="off"
          spellcheck="false"
          enterkeyhint="search"
        />
        {#if query}
          <button type="button" class="clear" aria-label={t('clearSearch')} onclick={clearQuery}>
            <Icon name="close" size={20} stroke={2.2} />
          </button>
        {/if}
      </label>
      <Segmented
        variant="accent"
        size="lg"
        label={t('library')}
        value={filter}
        onchange={setFilter}
        options={[
          { value: 'all', label: t('all') },
          { value: 'mine', label: t('mine') },
          { value: 'hidden', label: t('hidden') }
        ]}
      />
    </div>
    <div class="list" bind:this={scroller} onscroll={onScroll}>
      {#if results.length === 0}
        <p class="empty">
          {#if query.trim()}{t('noResults', { q: query.trim() })}<br /><button
              type="button"
              class="clear-text"
              onclick={clearQuery}
            >
              {t('clearSearch')}
            </button>{:else}{filter === 'mine' ? t('emptyMine') : filter === 'hidden' ? t('emptyHidden') : ''}{/if}
        </p>
      {:else}
        <ul class="vlist" style="height:{results.length * ROW}px" aria-label={t('library')}>
          {#each visible as c, i (c.i)}
            <li style="transform:translate3d(0,{(first + i) * ROW}px,0)">
              <button class="entry" onclick={() => router.go(`/library/${c.i}`)}>
                <span class="text">
                  <span class="term" lang="en">{c.t}</span>
                  <span class="meaning">
                    {#if c.personal}{@const m = app.personal.find((x) => x.id === c.i)}{#if m}<span class="status">
                          {personalStatus(m.status)}
                        </span>{/if}{/if}
                    {c.m || '·'}
                  </span>
                </span>
                <span class="chev"><Icon name="chevron" size={22} stroke={2.1} /></span>
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  </div>
</div>

<style>
  .add {
    color: var(--accent);
  }
  .controls {
    flex: none;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 18px;
    padding: 26px var(--pad) 8px;
  }
  .search {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 58px;
    padding: 0 18px;
    border-radius: 16px;
    background: var(--field);
    color: var(--ink-2);
  }
  .search input {
    flex: 1;
    min-width: 0;
    width: 100%;
    border: 0;
    outline: 0;
    background: transparent;
    font-size: var(--fs-row);
    color: var(--ink);
  }
  /* A translation longer than the field ends with an ellipsis instead of a letter cut in half */
  .search input,
  .search input::placeholder {
    text-overflow: ellipsis;
  }
  .search input::placeholder {
    color: var(--ink-2);
  }
  .search input::-webkit-search-cancel-button {
    -webkit-appearance: none;
  }
  .search:focus-within {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .clear {
    flex: none;
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    margin-right: -12px;
    border-radius: 50%;
    color: var(--ink-2);
  }
  .clear-text {
    min-height: var(--tap);
    margin-top: 8px;
    padding: 0 12px;
    color: var(--accent-text);
    font-weight: 600;
  }
  .list {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 0 var(--pad);
    contain: strict;
  }
  .vlist {
    position: relative;
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .vlist li {
    position: absolute;
    left: 0;
    right: 0;
    top: 0;
    height: 92px;
    /* Each row is laid out and painted on its own; no permanent layer per row */
    contain: layout paint;
  }
  .entry {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    height: 100%;
    border-bottom: 1px solid var(--line);
    text-align: left;
  }
  .entry:active {
    opacity: 0.6;
  }
  .text {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: 4px;
  }
  .term {
    font-size: var(--fs-list-title);
    font-weight: 760;
    letter-spacing: var(--track-heading);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .meaning {
    font-size: var(--fs-callout);
    color: var(--ink-2);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .status {
    color: var(--accent-text);
    font-weight: 600;
    margin-right: 6px;
  }
  .status::after {
    content: ' ·';
    color: var(--ink-3);
  }
  .chev {
    display: grid;
    color: var(--ink-2);
    flex: none;
  }
  .empty {
    margin: 40px 0;
    overflow-wrap: anywhere;
    text-align: center;
    color: var(--ink-2);
    font-size: var(--fs-callout);
  }
</style>
