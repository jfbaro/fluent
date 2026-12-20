<script lang="ts">
  /**
   * Listen's choices (decisions 0050 and 0099): time to think, playback speed, guidance and the order of the missed
   * expressions. The same controls on the setup screen and in Settings › Listen; each change is saved at once.
   */
  import Segmented from '@fluent/shared/components/Segmented.svelte';
  import { formatSpeed, t } from '../lib/i18n/i18n.svelte.ts';
  import { guidanceFor, SPEED_CHOICES, THINK_CHOICES, type Guidance } from '../lib/listen/listen-choices.ts';
  import { settings, type Preferences } from '../lib/settings.svelte.ts';

  let { onchange, compact = false }: { onchange?: () => void; compact?: boolean } = $props();

  const p = $derived(settings.prefs);
  const guidance = $derived(guidanceFor(p.listenGuidance, p.listenIntroHeard));

  async function choose<K extends 'listenThink' | 'listenSpeed' | 'listenGuidance' | 'listenShuffle'>(
    key: K,
    value: Preferences[K]
  ) {
    await settings.set(key, value);
    onchange?.();
  }
</script>

{#snippet title(label: string)}
  {#if compact}
    <h3 class="field-label">{label}</h3>
  {:else}
    <h2 class="group-title">{label}</h2>
  {/if}
{/snippet}

{@render title(t('timeToThink'))}
<Segmented
  label={t('timeToThink')}
  value={p.listenThink}
  onchange={(v) => choose('listenThink', v)}
  options={THINK_CHOICES.map((n) => ({ value: n, label: t('secondsShort', { n }) }))}
/>
{#if !compact}<p class="caption note">{t('timeToThinkHint')}</p>{/if}

{@render title(t('playbackSpeed'))}
<Segmented
  label={t('playbackSpeed')}
  value={p.listenSpeed}
  onchange={(v) => choose('listenSpeed', v)}
  options={SPEED_CHOICES.map((r) => ({ value: r, label: formatSpeed(r) }))}
/>

{@render title(t('guidance'))}
<Segmented
  label={t('guidance')}
  value={guidance}
  onchange={(v: Guidance) => choose('listenGuidance', v)}
  options={[
    { value: 'guided', label: t('guided') },
    { value: 'minimal', label: t('minimal') }
  ]}
/>
{#if !compact}<p class="caption note">{guidance === 'guided' ? t('guidedHint') : t('minimalHint')}</p>{/if}

{@render title(t('missedOrder'))}
<Segmented
  label={t('missedOrder')}
  value={p.listenShuffle ? 'shuffle' : 'hardest'}
  onchange={(v: 'hardest' | 'shuffle') => choose('listenShuffle', v === 'shuffle')}
  options={[
    { value: 'hardest', label: t('hardestFirst') },
    { value: 'shuffle', label: t('shuffle') }
  ]}
/>
{#if !compact}<p class="caption note">{t('missedOrderHint')}</p>{/if}

<style>
  .field-label {
    margin-top: var(--text-gap);
  }
</style>
