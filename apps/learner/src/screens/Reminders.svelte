<script lang="ts">
  /**
   * Settings › Reminders (decisions 0024, 0112): off, after a day without studying, or every week, by Web Push. Off
   * until the learner picks one here; nothing else offers them. Whatever stops them is said on the screen and stays
   * there (decision 0139): notifications refused by the phone, a choice that could not be saved, Fluent not yet on the
   * iPhone's Home Screen, or a browser or phone without Web Push.
   */
  import { radioGroup } from '@fluent/shared/radio-group';
  import Icon from '../components/Icon.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { homeScreen } from '../lib/home-screen.svelte.ts';
  import { t } from '../lib/i18n.svelte.ts';
  import { standalone } from '../lib/platform.ts';
  import { REMINDER_CHOICES, reminders, type ReminderChoice } from '../lib/reminders.svelte.ts';
  import { router } from '../lib/router.svelte.ts';

  const LABELS = { off: 'remindersOff', daily: 'remindersAfterADay', weekly: 'remindersWeekly' } as const;
  const PROBLEMS = { denied: 'remindersDenied', failed: 'remindersFailed' } as const;
  let busy = $state(false);
  /** Why the last choice did not take, until one does; a phone that refused notifications before says so at once */
  let problem = $state<keyof typeof PROBLEMS | null>(reminders.refused ? 'denied' : null);

  $effect(() => void reminders.prepare());

  async function pick(value: ReminderChoice) {
    if (busy || value === reminders.choice) return;
    if (value === 'off') {
      problem = reminders.refused ? 'denied' : null;
      return reminders.turnOff();
    }
    busy = true;
    const result = await reminders.turnOn(value);
    busy = false;
    problem = result === 'on' ? null : result;
  }
</script>

<div class="screen">
  <TopBar title={t('reminders')}>
    {#snippet left()}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back()}>
        <Icon name="back" size={28} />
      </button>{/snippet}
  </TopBar>
  <div class="surface">
    {#if reminders.supported}
      <div class="scroll">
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
        <!-- Present before anything goes wrong, so a reader hears the sentence when it appears -->
        <div class="problem-slot" role="status">
          {#if problem}<p class="problem">
              <span class="mark" aria-hidden="true"><Icon name="alert" size={20} stroke={2.2} /></span>
              <span>{t(PROBLEMS[problem])}</span>
            </p>{/if}
        </div>
        <p class="note">{t('remindersAfterADayNote')}</p>
      </div>
    {:else}
      <!-- Nothing to choose here: one plain state, how to get reminders where there is a way, and back to Study -->
      <div class="scroll state">
        <span class="state-mark" aria-hidden="true"><Icon name="bell" size={34} /></span>
        <p class="body">
          {t(
            homeScreen.way === 'ios'
              ? 'remindersInstallFirst'
              : standalone()
                ? 'remindersUnavailableHere'
                : 'remindersUnavailable'
          )}
        </p>
      </div>
      <div class="foot">
        {#if homeScreen.way === 'ios'}<button class="btn-primary" onclick={() => homeScreen.showGuide()}>
            {t('showMe')}
          </button>{/if}
        <button class="btn-secondary" onclick={() => router.toTab('/')}>{t('goToStudy')}</button>
      </div>
    {/if}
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
  .problem {
    display: flex;
    gap: 10px;
    margin: 18px 4px 0;
    font-size: var(--fs-callout);
    line-height: 1.4;
  }
  .mark {
    flex: none;
    margin-top: 1px;
    color: var(--accent-text);
  }
  .note {
    margin: 16px 4px;
    font-size: var(--fs-footnote);
    color: var(--ink-2);
    line-height: 1.4;
  }
  .state {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .body {
    margin: 0;
    font-size: var(--fs-callout);
    line-height: 1.45;
  }
</style>
