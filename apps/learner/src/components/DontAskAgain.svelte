<script lang="ts">
  /**
   * "Don't ask me again" under a question in a sheet: a checkbox drawn as a box that fills with a check. The
   * question asks again until it is ticked (Hide card, decision 0070; Send to the editor, decision 0132).
   */
  import Icon from './Icon.svelte';
  import { t } from '../lib/i18n.svelte.ts';

  let { checked = $bindable(false) }: { checked?: boolean } = $props();
</script>

<label class="check">
  <input type="checkbox" bind:checked />
  <span class="box" aria-hidden="true"><Icon name="check" size={18} stroke={2.6} /></span>
  {t('dontAskAgain')}
</label>

<style>
  .check {
    position: relative;
    display: flex;
    align-items: center;
    gap: 14px;
    font-size: var(--fs-row);
    min-height: var(--tap);
  }
  .check input {
    position: absolute;
    opacity: 0;
    width: 28px;
    height: 28px;
    margin: 0;
  }
  .box {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border-radius: 7px;
    border: 2px solid var(--ink-3);
    color: transparent;
    transition:
      background var(--dur-fast),
      border-color var(--dur-fast);
  }
  .check input:checked + .box {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--accent-ink);
  }
  .check input:focus-visible + .box {
    outline: 2.5px solid var(--accent);
    outline-offset: 2px;
  }
</style>
