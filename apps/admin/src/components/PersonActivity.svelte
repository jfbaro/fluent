<script lang="ts">
  /**
   * One person's last 7 days (decision 0482), loaded when opened: each phone's day as counts and their fault reports
   * (0481). Never a card, a rating or a note.
   */
  import type { PersonActivity } from '@fluent/shared/api';
  import { joinMeta } from '@fluent/shared/typeset';
  import { api } from '../lib/api.ts';
  import { formatCount } from '../lib/format.ts';
  import { fail } from '../lib/session.svelte.ts';
  import { issues } from '../lib/strings.ts';
  import FaultReports from './FaultReports.svelte';

  let { id }: { id: string } = $props();
  let activity = $state<PersonActivity>();
  let pending = $state(false);

  async function load(person: string) {
    pending = true;
    try {
      activity = await api<PersonActivity>(`/api/v1/admin/users/${person}/activity`);
    } catch (err) {
      fail(err, () => load(person));
    } finally {
      pending = false;
    }
  }
</script>

<details
  ontoggle={(e) => {
    if (e.currentTarget.open && !pending) void load(id);
  }}
>
  <summary>{issues.lastWeek}</summary>
  {#if activity}
    {#if !activity.days.length && !activity.reports.length}
      <p>{issues.noActivity}</p>
    {:else}
      <p class="meta">{issues.personNote}</p>
      <ul class="days">
        {#each activity.days as d, i (i)}
          <li>
            <strong>{d.day}</strong>
            {joinMeta([
              `${issues.sessions} ${formatCount(d.sessions)}`,
              `${formatCount(d.activeMinutes)} ${issues.activeMinutes}`,
              d.faults ? `${formatCount(d.faults)} ${issues.faultCount}` : null,
              d.release,
              d.device
            ])}
            {#if d.screens.length}
              <div class="meta">
                {issues.screensOpened}: {joinMeta(d.screens.map(([name, n]) => `${name} ${formatCount(n)}`))}
              </div>
            {/if}
          </li>
        {/each}
      </ul>
      {#if activity.reports.length}
        <FaultReports reports={activity.reports} lead={(r) => joinMeta([r.kind, r.name, r.where])} />
      {/if}
    {/if}
  {/if}
</details>

<style>
  details {
    font-size: var(--fs-footnote);
    white-space: normal;
  }
  summary {
    cursor: pointer;
    line-height: var(--tap);
    color: var(--accent-text);
  }
  p {
    margin-bottom: 8px;
  }
  .days {
    display: grid;
    gap: 8px;
    margin: 0 0 var(--pad);
    padding: 0;
    list-style: none;
  }
</style>
