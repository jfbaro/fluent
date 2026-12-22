<script lang="ts">
  /**
   * Settings › Listen: whether a tap on Listen opens it already playing (decision 0533), then time to think, playback
   * speed, guidance and the order of the missed expressions (decisions 0050, 0099 and 0144). Each change is saved at
   * once; the player takes them up when the learner goes back to it.
   */
  import Segmented from '@fluent/shared/components/Segmented.svelte';
  import Icon from '../components/Icon.svelte';
  import ToggleRow from '../components/ToggleRow.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { formatSpeed, t } from '../lib/i18n/i18n.svelte.ts';
  import { guidanceFor, SPEED_CHOICES, THINK_CHOICES, type Guidance } from '../lib/listen/listen-choices.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';

  const p = $derived(settings.prefs);
  const guidance = $derived(guidanceFor(p.listenGuidance, p.listenIntroHeard));
</script>

<div class="screen">
  <TopBar title={t('listenSettings')}>
    {#snippet left()}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back()}>
        <Icon name="back" size={28} />
      </button>{/snippet}
  </TopBar>
  <div class="surface">
    <div class="scroll">
      <ul class="rows">
        <ToggleRow
          label={t('listenAutoPlay')}
          note={t('listenAutoPlayHint')}
          checked={p.listenAutoPlay}
          onchange={(on) => settings.set('listenAutoPlay', on)}
        />
      </ul>

      <h2 class="group-title">{t('timeToThink')}</h2>
      <Segmented
        label={t('timeToThink')}
        value={p.listenThink}
        onchange={(v) => settings.set('listenThink', v)}
        options={THINK_CHOICES.map((n) => ({ value: n, label: t('secondsShort', { n }) }))}
      />
      <p class="caption note">{t('timeToThinkHint')}</p>

      <h2 class="group-title">{t('playbackSpeed')}</h2>
      <Segmented
        label={t('playbackSpeed')}
        value={p.listenSpeed}
        onchange={(v) => settings.set('listenSpeed', v)}
        options={SPEED_CHOICES.map((r) => ({ value: r, label: formatSpeed(r) }))}
      />

      <h2 class="group-title">{t('guidance')}</h2>
      <Segmented
        label={t('guidance')}
        value={guidance}
        onchange={(v: Guidance) => settings.set('listenGuidance', v)}
        options={[
          { value: 'guided', label: t('guided') },
          { value: 'minimal', label: t('minimal') }
        ]}
      />
      <p class="caption note">{guidance === 'guided' ? t('guidedHint') : t('minimalHint')}</p>

      <h2 class="group-title">{t('missedOrder')}</h2>
      <Segmented
        label={t('missedOrder')}
        value={p.listenShuffle ? 'shuffle' : 'hardest'}
        onchange={(v: 'hardest' | 'shuffle') => settings.set('listenShuffle', v === 'shuffle')}
        options={[
          { value: 'hardest', label: t('hardestFirst') },
          { value: 'shuffle', label: t('shuffle') }
        ]}
      />
      <p class="caption note">{t('missedOrderHint')}</p>
      <p class="caption note">{t('noStudyChange')}</p>
    </div>
  </div>
</div>
