<script lang="ts">
  /** Settings › Reminders (decision 0024): how often this phone is reminded to study, by Web Push. */
  import Icon from '../components/Icon.svelte';
  import InstallSteps from '../components/InstallSteps.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { toast } from '../components/Toast.svelte';
  import { homeScreen } from '../lib/home-screen.svelte.ts';
  import { t } from '../lib/i18n.svelte.ts';
  import { reminders, type ReminderChoice } from '../lib/reminders.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { usage } from '../lib/usage.ts';

  const options: { value: ReminderChoice; label: () => string }[] = [
    { value: 'off', label: () => t('remindersOff') },
    { value: 'daily', label: () => t('remindersDaily') },
    { value: 'weekly', label: () => t('remindersWeekly') },
    { value: 'monthly', label: () => t('remindersMonthly') }
  ];
  let busy = $state(false);
  let stepsOpen = $state(false);

  $effect(() => void reminders.prepare());

  async function pick(value: ReminderChoice) {
    if (busy || value === reminders.choice) return;
    if (value === 'off') return reminders.turnOff();
    busy = true;
    const result = await reminders.turnOn(value);
    busy = false;
    if (result === 'denied') toast(t('remindersDenied'));
    else if (result === 'failed') toast(t('remindersFailed'));
  }

  function showSteps() {
    stepsOpen = true;
    usage.count('install.guide');
  }
</script>

<div class="screen">
  <TopBar title={t('reminders')}>
    {#snippet left()}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back()}>
        <Icon name="back" size={28} />
      </button>{/snippet}
  </TopBar>
  <div class="surface">
    <div class="scroll">
      {#if reminders.supported}
        <ul class="rows" role="radiogroup" aria-label={t('reminders')} aria-busy={busy}>
          {#each options as o (o.value)}
            {@const selected = reminders.choice === o.value}
            <li role="none">
              <button class="row" role="radio" aria-checked={selected} onclick={() => pick(o.value)}>
                <span class="grow">{o.label()}</span>
                {#if selected}<span class="tick"><Icon name="check" size={24} stroke={2.4} /></span>{/if}
              </button>
            </li>
          {/each}
        </ul>
      {:else if homeScreen.way === 'ios'}
        <p class="note">{t('remindersInstallFirst')}</p>
        <button class="btn-secondary" onclick={showSteps}>{t('showMe')}</button>
      {:else}
        <p class="note">{t('remindersUnavailable')}</p>
      {/if}
    </div>
  </div>
</div>

<InstallSteps open={stepsOpen} onclose={() => (stepsOpen = false)} />

<style>
  .row {
    min-height: 54px;
    padding: 8px 0;
    font-size: var(--fs-row);
  }
  .tick {
    color: var(--accent-text);
  }
  .note {
    margin: 16px 4px;
    font-size: var(--fs-footnote);
    color: var(--ink-2);
    line-height: 1.4;
  }
</style>
