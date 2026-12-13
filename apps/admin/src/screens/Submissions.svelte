<script lang="ts">
  /** Submissions: expressions learners shared from their phones, to accept for the catalog or reject */
  import type { SubmissionView } from '@fluent/shared/api';
  import { joinMeta } from '@fluent/shared/typeset';
  import Segmented from '@fluent/shared/components/Segmented.svelte';
  import PageHeader from '../components/PageHeader.svelte';
  import Panel from '../components/Panel.svelte';
  import { api } from '../lib/api.ts';
  import { flash } from '../lib/feedback.svelte.ts';
  import { formatDay, formatLanguage, plural } from '../lib/format.ts';
  import { fail } from '../lib/session.svelte.ts';

  type Filter = 'with_editor' | 'accepted' | 'rejected' | 'all';
  const TITLES: Record<Filter, string> = {
    with_editor: 'Waiting for a decision',
    accepted: 'Accepted',
    rejected: 'Rejected',
    all: 'All submissions'
  };
  const STATUS: Record<string, string> = {
    with_editor: 'Waiting',
    accepted: 'Accepted',
    rejected: 'Rejected',
    withdrawn: 'Withdrawn'
  };

  let submissions = $state<SubmissionView[]>([]);
  let filter = $state<Filter>('with_editor');

  async function load(status: Filter) {
    try {
      submissions = (await api<{ submissions: SubmissionView[] }>(`/api/v1/admin/submissions?status=${status}`))
        .submissions;
    } catch (err) {
      fail(err);
    }
  }

  async function resolve(s: SubmissionView, status: 'accepted' | 'rejected') {
    try {
      await api(`/api/v1/admin/submissions/${s.id}/resolve`, { body: { status } });
      flash(`“${s.term}” marked ${status}.`);
      await load(filter);
    } catch (err) {
      fail(err);
    }
  }

  $effect(() => {
    void load(filter);
  });
</script>

<PageHeader
  title="Submissions"
  lead="Expressions learners shared from their phones, to accept for the catalog or reject."
/>

<Panel title={TITLES[filter]} note={plural(submissions.length, 'submission', 'submissions')}>
  {#snippet action()}
    <Segmented
      size="sm"
      label="Status"
      value={filter}
      onchange={(v) => (filter = v)}
      options={[
        { value: 'with_editor', label: 'Waiting' },
        { value: 'accepted', label: 'Accepted' },
        { value: 'rejected', label: 'Rejected' },
        { value: 'all', label: 'All' }
      ]}
    />
  {/snippet}
  {#if !submissions.length}
    <p class="empty">Nothing here.</p>
  {:else}
    <ul class="rows">
      {#each submissions as s (s.id)}
        <li>
          <div class="entry">
            <strong class="term" lang="en">{s.term}</strong>
            <span class="meaning" class:missing={!s.meaning}>{s.meaning || 'No meaning given'}</span>
            <span class="meta">
              {joinMeta([s.email, formatLanguage(s.explanationLanguage), formatDay(s.createdAt)])}
            </span>
          </div>
          {#if s.status === 'with_editor'}
            <div class="decide">
              <button class="button" onclick={() => resolve(s, 'accepted')}>Accept</button>
              <button class="button danger" onclick={() => resolve(s, 'rejected')}>Reject</button>
            </div>
          {:else}
            <span class="badge" class:accent={s.status === 'accepted'}>{STATUS[s.status] ?? s.status}</span>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</Panel>

<style>
  li {
    align-items: center;
  }
  .entry {
    flex: 1 1 20rem;
    min-width: 0;
    display: grid;
    gap: 2px;
  }
  .term {
    font-size: var(--fs-row);
    font-weight: 700;
    letter-spacing: var(--track-list);
  }
  .missing {
    color: var(--ink-3);
    font-style: italic;
  }
  .meta {
    margin-top: 4px;
    overflow-wrap: break-word;
  }
  .decide {
    display: grid;
    grid-template-columns: repeat(2, 7.5rem);
    gap: 8px;
  }
</style>
