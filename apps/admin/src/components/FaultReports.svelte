<script lang="ts" generics="T extends FaultExample">
  /**
   * Fault reports (decision 0481), newest first: when, who or which fault, the release and device, the cleaned
   * message, the places in that release's scripts and the last actions. Health shows one fault's, People one person's.
   */
  import type { FaultExample } from '@fluent/shared/api';
  import { joinMeta, META_SEPARATOR } from '@fluent/shared/typeset';
  import { formatDateInUtc } from '../lib/format.ts';
  import { issues } from '../lib/strings.ts';

  let {
    reports,
    lead = (r) => r.email
  }: {
    reports: T[];
    /** What names a report after its time: by default the account */ lead?: (r: T) => string;
  } = $props();
</script>

<ol class="reports">
  {#each reports as r, i (i)}
    <li>
      <div>
        <strong>{formatDateInUtc(r.at)}</strong>{META_SEPARATOR}{joinMeta([
          lead(r),
          `${issues.release} ${r.context.release ?? r.generation}`,
          r.context.os ?? r.context.platform,
          r.context.browser
        ])}
        {#if r.reported}{META_SEPARATOR}<strong>{issues.reported}</strong>{/if}
      </div>
      {#if r.message}<code>{r.message}</code>{/if}
      {#if r.frames.length}
        <details>
          <summary class="link">{issues.stack} ({r.frames.length})</summary>
          <ol>
            {#each r.frames as frame, j (j)}<li><code>{frame}</code></li>{/each}
          </ol>
        </details>
      {/if}
      {#if r.trail.length}
        <details>
          <summary class="link">{issues.trail} ({r.trail.length})</summary>
          <ol>
            {#each r.trail as [seconds, name], j (j)}
              <li>
                <code>{name}</code> <span class="meta">{issues.secondsBefore.replace('{n}', String(seconds))}</span>
              </li>
            {/each}
          </ol>
        </details>
      {/if}
    </li>
  {/each}
</ol>

<style>
  .reports {
    display: grid;
    gap: var(--pad);
    margin: 0;
    padding-inline-start: var(--gutter);
    white-space: normal;
  }
  code {
    font-size: var(--fs-footnote);
    overflow-wrap: break-word;
  }
</style>
