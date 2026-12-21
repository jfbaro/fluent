<script lang="ts">
  /** Play a passage beside its text. The pronunciation preview always shows the English meaning. */
  import type { ContentLanguage } from '../lib/settings.svelte.ts';
  import type { ClipSlot } from '@fluent/shared/catalog';
  import Icon from './Icon.svelte';
  import { player } from '../lib/audio.svelte.ts';
  let {
    cardId,
    slot,
    label,
    meaningLanguage
  }: { cardId: string; slot: ClipSlot; label: string; meaningLanguage?: ContentLanguage } = $props();
  const playing = $derived(player.playing === `${cardId}:${slot}`);
</script>

{#if player.available(cardId, slot, meaningLanguage)}
  <button
    class="mini"
    data-usage="play"
    aria-label={label}
    aria-pressed={playing}
    onclick={() => player.play(cardId, slot)}
  >
    <span class="disc"><Icon name={playing ? 'pause' : 'play'} size={17} /></span>
  </button>
{/if}

<style>
  /* A 36 pt disc, as in the mockups, inside a 44 pt touch target */
  .mini {
    display: grid;
    place-items: center;
    flex: none;
    width: var(--tap);
    height: var(--tap);
    /* The disc, not its touch target, lines up with the text's right edge and middle */
    margin: -4px -4px -4px 0;
    border-radius: 50%;
    color: var(--accent);
  }
  .disc {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: var(--accent-soft);
    transition: transform var(--dur-fast) var(--ease-out);
  }
  .mini:active .disc {
    transform: scale(0.9);
  }
</style>
