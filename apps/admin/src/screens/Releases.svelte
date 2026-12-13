<script lang="ts">
  /**
   * Releases: every publication of the learner app, newest first, and putting an earlier one back as a new
   * generation, so installed apps never move backwards (decision 0039).
   */
  import type { PublicationView } from '@fluent/shared/api';
  import PageHeader from '../components/PageHeader.svelte';
  import Panel from '../components/Panel.svelte';
  import ScrollTable from '../components/ScrollTable.svelte';
  import { api } from '../lib/api.ts';
  import { flash } from '../lib/feedback.svelte.ts';
  import { formatDate } from '../lib/format.ts';
  import { fail } from '../lib/session.svelte.ts';

  let publications = $state<PublicationView[]>([]);

  async function load() {
    try {
      publications = (await api<{ publications: PublicationView[] }>('/api/v1/admin/publications')).publications;
    } catch (err) {
      fail(err);
    }
  }

  async function republish(p: PublicationView) {
    if (!confirm(`Republish generation ${p.generation} as the live release?`)) return;
    try {
      const res = await api<{ generation: number }>(`/api/v1/admin/publications/${p.generation}/republish`, {
        method: 'POST'
      });
      flash(`Generation ${res.generation} is now live.`);
      await load();
    } catch (err) {
      fail(err);
    }
  }

  $effect(() => {
    void load();
  });
</script>

{#snippet state(p: PublicationView)}
  {#if p.current}
    <span class="badge accent"><span class="dot" aria-hidden="true"></span>Live</span>
  {:else}
    <button class="button" onclick={() => republish(p)}>Republish</button>
  {/if}
{/snippet}

<PageHeader title="Releases" lead="Phones take the live release at their next launch, once every file is verified." />

<Panel
  title="Publication history"
  note="Republishing an earlier generation creates a new one with the same content, so installed apps never move backwards."
>
  <ScrollTable label="Publication history" class="releases">
    <thead>
      <tr>
        <th scope="col">Generation</th>
        <th scope="col">Release</th>
        <th scope="col" class="when-wide">Published</th>
        <th scope="col" class="action when-wide"><span class="visually-hidden">State</span></th>
      </tr>
    </thead>
    <tbody>
      {#each publications as p (p.generation)}
        <tr>
          <td class="generation">{p.generation}</td>
          <td class="release">
            <code>{p.releaseId}</code>
            {#if p.note}<span class="meta">{p.note}</span>{/if}
            <div class="when-narrow">
              <span class="meta">{formatDate(p.publishedAt)}</span>
              <div class="state">{@render state(p)}</div>
            </div>
          </td>
          <td class="when-wide">
            <span class="nowrap">{formatDate(p.publishedAt)}</span>
            <span class="meta">{p.publishedBy}</span>
          </td>
          <td class="action when-wide">{@render state(p)}</td>
        </tr>
      {/each}
    </tbody>
  </ScrollTable>
</Panel>

<style>
  /* In one wide row the cells meet in the middle; in a narrow panel the generation sits by the release's first line */
  @container (min-width: 56rem) {
    :global(.releases) td {
      vertical-align: middle;
    }
  }
  .generation {
    width: 4.5rem;
    font-size: var(--fs-row);
    font-weight: 700;
  }
  td .meta {
    display: block;
    margin-top: 2px;
    overflow-wrap: break-word;
  }
  .action {
    width: 1%;
    text-align: right;
    white-space: nowrap;
  }
  /* In a narrow panel the state sits under the release, at the left edge of its words */
  .state {
    margin-top: 10px;
  }
</style>
