<script lang="ts">
  /**
   * Listen's choices (decisions 0050 and 0099): time to think, playback speed, guidance and the order of the missed
   * expressions. The same controls on the setup screen and in Settings › Listen; each change is saved at once. The
   * player's two buttons open only their own control (`only`), so a tap on the speed shows the speed and nothing else.
   */
  import Segmented from '@fluent/shared/components/Segmented.svelte';
  import { formatSpeed, t } from '../lib/i18n.svelte.ts';
  import { guidanceFor, SPEED_CHOICES, THINK_CHOICES, type Guidance } from '../lib/listen-choices.ts';
  import { settings, type Preferences } from '../lib/settings.svelte.ts';

  let {
    onchange,
    pending = false,
    only
  }: { onchange?: () => void; pending?: boolean; only?: 'think' | 'speed' } = $props();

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

{#if !only || only === 'think'}
  <h2 class="group-title">{t('timeToThink')}</h2>
  <Segmented
    size="lg"
    label={t('timeToThink')}
    value={p.listenThink}
    onchange={(v) => choose('listenThink', v)}
    options={THINK_CHOICES.map((n) => ({ value: n, label: t('secondsShort', { n }) }))}
  />
  <p class="caption note">{t('timeToThinkHint')}</p>
{/if}

{#if !only || only === 'speed'}
  <h2 class="group-title">{t('playbackSpeed')}</h2>
  <Segmented
    size="lg"
    label={t('playbackSpeed')}
    value={p.listenSpeed}
    onchange={(v) => choose('listenSpeed', v)}
    options={SPEED_CHOICES.map((r) => ({ value: r, label: formatSpeed(r) }))}
  />
{/if}

{#if !only}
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

  <h2 class="group-title">{t('missedOrder')}</h2>
  <Segmented
    size="lg"
    label={t('missedOrder')}
    value={p.listenShuffle ? 'shuffle' : 'hardest'}
    onchange={(v: 'hardest' | 'shuffle') => choose('listenShuffle', v === 'shuffle')}
    options={[
      { value: 'hardest', label: t('hardestFirst') },
      { value: 'shuffle', label: t('shuffle') }
    ]}
  />
  <p class="caption note">{t('missedOrderHint')}</p>
{/if}
{#if pending && only !== 'speed'}<p class="caption pending" role="status">{t('nextExpressionChange')}</p>{/if}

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
