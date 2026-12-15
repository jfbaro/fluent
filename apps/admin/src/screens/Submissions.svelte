<script lang="ts">
  /**
   * Submissions: expressions learners shared from their phones, to accept for the catalog or reject. The words only:
   * never who sent them (decision 0132).
   */
  import type { SubmissionView } from '@fluent/shared/api';
  import Segmented from '@fluent/shared/components/Segmented.svelte';
  import { joinMeta } from '@fluent/shared/typeset';
  import PageHeader from '../components/PageHeader.svelte';
  import Panel from '../components/Panel.svelte';
  import { api } from '../lib/api.ts';
  import { flash } from '../lib/feedback.svelte.ts';
  import { formatDay, formatLanguage, plural } from '../lib/format.ts';
  import { fail } from '../lib/session.svelte.ts';

  /** Three filters fit a 320 pt phone; a withdrawn submission needs nothing from the editor, so none shows it */
  type Filter = 'with_editor' | 'accepted' | 'rejected';
  const TITLES: Record<Filter, string> = {
    with_editor: 'Waiting for a decision',
    accepted: 'Accepted',
    rejected: 'Rejected'
  };

  let submissions = $state<SubmissionView[]>([]);
  let filter = $state<Filter>('with_editor');

  async function load(status: Filter) {
    try {
      submissions = (await api<{ submissions: SubmissionView[] }>(`/api/v1/admin/submissions?status=${status}`))
        .submissions;
    } catch (err) {
      fail(err, () => load(filter));
    }
  }

  /** The questions before a decision, which cannot be taken back: accepting does not publish anything (0133) */
  const DECISIONS = {
    accepted: (term: string) =>
      `Accept “${term}”?\n\nThe learner’s phone shows it as accepted. It joins the catalog only when you add it to content/catalog, record its audio and publish a release.`,
    rejected: (term: string) =>
      `Reject “${term}”?\n\nThe learner’s phone shows it was not accepted. Their own expression stays on their phone.`
  };
  let deciding = $state<string | null>(null);

  async function resolve(s: SubmissionView, status: 'accepted' | 'rejected') {
    if (deciding || !confirm(DECISIONS[status](s.term))) return;
    deciding = s.id;
    try {
      await api(`/api/v1/admin/submissions/${s.id}/resolve`, { body: { status } });
      flash(`“${s.term}” marked ${status}.`);
      await load(filter);
    } catch (err) {
      fail(err, () => load(filter));
    } finally {
      deciding = null;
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
        { value: 'rejected', label: 'Rejected' }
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
            <span class="meta">{joinMeta([formatLanguage(s.explanationLanguage), formatDay(s.createdAt)])}</span>
          </div>
          {#if s.status === 'with_editor'}
            <div class="decide">
              <button class="button" disabled={!!deciding} onclick={() => resolve(s, 'accepted')}>Accept</button>
              <button class="button danger" disabled={!!deciding} onclick={() => resolve(s, 'rejected')}>Reject</button>
            </div>
          {:else}
            <span class="badge" class:accent={s.status === 'accepted'}>{TITLES[s.status as Filter] ?? s.status}</span>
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
  /* One column that may be narrower than its longest word, so a long expression breaks instead of running out */
  .entry {
    flex: 1 1 20rem;
    min-width: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
  }
  .term {
    font-size: var(--fs-row);
    font-weight: 700;
    letter-spacing: var(--track-list);
  }
  .missing {
    color: var(--ink-2);
    font-style: italic;
  }
  .meta {
    margin-top: 4px;
  }
  .decide {
    display: grid;
    grid-template-columns: repeat(2, 7.5rem);
    gap: 8px;
  }
</style>
