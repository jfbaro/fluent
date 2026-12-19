<script lang="ts">
  /** Play the pronunciation for one expression in the chosen accent. */
  import Icon from './Icon.svelte';
  import Waveform from './Waveform.svelte';
  import { player } from '../lib/audio.svelte.ts';
  import { t } from '../lib/i18n/i18n.svelte.ts';
  let { cardId }: { cardId: string } = $props();
  const playing = $derived(player.playing === `${cardId}:term`);
</script>

{#if player.available(cardId, 'term')}
  <div class="audio">
    <button
      class="play"
      aria-label={t('playPronunciation')}
      aria-pressed={playing}
      onclick={() => player.play(cardId, 'term')}
    >
      <Icon name={playing ? 'pause' : 'play'} size={22} />
    </button>
    <Waveform seed={cardId} active={playing} />
    <span class="accent-label">{player.accentLabel()}</span>
  </div>
{/if}

<style>
  .audio {
    display: flex;
    align-items: center;
    gap: 18px;
  }
  .play {
    display: grid;
    place-items: center;
    flex: none;
    width: 52px;
    height: 52px;
    border-radius: 50%;
    background: var(--accent);
    color: var(--accent-ink);
    transition: transform var(--dur-fast) var(--ease-out);
  }
  .play:active {
    transform: scale(0.93);
  }
  .accent-label {
    font-size: var(--fs-footnote);
    font-weight: 400;
    color: var(--ink-2);
    letter-spacing: var(--track-code);
  }
</style>
