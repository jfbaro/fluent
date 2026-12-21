<script lang="ts">
  /**
   * The invitation rules form (decision 0212): first seats, days, window, award and cap, checked before they are saved.
   */
  import { untrack } from 'svelte';
  import { validRules, type InvitationRules } from '@fluent/shared/invitations';
  import { invitations as text } from '../lib/invitation-copy.ts';
  import Panel from './Panel.svelte';
  let { value, save }: { value: InvitationRules; save: (next: InvitationRules) => Promise<void> } = $props();
  let rules = $state(untrack(() => ({ ...value })));
  const names = ['initial', 'days', 'window', 'award', 'cap'] as const;
  let saving = $state(false);
  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!validRules(rules) || saving) return;
    saving = true;
    try {
      await save({ ...rules });
    } finally {
      saving = false;
    }
  }
</script>

<Panel title={text.rules} note={text.forward}>
  <form onsubmit={submit}>
    <div class="numbers">
      {#each names as key}
        {@const days = key === 'days' || key === 'window'}
        <label class="labelled">
          {text[key]}
          <input
            class="field"
            name={key}
            type="number"
            inputmode="numeric"
            required
            min={days ? 1 : 0}
            max={days ? 90 : 100}
            bind:value={rules[key]}
          />
        </label>
      {/each}
    </div>
    <p class="note">{text.explain}</p>
    {#if !validRules(rules)}<p role="alert">{text.invalid}</p>{/if}
    <button class="button primary" disabled={!validRules(rules) || saving || names.every((k) => value[k] === rules[k])}>
      {text.save}
    </button>
  </form>
</Panel>

<style>
  form,
  .numbers {
    display: grid;
    gap: 16px;
  }
  .numbers {
    grid-template-columns: repeat(auto-fit, minmax(min(10rem, 100%), 1fr));
    align-items: end;
  }
  button {
    justify-self: start;
  }
</style>
