<script lang="ts">
  /** Decorative waveform. Bar heights are derived from the card ID so each expression looks distinct but stable. */
  const bars = 32;
  let { seed, active = false }: { seed: string; active?: boolean } = $props();
  const heights = $derived.by(() => {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
    const out: number[] = [];
    for (let i = 0; i < bars; i++) {
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      const r = ((h >>> 0) % 1000) / 1000;
      const envelope = Math.sin(((i + 0.5) / bars) * Math.PI) * 0.55 + 0.45;
      out.push(Math.round((0.28 + r * 0.72) * envelope * 100));
    }
    return out;
  });
</script>

<span class="wave" class:active aria-hidden="true">
  {#each heights as h, i (i)}
    <span class="bar" style="--h:{h}%;--d:{(i % 5) * 70}ms"></span>
  {/each}
</span>

<style>
  .wave {
    display: inline-flex;
    align-items: center;
    flex: 1;
    min-width: 0;
    justify-content: space-between;
    height: 40px;
  }
  .bar {
    width: 2.2px;
    height: var(--h);
    min-height: 5px;
    border-radius: 2px;
    background: var(--accent);
    transform-origin: center;
  }
  .active .bar {
    animation: pulse var(--dur-pulse) var(--ease-out) var(--d) infinite alternate;
  }
  @keyframes pulse {
    from {
      transform: scaleY(1);
    }
    to {
      transform: scaleY(0.45);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .active .bar {
      animation: none;
      opacity: 0.7;
    }
  }
</style>
