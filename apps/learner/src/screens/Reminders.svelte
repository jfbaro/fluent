<script lang="ts">
  /**
   * Settings › Reminders (decisions 0024, 0112): off, after a day without studying, or every week, by Web Push. Off
   * until the learner picks one here; nothing else offers them.
   */
  import { radioGroup } from '@fluent/shared/radio-group';
  import Icon from '../components/Icon.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { toast } from '../components/Toast.svelte';
  import { homeScreen } from '../lib/home-screen.svelte.ts';
  import { t } from '../lib/i18n.svelte.ts';
  import { REMINDER_CHOICES, reminders, type ReminderChoice } from '../lib/reminders.svelte.ts';
  import { router } from '../lib/router.svelte.ts';

  const LABELS = { off: 'remindersOff', daily: 'remindersAfterADay', weekly: 'remindersWeekly' } as const;
  let busy = $state(false);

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
        <ul
          class="rows"
          role="radiogroup"
          aria-label={t('reminders')}
          aria-busy={busy}
          use:radioGroup={{ choose: false }}
        >
          {#each REMINDER_CHOICES as value (value)}
            {@const selected = reminders.choice === value}
            <li role="none">
              <button class="row" role="radio" aria-checked={selected} onclick={() => pick(value)}>
                <span class="grow">{t(LABELS[value as keyof typeof LABELS])}</span>
                {#if selected}<span class="tick"><Icon name="check" size={24} stroke={2.4} /></span>{/if}
              </button>
            </li>
          {/each}
        </ul>
        <p class="note">{t('remindersAfterADayNote')}</p>
      {:else if homeScreen.way === 'ios'}
        <p class="note">{t('remindersInstallFirst')}</p>
        <button class="btn-secondary" onclick={() => homeScreen.showGuide()}>{t('showMe')}</button>
      {:else}
        <p class="note">{t('remindersUnavailable')}</p>
      {/if}
    </div>
  </div>
</div>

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
