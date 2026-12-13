<script lang="ts">
  import AudioRow from '../components/AudioRow.svelte';
  import Icon from '../components/Icon.svelte';
  import MiniPlay from '../components/MiniPlay.svelte';
  import Segmented from '../components/Segmented.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { catalogCards } from '../lib/content.ts';
  import { t } from '../lib/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import { highlight } from '../lib/translations.svelte.ts';

  const sample = catalogCards().find((c) => c.t.toLowerCase() === 'tried and true') ?? catalogCards()[0];
  const parts = sample ? highlight(sample.x, sample.t) : null;
</script>

<div class="screen">
  <TopBar title={t('pronunciation')}>
    {#snippet left()}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back()}>
        <Icon name="back" size={28} />
      </button>{/snippet}
  </TopBar>
  <div class="surface">
    <div class="scroll">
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
      <!-- UK recordings are parked (decision 0010): say plainly what plays now -->
      <p class="caption note">{t('ukNote')}</p>
      <h2 class="group-title">{t('playbackSpeed')}</h2>
      <Segmented
        size="lg"
        label={t('playbackSpeed')}
        value={settings.prefs.speed}
        onchange={(v) => settings.set('speed', v)}
        options={[
          { value: 0.5, label: '0.5×' },
          { value: 0.75, label: '0.75×' },
          { value: 1, label: '1×' }
        ]}
      />
      <hr class="divider sep" />
      {#if sample}
        <p class="caption">{t('preview')}</p>
        <h3 class="preview" lang="en">{sample.t}</h3>
        <AudioRow cardId={sample.i} />
        <hr class="divider sep" />
        <div class="line">
          <p class="meaning">{sample.m}</p>
          <MiniPlay cardId={sample.i} slot="meaning" label={t('playMeaning')} />
        </div>
        <div class="line">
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
  .note {
    margin: 12px 0 6px;
  }
  .sep {
    margin: 30px 0 22px;
  }
  .preview {
    margin: 4px 0 20px;
    font-size: var(--fs-display-sm);
    font-weight: 800;
    letter-spacing: -0.03em;
    line-height: 1.05;
  }
  .line {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 16px;
    margin-bottom: 22px;
  }
  .meaning,
  .example {
    margin: 0;
    font-size: var(--fs-reading);
    line-height: 1.38;
  }
  .example {
    color: var(--ink-2);
  }
  .example strong {
    color: var(--accent-text);
  }
</style>
