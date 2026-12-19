<script lang="ts">
  /** Preview the accent the learner will hear on cards. */
  import AudioRow from '../components/AudioRow.svelte';
  import { UK_RECORDINGS } from '../lib/audio.svelte.ts';
  import Icon from '../components/Icon.svelte';
  import MiniPlay from '../components/MiniPlay.svelte';
  import Segmented from '@fluent/shared/components/Segmented.svelte';
  import ToggleRow from '../components/ToggleRow.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { catalogCards } from '../lib/study/content.ts';
  import { fitText } from '@fluent/shared/fit-text';
  import { formatSpeed, t } from '../lib/i18n/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import { highlight } from '../lib/i18n/translations.svelte.ts';
  import { usage } from '../lib/usage/usage.ts';

  const sample = catalogCards().find((c) => c.t.toLowerCase() === 'tried and true') ?? catalogCards()[0];
  const parts = $derived(sample ? highlight(sample.x, sample.t) : null);
</script>

<div class="screen">
  <TopBar title={t('pronunciation')}>
    {#snippet left()}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back()}>
        <Icon name="back" size={28} />
      </button>{/snippet}
  </TopBar>
  <div class="surface">
    <div class="scroll">
      <!-- UK recordings are parked (decision 0010): no accent to choose until they are published (decision 0105) -->
      {#if UK_RECORDINGS}
        <h2 class="group-title">{t('preferredAccent')}</h2>
        <Segmented
          size="lg"
          label={t('preferredAccent')}
          value={settings.prefs.accent}
          onchange={(v) => settings.set('accent', v)}
          options={[
            { value: 'us', label: 'US' },
            { value: 'uk', label: 'UK' }
          ]}
        />
        <p class="caption note">{t('ukNote')}</p>
      {/if}
      <h2 class="group-title">{t('playbackSpeed')}</h2>
      <Segmented
        size="lg"
        label={t('playbackSpeed')}
        value={settings.prefs.speed}
        onchange={(v) => settings.set('speed', v)}
        options={([0.5, 0.75, 1] as const).map((rate) => ({ value: rate, label: formatSpeed(rate) }))}
      />
      <!-- Both off by default; each plays once per card, never again when the card turns back (decision 0059) -->
      <h2 class="group-title">{t('autoPlay')}</h2>
      <ul class="rows">
        <ToggleRow
          label={t('autoPlayExpression')}
          checked={settings.prefs.autoPlayExpression}
          onchange={(v) => {
            usage.count(v ? 'autoPlay.expressionOn' : 'autoPlay.expressionOff');
            void settings.set('autoPlayExpression', v);
          }}
        />
        <ToggleRow
          label={t('autoPlayMeaning')}
          note={settings.prefs.explanations === 'en' ? undefined : t('autoPlayMeaningEnglish')}
          checked={settings.prefs.autoPlayMeaning}
          onchange={(v) => {
            usage.count(v ? 'autoPlay.meaningOn' : 'autoPlay.meaningOff');
            void settings.set('autoPlayMeaning', v);
          }}
        />
      </ul>
      <p class="caption note">
        {t(settings.prefs.autoPlayExpression || settings.prefs.autoPlayMeaning ? 'autoPlayNote' : 'manualPlay')}
      </p>
      <hr class="divider sep" />
      {#if sample}
        <p class="caption kicker">{t('preview')}</p>
        <h3 class="preview whole-words" lang="en" use:fitText={{ min: 0.7, text: sample.t }}>{sample.t}</h3>
        <AudioRow cardId={sample.i} />
        <hr class="divider sep" />
        <div class="playable">
          <p class="meaning" lang="en">{sample.m}</p>
          <MiniPlay cardId={sample.i} slot="meaning" label={t('playMeaning')} />
        </div>
        <div class="playable">
          <p class="example" lang="en">
            {#if parts}{parts.before}<strong>{parts.match}</strong>{parts.after}{:else}{sample.x}{/if}
          </p>
          <MiniPlay cardId={sample.i} slot="example" label={t('playExample')} />
        </div>
      {/if}
    </div>
  </div>
</div>

<style>
  .sep {
    margin: 30px 0 22px;
  }
  .kicker {
    margin: 0;
  }
  .preview {
    margin: 4px 0 20px;
    font-size: calc(var(--fs-display-sm) * var(--fit, 1));
    font-weight: 700;
    letter-spacing: var(--track-display);
    line-height: 1.06;
  }
  .example {
    color: var(--ink-2);
  }
  .example strong {
    color: var(--accent-text);
  }
</style>
