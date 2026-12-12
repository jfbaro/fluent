<script lang="ts">
  import type { ClipSlot } from '@fluent/shared/catalog';
  import Icon from './Icon.svelte';
  import { player } from '../lib/audio.svelte.ts';
  let { cardId, slot, label }: { cardId: string; slot: ClipSlot; label: string } = $props();
  const playing = $derived(player.playing === `${cardId}:${slot}`);
</script>

{#if player.available(cardId, slot)}
  <button class="mini" aria-label={label} aria-pressed={playing} onclick={() => player.play(cardId, slot)}>
    <Icon name={playing ? 'pause' : 'play'} size={16} />
  </button>
{/if}

<style>
  .mini {
    display: grid;
    place-items: center;
    flex: none;
    width: 44px;
    height: 44px;
    border-radius: 50%;
    background: var(--accent-soft);
    color: var(--accent);
    padding-left: 2px;
    transition: transform var(--dur-fast) var(--ease-out);
  }
  .mini[aria-pressed='true'] {
    padding-left: 0;
  }
  .mini:active {
    transform: scale(0.9);
  }
</style>
