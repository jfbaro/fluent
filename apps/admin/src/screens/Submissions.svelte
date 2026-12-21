<script lang="ts">
  /**
   * Submissions: expressions learners shared from their phones, to accept for the catalog or reject. The words only:
   * never who sent them (decision 0184).
   */
  import { wording } from '../lib/wording.ts';

  import type { SubmissionView, SubmissionsPage } from '@fluent/shared/api';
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
  let next = $state<string | null>(null);
  let total = $state<number | null>(null);
  let paging = $state(false);
  let filter = $state<Filter>('with_editor');

  /** 50 at a time (decision 0401): waiting ones oldest first, so the queue is worked from its start */
  const path = (status: Filter, before?: string) =>
    `/api/v1/admin/submissions?status=${status}${before ? `&before=${encodeURIComponent(before)}` : ''}`;

  /** A later answer never shows an older ask */
  let asked = 0;
  async function load(status: Filter) {
    const ask = ++asked;
    try {
      const page = await api<SubmissionsPage>(path(status));
      if (ask !== asked) return;
      ({ submissions, next, total } = page);
    } catch (err) {
      fail(err, () => load(filter));
    }
  }

  async function more() {
    if (!next || paging) return;
    paging = true;
    const ask = asked;
    try {
      const page = await api<SubmissionsPage>(path(filter, next));
      if (ask !== asked) return;
      submissions = [...submissions, ...page.submissions];
      next = page.next;
    } catch (err) {
      fail(err, more);
    } finally {
      paging = false;
    }
  }

  const note = $derived(
    filter === 'with_editor'
      ? `${plural(total ?? submissions.length, 'submission', 'submissions')}, the oldest first`
      : next
        ? `The newest ${submissions.length}`
        : plural(submissions.length, 'submission', 'submissions')
  );

  /** The questions before a decision, which cannot be taken back: accepting does not publish anything (0185) */
  const DECISIONS = {
    accepted: wording.accept,
    rejected: wording.reject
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

<Panel title={TITLES[filter]} {note}>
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
    <p class="empty" role="status">{wording.noSubmissions}</p>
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
    {#if next}
      <div class="more">
        <button class="button" disabled={paging} aria-busy={paging} onclick={more}>Show more</button>
      </div>
    {/if}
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
  .more {
    margin-top: 12px;
  }
  .decide {
    display: grid;
    width: min(100%, 15.5rem);
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 7rem), 1fr));
    gap: var(--inset);
  }
</style>
