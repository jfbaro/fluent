<script lang="ts">
  /** One pronunciation button for the circle, the wave and the accent. Welcome has a built-in recording (0323). */
  import Icon from './Icon.svelte';
  import Waveform from './Waveform.svelte';
  import { player } from '../lib/audio.svelte.ts';
  import { t } from '../lib/i18n/i18n.svelte.ts';
  let { cardId, recording }: { cardId: string; recording?: string } = $props();
  const key = $derived(cardId + ':term');
  const playing = $derived(player.playing === key);
</script>

{#if recording || player.available(cardId, 'term')}
  <button
    class="audio"
    data-swipe
    type="button"
    aria-pressed={playing}
    onclick={() => (recording ? player.playShipped(recording, key) : player.play(cardId, 'term'))}
  >
    <span class="visually-hidden">{t('playPronunciation')}</span>
    <span class="play"><Icon name={playing ? 'pause' : 'play'} size={22} /></span>
    <Waveform seed={cardId} active={playing} />
    {#if !recording}<span class="accent-label">{player.accentLabel()}</span>{/if}
  </button>
{/if}

<style>
  .audio {
    pointer-events: auto;
    display: flex;
    align-items: center;
    width: 100%;
    gap: calc(4 * var(--grid));
    border-radius: var(--radius-pill);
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
  .audio:active .play {
    transform: scale(0.93);
  }
  .accent-label {
    font-size: var(--fs-footnote);
    font-weight: 400;
    color: var(--ink-2);
    letter-spacing: var(--track-code);
  }
</style>
