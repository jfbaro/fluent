<script lang="ts">
  /** Generic single-choice settings page (appearance, interface, explanations, new cards per day). */
  import { NEW_PER_DAY_CHOICES } from '@fluent/shared/fsrs-settings';
  import Icon from '../components/Icon.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { LANGUAGE_NAMES, t } from '../lib/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings, translateLanguage, type Preferences } from '../lib/settings.svelte.ts';
  import { study } from '../lib/study.svelte.ts';

  let { kind }: { kind: 'appearance' | 'interface' | 'explanations' | 'new-cards' } = $props();

  type Section = {
    title?: string;
    key: keyof Preferences;
    options: { value: string | number; label: string }[];
    /** The option shown as chosen, when it is not simply the preference's value */
    chosen?: string | number;
  };

  const sections = $derived.by((): { title: string; sections: Section[] } => {
    const langs = ['en', 'pt-BR', 'es', 'fr'].map((v) => ({ value: v, label: LANGUAGE_NAMES[v]! }));
    if (kind === 'appearance')
      return {
        title: t('appearance'),
        sections: [
          {
            key: 'appearance',
            options: [
              { value: 'auto', label: t('automatic') },
              { value: 'day', label: t('day') },
              { value: 'night', label: t('night') }
            ]
          }
        ]
      };
    if (kind === 'interface')
      return {
        title: t('interface'),
        sections: [{ key: 'interface', options: [{ value: 'auto', label: t('deviceLanguage') }, ...langs] }]
      };
    if (kind === 'explanations')
      return {
        title: t('explanations'),
        sections: [
          { title: t('meaningLanguage'), key: 'explanations', options: langs },
          {
            // Follows the learner's own language until one is picked here, and is off without one (decision 0093)
            title: t('translateTo'),
            key: 'translateTo',
            options: [...langs.slice(1), { value: 'off', label: t('dontTranslate') }],
            chosen: translateLanguage() ?? 'off'
          }
        ]
      };
    return {
      title: t('newCardsPerDay'),
      sections: [{ key: 'newPerDay', options: NEW_PER_DAY_CHOICES.map((n) => ({ value: n, label: String(n) })) }]
    };
  });

  async function pick(key: keyof Preferences, value: string | number) {
    if (key === 'newPerDay') await study.setNewPerDay(value as number);
    else if (key === 'translateTo') await settings.chooseTranslation(value as Preferences['translateTo']);
    else await settings.set(key, value as never);
  }
</script>

<div class="screen">
  <TopBar title={sections.title}>
    {#snippet left()}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back()}>
        <Icon name="back" size={28} />
      </button>{/snippet}
  </TopBar>
  <div class="surface">
    <div class="scroll">
      {#each sections.sections as s (s.key)}
        {#if s.title}<h2 class="group-title">{s.title}</h2>{/if}
        <ul class="rows" role="radiogroup" aria-label={s.title ?? sections.title}>
          {#each s.options as o (o.value)}
            {@const selected = (s.chosen ?? settings.prefs[s.key]) === o.value}
            <li role="none">
              <button class="row" role="radio" aria-checked={selected} onclick={() => pick(s.key, o.value)}>
                <span class="grow">{o.label}</span>
                {#if selected}<span class="tick"><Icon name="check" size={24} stroke={2.4} /></span>{/if}
              </button>
            </li>
          {/each}
        </ul>
      {/each}
    </div>
  </div>
</div>

<style>
  .row {
    min-height: 60px;
    font-size: var(--fs-row);
  }
</style>
