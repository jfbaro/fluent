<script lang="ts">
  /**
   * Catalog: the published cards, read-only, with their recorded audio. A card picked from the list shows its details
   * beside the list on a wide screen, and over the foot of the screen on a phone.
   */
  import type { CardRecord } from '@fluent/shared/catalog';
  import { joinMeta } from '@fluent/shared/typeset';
  import Facts from '../components/Facts.svelte';
  import PageHeader from '../components/PageHeader.svelte';
  import Panel from '../components/Panel.svelte';
  import { clipCount, loadCatalog, searchCards, SHOWN_MAX, type PublishedCatalog } from '../lib/catalog.ts';
  import { plural } from '../lib/format.ts';
  import { fail } from '../lib/session.svelte.ts';

  let catalog = $state<PublishedCatalog | null>(null);
  let query = $state('');
  let selected = $state<CardRecord | null>(null);

  const shown = $derived(catalog ? searchCards(catalog.cards, query) : []);
  const clips = $derived(
    catalog ? Object.values(catalog.audio).reduce((n, slots) => n + Object.keys(slots).length, 0) : 0
  );

  $effect(() => {
    loadCatalog()
      .then((c) => (catalog = c))
      .catch(fail);
  });
</script>

<PageHeader title="Catalog">
  {#snippet actions()}
    {#if catalog}
      <p class="meta summary">
        {joinMeta([
          plural(catalog.cards.length, 'card', 'cards'),
          plural(clips, 'audio clip', 'audio clips'),
          `release ${catalog.releaseId}`
        ])}
      </p>
    {/if}
  {/snippet}
</PageHeader>

{#if catalog}
  <div class="layout" class:open={selected}>
    <Panel title="Published cards" note="Edited in content/catalog and published with npm run deploy.">
      <input
        type="search"
        class="field search"
        placeholder="Search expressions, meanings or IDs"
        bind:value={query}
        aria-label="Search catalog"
      />
      {#if !shown.length}
        <p class="empty">No card matches.</p>
      {:else}
        <ul class="rows cards">
          {#each shown as c (c.i)}
            {@const n = clipCount(catalog.audio, c.i)}
            <li class:selected={selected?.i === c.i}>
              <button class="entry" aria-pressed={selected?.i === c.i} onclick={() => (selected = c)}>
                <strong lang="en">{c.t}</strong>
                <span class="meta">{c.m}</span>
              </button>
              <span class="badge" class:accent={n === 3}>{n ? `${n} of 3 clips` : 'No audio'}</span>
            </li>
          {/each}
        </ul>
        {#if catalog.cards.length > shown.length && shown.length === SHOWN_MAX}
          <p class="note more">Showing the first {SHOWN_MAX} matches.</p>
        {/if}
      {/if}
    </Panel>

    {#if selected}
      <section class="panel detail" aria-labelledby="card-title">
        <div class="panel-head">
          <h2 class="panel-title" id="card-title" lang="en">{selected.t}</h2>
          <button class="link" onclick={() => (selected = null)}>Close</button>
        </div>
        <p class="meaning">{selected.m}</p>
        <p class="example" lang="en">{selected.x}</p>
        {#if selected.n}<p class="note">{selected.n}</p>{/if}
        <Facts
          items={[
            { label: 'Category', value: catalog.categories[selected.c] ?? '–' },
            { label: 'Priority', value: selected.p },
            { label: 'Tier', value: selected.r === 1 ? 'C1/C2 core' : 'Everyday' },
            { label: 'Recorded clips', value: `${clipCount(catalog.audio, selected.i)} of 3` },
            ...(selected.u ? [{ label: 'US IPA', value: `/${selected.u}/` }] : []),
            { label: 'ID', value: selected.i }
          ]}
        />
      </section>
    {/if}
  </div>
{/if}

<style>
  .summary {
    margin: 0;
  }
  .search {
    margin-bottom: 12px;
  }
  .cards {
    isolation: isolate;
  }
  .cards li {
    position: relative;
    align-items: center;
    flex-wrap: nowrap;
    padding: 0;
  }
  /* The picked card is tinted a little past the margins, so its text stays on them */
  .cards li.selected::before {
    content: '';
    position: absolute;
    inset: 0 -12px;
    z-index: -1;
    border-radius: var(--radius-control);
    background: var(--accent-soft);
  }
  .entry {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: 2px;
    padding: 12px 0;
    text-align: left;
  }
  .entry strong {
    font-weight: 600;
  }
  .entry .meta {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .more {
    margin-top: 12px;
  }
  .meaning {
    margin: 0 0 8px;
    font-size: var(--fs-subhead);
  }
  .example {
    margin: 0 0 16px;
    color: var(--ink-2);
    font-style: italic;
  }
  .detail :global(.facts) {
    margin-top: 16px;
  }
  .detail :global(.facts dd) {
    overflow-wrap: break-word;
  }

  /* A phone: the details rise over the foot of the screen */
  .detail {
    position: fixed;
    left: var(--inset);
    right: var(--inset);
    bottom: calc(var(--inset) + env(safe-area-inset-bottom));
    z-index: 10;
    max-height: 60vh;
    overflow-y: auto;
    box-shadow:
      0 -10px 40px -12px var(--scrim),
      var(--surface-shadow);
    animation: rise var(--dur) var(--ease-out);
  }
  @keyframes rise {
    from {
      opacity: 0;
      transform: translateY(16px);
    }
  }

  /* A computer: the details stay beside the list while it scrolls */
  @media (min-width: 1024px) {
    .layout.open {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 24rem;
      gap: 16px;
      align-items: start;
    }
    .detail {
      position: sticky;
      top: 32px;
      left: auto;
      right: auto;
      bottom: auto;
      max-height: calc(100vh - 64px);
      box-shadow: var(--surface-shadow);
      animation: none;
    }
  }
</style>
