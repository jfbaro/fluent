<script lang="ts">
  /**
   * "Don't ask me again" under a question in a sheet: a switch row, like every other on-or-off choice in Fluent. The
   * question asks again until it is on (Hide card, decision 0070; Send to the editor, decision 0184).
   */
  import ToggleRow from './ToggleRow.svelte';
  import { t } from '../lib/i18n/i18n.svelte.ts';

  let { checked = $bindable(false) }: { checked?: boolean } = $props();
</script>

<ul class="rows">
  <ToggleRow label={t('dontAskAgain')} {checked} onchange={(value) => (checked = value)} />
</ul>

<style>
  /* One row in a sheet: a hairline above as well as below, so it reads as a setting and not as more text */
  .rows {
    border-top: 1px solid var(--line);
  }
</style>
