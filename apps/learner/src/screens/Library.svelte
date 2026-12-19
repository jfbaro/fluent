<script lang="ts">
  /** Find and reopen an expression without losing the place in a long list (0103). */
  import { frameProbe } from '../lib/usage/frames.ts';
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
  } from '../lib/study/content.ts';
  import { personalStatus, t, uiLanguage } from '../lib/i18n/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { study } from '../lib/study/study.svelte.ts';
  import { recallLibrary, rememberLibrary, rowHeights, type LibraryFilter } from '../lib/library/library-memo.ts';
  import { rowAt } from '../lib/library/row-heights.ts';
  import { fitText } from '@fluent/shared/fit-text';
  import { untrack } from 'svelte';

  type Filter = LibraryFilter;
  const OVERSCAN = 6;

  // The query, filter and place come back only on Back from an expression, for the same account.
  const memo = recallLibrary(app.account?.id, router.direction === 'back');
  let query = $state(memo.q);
  let filter = $state<Filter>(memo.f);
  let scroller: HTMLElement | undefined;
  /** Height above the results inside the active scroll area. Zero when the filters stay put (0314). */
  let beforeRows = 0;
  let searchInput: HTMLInputElement | undefined = $state();
  /** Exact scroll offset, kept for coming back; not reactive, so scrolling within a row re-renders nothing */
  let scrollTop = 0;
  /** First row at the top of the list, and the last one in view: the rendered window changes only when these do */
  let topRow = $state(0);
  let bottomRow = $state(0);
  let viewport = $state(600);
  /** Counts the rows measured anew, so their places are worked out again (decision 0103) */
  let measured = $state(0);
  let drawFrame = 0;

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
  /** Where each row starts, as tall as its text: whole names and meanings, never cut (decision 0103) */
  const offsets = $derived.by(() => {
    void measured;
    return rowHeights.offsets(results.map((c) => c.i));
  });
  const first = $derived(Math.max(0, topRow - OVERSCAN));
  const last = $derived(Math.min(results.length, bottomRow + 1 + OVERSCAN));
  const visible = $derived(results.slice(first, last));

  /** The rows at the top and the bottom of the view, from the scroll position */
  function placeView(): void {
    const y = scrollTop - beforeRows;
    const top = rowAt(offsets, y);
    const bottom = rowAt(offsets, y + viewport);
    if (top !== topRow) topRow = top;
    if (bottom !== bottomRow) bottomRow = bottom;
  }

  $effect(() => {
    void offsets;
    void viewport;
    untrack(placeView);
  });

  /**
   * Each drawn row reports its height once it is laid out, and again when it changes (a font arriving, a word made
   * smaller). A row above the view that turns out taller or shorter than its estimate moves the scroll position by
   * as much, so the rows in view stay where they are.
   */
  const sizes = new ResizeObserver((entries) => {
    if (scroller) newWidth(scroller);
    let above = 0;
    let changed = false;
    for (const entry of entries) {
      const row = entry.target as HTMLElement;
      const height = entry.borderBoxSize?.[0]?.blockSize ?? row.offsetHeight;
      const change = rowHeights.set(row.dataset.id!, height);
      if (!change) continue;
      changed = true;
      if (Number(row.dataset.index) < topRow) above += change;
    }
    if (!changed) return;
    if (above && scroller) {
      scrollTop += above;
      scroller.scrollTop = scrollTop;
    }
    // Mount new rows after this resize callback. WebKit cannot report more rows at the same depth here.
    if (!drawFrame)
      drawFrame = requestAnimationFrame(() => {
        drawFrame = 0;
        measured++;
      });
  });

  function sized(row: HTMLElement) {
    sizes.observe(row);
    return { destroy: () => sizes.unobserve(row) };
  }

  /**
   * At another width (a rotation, Safari's text size) text wraps anew: every row is measured again, drawn rows at
   * once, and the row at the top stays at the top.
   */
  function newWidth(list: HTMLElement): void {
    if (!rowHeights.setWidth(list.clientWidth)) return;
    const row = topRow;
    measured++;
    scrollTop = row ? beforeRows + (offsets[row] ?? 0) : Math.min(scrollTop, beforeRows);
    list.scrollTop = scrollTop;
    for (const drawn of list.querySelectorAll('li')) {
      sizes.unobserve(drawn);
      sizes.observe(drawn);
    }
  }

  /** Keep one scroll area. When search and filters need over half the surface, scroll them with the rows. */
  function scrollArea(list: HTMLDivElement) {
    const panel = list.parentElement!;
    const controls = panel.querySelector('.controls')!;
    function measure() {
      const height = controls.clientHeight;
      const inset = height * 2 > panel.clientHeight ? height : 0;
      const area = inset ? panel : list;
      if (scroller && scrollTop > beforeRows) scrollTop += inset - beforeRows;
      beforeRows = inset;
      if (area !== scroller) {
        scroller?.removeAttribute('data-tab-scroll');
        scroller = area;
        area.setAttribute('data-tab-scroll', '');
      }
      viewport = area.clientHeight;
      newWidth(area);
      area.scrollTop = scrollTop;
      placeView();
    }
    scrollTop = memo.top;
    rowHeights.setWidth(list.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(panel);
    observer.observe(controls);
    return {
      destroy: () => {
        observer.disconnect();
        sizes.disconnect();
        cancelAnimationFrame(drawFrame);
      }
    };
  }

  $effect(() => {
    void topRow;
    const remember = () => rememberLibrary(app.account?.id, { q: query, f: filter, top: scrollTop });
    remember();
    // On leaving, the exact place: a row measured above the view may have moved it since the top row last changed
    return () => untrack(remember);
  });

  /** A new search or filter starts at the top of its results. */
  function restartList(): void {
    scrollTop = 0;
    topRow = 0;
    if (scroller) scroller.scrollTop = 0;
  }

  function clearQuery(): void {
    query = '';
    restartList();
    searchInput?.focus();
  }

  // Usage statistics: frame pacing while the list scrolls.
  let stopScrollProbe: (() => void) | null = null;
  let scrollIdle: ReturnType<typeof setTimeout> | undefined;
  function onScroll() {
    if (!scroller) return;
    scrollTop = scroller.scrollTop;
    placeView();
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
    restartList();
  }
</script>

<div class="screen">
  <TopBar title={t('library')}>
    {#snippet right()}<button
        class="icon-btn add"
        aria-label={t('addExpression')}
        onclick={() => router.go('/library/new')}
      >
        <Icon name="plus" size={28} />
      </button>{/snippet}
  </TopBar>
  <div class="surface" onscroll={onScroll}>
    <div class="controls">
      <label class="search">
        <Icon name="search" size={24} />
        <span class="visually-hidden">{t('searchExpressions')}</span>
        <input
          type="search"
          placeholder={t('searchExpressions')}
          bind:value={query}
          bind:this={searchInput}
          oninput={restartList}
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
    <div class="list" use:scrollArea onscroll={onScroll}>
      {#if results.length === 0}
        <!-- An empty Mine leads to the way to add one, as an empty search leads to clearing it (decision 0189) -->
        <p class="empty">
          {#if query.trim()}{t('noResults', { q: query.trim() })}<br /><button
              type="button"
              class="clear-text"
              onclick={clearQuery}
            >
              {t('clearSearch')}
            </button>{:else if filter === 'mine'}{t('emptyMine')}<br /><button
              type="button"
              class="clear-text"
              onclick={() => router.go('/library/new')}
            >
              {t('addAnExpression')}
            </button>{:else if filter === 'hidden'}{t('emptyHidden')}{/if}
        </p>
      {:else}
        <!-- Only the space above the window is estimated. The browser stacks the visible rows immediately (0291). -->
        <ul
          class="vlist"
          style="height:{offsets[results.length]}px;padding-top:{offsets[first]}px"
          aria-label={t('library')}
        >
          {#each visible as c, i (c.i)}
            <li data-id={c.i} data-index={first + i} use:sized>
              <button class="entry" onclick={() => router.go(`/library/${c.i}`)}>
                <span class="text">
                  <span class="term whole-words" lang="en" use:fitText={{ min: 0.75, text: c.t }}>{c.t}</span>
                  <span class="meaning whole-words" lang="en" use:fitText={{ min: 0.75, text: c.m }}>
                    {#if c.personal}{@const m = app.personal.find((x) => x.id === c.i)}{#if m}<span
                          class="status"
                          lang={uiLanguage()}
                        >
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
    gap: 16px;
    padding: 24px var(--pad) 8px;
  }
  .search {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 58px;
    padding: 0 16px;
    border-radius: var(--radius-field);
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
  .list:global([data-tab-scroll]),
  .surface:global([data-tab-scroll]) {
    overflow-y: auto;
    overscroll-behavior: contain;
    overflow-anchor: none;
  }
  .surface:global([data-tab-scroll]) .list {
    flex: none;
    contain: none;
  }
  .list {
    position: relative;
    flex: 1;
    min-height: 0;
    padding: 0 var(--pad);
    contain: strict;
  }
  .vlist {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .vlist li {
    /* Each row is laid out and painted on its own; no permanent layer per row */
    contain: layout paint;
  }
  /* As tall as its text: a one-line name and meaning make the row of the mockup */
  .entry {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 92px;
    padding: 16px 0;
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
  /*
   * Names and meanings are whole, never cut with an ellipsis: they wrap between words, and a word too wide for the
   * line makes its line a little smaller first, down to 75% (decision 0103)
   */
  .term {
    font-size: calc(var(--fs-list-title) * var(--fit, 1));
    font-weight: 700;
    letter-spacing: var(--track-heading);
    line-height: 1.2;
  }
  .meaning {
    font-size: calc(var(--fs-callout) * var(--fit, 1));
    line-height: 1.35;
    color: var(--ink-2);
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
    text-align: center;
    color: var(--ink-2);
    font-size: var(--fs-callout);
    letter-spacing: var(--track-small);
  }
</style>
