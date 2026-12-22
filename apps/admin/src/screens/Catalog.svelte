<script lang="ts">
  /**
   * Catalog: the published cards, read-only, with their recorded audio. A card picked from the list shows its details
   * beside the list on a wide screen, and over the foot of the screen on a phone.
   */
  import { copyText } from '@fluent/shared/clipboard';
  import { wording } from '../lib/wording.ts';
  import { ADMIN_LANGUAGE } from '../lib/language.ts';
  import type { CardRecord } from '@fluent/shared/catalog';
  import { joinMeta } from '@fluent/shared/typeset';
  import Facts from '../components/Facts.svelte';
  import PageHeader from '../components/PageHeader.svelte';
  import LoadingRows from '../components/LoadingRows.svelte';
  import Panel from '../components/Panel.svelte';
  import { clipCount, loadCatalog, PAGE_SIZE, searchCards, type PublishedCatalog } from '../lib/catalog.ts';
  import { formatCount, plural } from '../lib/format.ts';
  import { fail } from '../lib/session.svelte.ts';

  const labels = {
    en: ['Copy ID', 'Copied', 'Select the ID and copy it.'],
    'pt-BR': ['Copiar ID', 'Copiado', 'Selecione o ID e copie.'],
    es: ['Copiar ID', 'Copiado', 'Selecciona el ID y cópialo.'],
    fr: ['Copier l’identifiant', 'Copié', 'Sélectionnez l’identifiant et copiez-le.']
  } as const;
  const [copy, copied, manual] = labels[ADMIN_LANGUAGE];
  let copyStatus = $state('');
  let opener: HTMLButtonElement;
  let detail = $state<HTMLDialogElement>();
  function closeDetail() {
    detail?.close();
    selected = null;
    opener?.focus({ preventScroll: true });
  }
  async function copyId(id: string) {
    const result = (await copyText(id)) ? copied : manual;
    if (selected?.i === id) copyStatus = result;
  }
  $effect(() => {
    const panel = detail;
    if (!panel || !selected) return;
    const wide = matchMedia('(min-width:1024px)');
    function present() {
      if (!panel) return;
      panel.close();
      if (wide.matches) panel.show();
      else panel.showModal();
      panel.scrollTop = 0;
      panel.querySelector('button')?.focus({ preventScroll: true });
    }
    present();
    wide.addEventListener('change', present);
    return () => wide.removeEventListener('change', present);
  });
  let loading = $state(true);
  let catalog = $state<PublishedCatalog | null>(null);
  let query = $state('');
  let selected = $state<CardRecord | null>(null);
  let limit = $state(PAGE_SIZE);

  const found = $derived(catalog ? searchCards(catalog.cards, query) : []);
  const shown = $derived(found.slice(0, limit));

  /**
   * A new search starts again from the first page, and closes the card it leaves out, so its details never sit beside
   * results they do not belong to (R143)
   */
  function search(text: string) {
    query = text;
    limit = PAGE_SIZE;
    if (selected && !found.some((c) => c.i === selected?.i)) selected = null;
  }
  const clips = $derived(
    catalog ? Object.values(catalog.audio).reduce((n, slots) => n + Object.keys(slots).length, 0) : 0
  );

  function load() {
    loading = true;
    loadCatalog()
      .then((c) => (catalog = c))
      .catch((err) => fail(err, load))
      .finally(() => (loading = false));
  }

  $effect(load);
</script>

<PageHeader
  title="Catalog"
  lead="The cards phones get from the live release. Edit them in content/catalog and publish with npm run deploy."
/>

{#if catalog}
  <div class="layout" class:open={selected}>
    <Panel
      title="Published cards"
      note={joinMeta([plural(catalog.cards.length, 'card', 'cards'), plural(clips, 'audio clip', 'audio clips')])}
    >
      <label class="labelled search">
        <span>{wording.findCard}</span>
        <input type="search" class="field" value={query} oninput={(e) => search(e.currentTarget.value)} />
      </label>
      {#if !shown.length}
        <p class="empty" role="status">No card matches.</p>
      {:else}
        <ul class="rows cards">
          {#each shown as c (c.i)}
            {@const n = clipCount(catalog.audio, c.i)}
            <li class:selected={selected?.i === c.i}>
              <button
                class="entry"
                aria-pressed={selected?.i === c.i}
                onclick={(e) => {
                  opener = e.currentTarget;
                  copyStatus = '';
                  selected = c;
                }}
              >
                <strong lang="en">{c.t}</strong>
                <span class="meta">{c.m}</span>
              </button>
              <span class="badge" class:accent={n === 3}>{n ? `${n} of 3 clips` : 'No audio'}</span>
            </li>
          {/each}
        </ul>
        {#if found.length > shown.length}
          <div class="more">
            <p class="note">Showing {formatCount(shown.length)} of {formatCount(found.length)}</p>
            <button class="button" onclick={() => (limit += PAGE_SIZE)}>Show {PAGE_SIZE} more</button>
          </div>
        {/if}
      {/if}
    </Panel>

    {#if selected}
      <dialog
        bind:this={detail}
        class="panel detail"
        aria-labelledby="card-title"
        oncancel={(e) => {
          e.preventDefault();
          closeDetail();
        }}
      >
        <div class="detail-actions"><button class="link" onclick={closeDetail}>Close</button></div>
        <h2 class="panel-title" id="card-title" lang="en">{selected.t}</h2>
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
        <button class="link" onclick={() => selected && copyId(selected.i)}>{copy}</button>
        <span class="note" role="status">{copyStatus}</span>
      </dialog>
    {/if}
  </div>
{:else if loading}
  <Panel title="Published cards">
    <LoadingRows />
  </Panel>
{/if}

<style>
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
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
    padding: 12px 0;
    text-align: left;
  }
  @container (width < 14rem) {
    .cards li {
      align-items: stretch;
      flex-direction: column;
      gap: 0;
      padding-bottom: var(--gutter);
    }
    .cards .badge {
      align-self: start;
    }
  }
  .entry strong {
    font-weight: 600;
  }
  .more {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px 20px;
    margin-top: 16px;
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

  .detail .panel-title {
    overflow-wrap: anywhere;
  }
  .detail :global(.facts dd) {
    user-select: text;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  @media (max-width: 600px) {
    .detail :global(.facts > div) {
      grid-template-columns: minmax(0, 1fr);
    }
    .detail :global(.facts dd) {
      text-align: left;
      max-width: none;
    }
  }
  /* A phone: the details rise over the foot of the screen */
  .detail {
    border: 0;
    color: inherit;
    margin: 0;
    max-width: 100%;
    width: calc(100% - 2 * var(--gutter));
    top: auto;
    position: fixed;
    left: var(--gutter);
    right: var(--gutter);
    bottom: calc(var(--gutter) + env(safe-area-inset-bottom));
    z-index: 10;
    max-height: 80vh;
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
      grid-template-columns: minmax(0, 1fr) min(45%, 24rem);
      gap: 16px;
      align-items: start;
    }
    .detail {
      width: 100%;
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
