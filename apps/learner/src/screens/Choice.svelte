<script lang="ts">
  /**
   * Settings pages of choices (appearance and language, explanations, new cards per day): lists of options with one
   * chosen, and on Explanations in English the switch of Translation assistance (decision 0118).
   */
  import { radioGroup } from '@fluent/shared/radio-group';
  import { NEW_PER_DAY_CHOICES } from '@fluent/shared/fsrs-settings';
  import Icon from '../components/Icon.svelte';
  import ToggleRow from '../components/ToggleRow.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { LANGUAGE_NAMES, t, uiLanguage } from '../lib/i18n.svelte.ts';
  import { assistedChoices } from '../lib/interface-language.ts';
  import { router } from '../lib/router.svelte.ts';
  import { assistedLanguage, settings, translateLanguage, type Preferences } from '../lib/settings.svelte.ts';
  import { study } from '../lib/study.svelte.ts';

  let { kind }: { kind: 'appearance' | 'interface' | 'explanations' | 'new-cards' } = $props();

  type Section = {
    title?: string;
    key: keyof Preferences;
    options: { value: string | number; label: string }[];
    /** The option shown as chosen, when it is not simply the preference's value */
    chosen?: string | number;
    /** A line of explanation under the list */
    note?: string;
    /** A switch above the list, which the list follows: shown only while it is on (Translation assistance, 0118) */
    switch?: { label: string; note: string; on: boolean; onchange: (on: boolean) => void };
  };

  const sections = $derived.by((): { title: string; sections: Section[] } => {
    const langs = ['en', 'pt-BR', 'es', 'fr'].map((v) => ({ value: v, label: LANGUAGE_NAMES[v]! }));
    // Appearance and the interface language are one screen, Appearance & language, reached by either path
    if (kind === 'appearance' || kind === 'interface')
      return {
        title: t('appearanceLanguage'),
        sections: [
          {
            title: t('appearance'),
            key: 'appearance',
            note: t('appearanceNote'),
            options: [
              { value: 'auto', label: t('automatic') },
              { value: 'day', label: t('day') },
              { value: 'night', label: t('night') }
            ]
          },
          {
            title: t('interfaceLanguage'),
            key: 'interface',
            options: [{ value: 'auto', label: t('deviceLanguage') }, ...langs]
          }
        ]
      };
    if (kind === 'explanations') {
      const shown = translateLanguage();
      const meanings: Section = { title: t('meaningLanguage'), key: 'explanations', options: langs };
      // In English, Translate is Translation assistance: off until switched on, then Portuguese or Spanish (0118)
      if (uiLanguage() === 'en')
        return {
          title: t('explanations'),
          sections: [
            meanings,
            {
              title: t('translateTo'),
              key: 'translateTo',
              options: assistedChoices(shown).map((v) => ({ value: v, label: LANGUAGE_NAMES[v]! })),
              chosen: shown ?? undefined,
              switch: {
                label: t('translationAssistance'),
                note: t('translationAssistanceNote'),
                on: !!shown,
                onchange: (on) =>
                  void (on ? settings.chooseTranslation(assistedLanguage()) : settings.clearTranslationChoice())
              }
            }
          ]
        };
      return {
        title: t('explanations'),
        sections: [
          meanings,
          {
            // Follows the learner's own language until one is picked here, and is off without one (decision 0093)
            title: t('translateTo'),
            key: 'translateTo',
            options: [...langs.slice(1), { value: 'off', label: t('dontTranslate') }],
            chosen: shown ?? 'off'
          }
        ]
      };
    }
    return {
      title: t('newCardsPerDay'),
      sections: [
        {
          key: 'newPerDay',
          options: NEW_PER_DAY_CHOICES.map((n) => ({
            value: n,
            label: n === 0 ? '0 · ' + t('reviewsOnly') : String(n)
          }))
        }
      ]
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
        {#if s.switch}
          <ul class="rows switch">
            <ToggleRow label={s.switch.label} note={s.switch.note} checked={s.switch.on} onchange={s.switch.onchange} />
          </ul>
        {/if}
        {#if !s.switch || s.switch.on}
          {#if s.title}<h2 class="group-title">{s.title}</h2>{/if}
          <ul class="rows" role="radiogroup" aria-label={s.title ?? sections.title} use:radioGroup>
            {#each s.options as o (o.value)}
              {@const selected = (s.chosen ?? settings.prefs[s.key]) === o.value}
              <li role="none">
                <button class="row" role="radio" aria-checked={selected} onclick={() => pick(s.key, o.value)}>
                  <span
                    class="grow"
                    lang={typeof o.value === 'string' && LANGUAGE_NAMES[o.value] === o.label ? o.value : undefined}
                  >
                    {o.label}
                  </span>
                  {#if selected}<span class="tick"><Icon name="check" size={24} stroke={2.4} /></span>{/if}
                </button>
              </li>
            {/each}
          </ul>
          {#if s.note}<p class="caption note">{s.note}</p>{/if}
        {/if}
      {/each}
    </div>
  </div>
</div>

<style>
  .note {
    margin: 14px 4px 0;
  }
  .row {
    min-height: 60px;
    font-size: var(--fs-row);
  }
  /* A switch stands apart from the list above it, as the other settings screens do */
  .switch {
    margin-top: 26px;
  }
  .switch :global(.row) {
    min-height: 60px;
  }
</style>
