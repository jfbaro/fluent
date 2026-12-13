<script lang="ts">
  /**
   * Listen's three choices (decision 0050): time to think, playback speed and guidance. The same controls on the
   * setup screen, in Settings › Listen and in the player's options; each change is saved at once.
   */
  import Segmented from '@fluent/shared/components/Segmented.svelte';
  import { formatSpeed, t } from '../lib/i18n.svelte.ts';
  import { guidanceFor, SPEED_CHOICES, THINK_CHOICES, type Guidance } from '../lib/listen-choices.ts';
  import { settings, type Preferences } from '../lib/settings.svelte.ts';

  let { onchange, pending = false }: { onchange?: () => void; pending?: boolean } = $props();

  const p = $derived(settings.prefs);
  const guidance = $derived(guidanceFor(p.listenGuidance, p.listenIntroHeard));

  async function choose<K extends 'listenThink' | 'listenSpeed' | 'listenGuidance'>(key: K, value: Preferences[K]) {
    await settings.set(key, value);
    onchange?.();
  }
</script>

<h2 class="group-title">{t('timeToThink')}</h2>
<Segmented
  size="lg"
  label={t('timeToThink')}
  value={p.listenThink}
  onchange={(v) => choose('listenThink', v)}
  options={THINK_CHOICES.map((n) => ({ value: n, label: t('secondsShort', { n }) }))}
/>
<p class="caption note">{t('timeToThinkHint')}</p>

<h2 class="group-title">{t('playbackSpeed')}</h2>
<Segmented
  size="lg"
  label={t('playbackSpeed')}
  value={p.listenSpeed}
  onchange={(v) => choose('listenSpeed', v)}
  options={SPEED_CHOICES.map((r) => ({ value: r, label: formatSpeed(r) }))}
/>

<h2 class="group-title">{t('guidance')}</h2>
<Segmented
  size="lg"
  label={t('guidance')}
  value={guidance}
  onchange={(v: Guidance) => choose('listenGuidance', v)}
  options={[
    { value: 'guided', label: t('guided') },
    { value: 'minimal', label: t('minimal') }
  ]}
/>
<p class="caption note">{guidance === 'guided' ? t('guidedHint') : t('minimalHint')}</p>
{#if pending}<p class="caption pending" role="status">{t('nextExpressionChange')}</p>{/if}

<style>
  .note {
    margin: 12px 0 0;
  }
  .pending {
    margin: 18px 0 0;
    color: var(--accent);
    font-weight: 600;
  }
</style>
