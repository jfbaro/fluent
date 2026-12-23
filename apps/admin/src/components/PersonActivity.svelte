<script lang="ts">
  /**
   * One person's last 7 days (decision 0482), loaded when opened: each phone's day as counts and their fault reports
   * (0481). Never a card, a rating or a note.
   */
  import type { PersonActivity } from '@fluent/shared/api';
  import { joinMeta } from '@fluent/shared/typeset';
  import { formatCount } from '../lib/format.ts';
  import { issues } from '../lib/strings.ts';
  import FaultReports from './FaultReports.svelte';
  import PersonDetails from './PersonDetails.svelte';

  let { id }: { id: string } = $props();
</script>

<PersonDetails title={issues.lastWeek} path="/api/v1/admin/users/{id}/activity">
  {#snippet children(activity: PersonActivity)}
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
  {/snippet}
</PersonDetails>

<style>
  .days {
    display: grid;
    gap: 8px;
    margin: 0 0 var(--pad);
    padding: 0;
    list-style: none;
  }
</style>
