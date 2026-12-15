<script lang="ts">
  /**
   * A ring that fills with `value` (0 to 1). At 0 it shows only its track: a dot there would read as a spinner.
   *
   * Decision 0139: a new value is drawn at once, and only what changed fades, by opacity: no stroke is animated frame
   * by frame. The part both values share stays still under it, so a countdown that moves every second never blinks.
   */
  let { value, size = 24 }: { value: number; size?: number } = $props();
  const r = 9;
  const c = 2 * Math.PI * r;
  /** The dash offset that draws `share` of the ring, never less than a short arc so a start can be seen */
  const offset = (share: number) => c * (1 - Math.max(0.02, Math.min(1, share)));

  /** The value drawn before, read and replaced once per change: plain, so it never wakes anything itself */
  let drawn: number | undefined;
  const change = $derived.by(() => {
    const from = drawn ?? value;
    drawn = value;
    return { from, to: value };
  });
  /** Drawn solid: what the old and the new value share */
  const kept = $derived(Math.min(change.from, change.to));
  /** What fades: the new arc in as it grows, the old one out as it shrinks */
  const moving = $derived(Math.max(change.from, change.to));
</script>

<svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
  <circle cx="12" cy="12" {r} fill="none" stroke="var(--track)" stroke-width="2.6" />
  {#if kept > 0}<circle
      class="arc"
      cx="12"
      cy="12"
      {r}
      stroke-dasharray={c}
      stroke-dashoffset={offset(kept)}
      transform="rotate(-90 12 12)"
    />{/if}
  {#key change}{#if moving > kept}<circle
        class="arc"
        class:in={change.to > change.from}
        class:out={change.to < change.from}
        cx="12"
        cy="12"
        {r}
        stroke-dasharray={c}
        stroke-dashoffset={offset(moving)}
        transform="rotate(-90 12 12)"
      />{/if}{/key}
</svg>

<style>
  .arc {
    fill: none;
    stroke: var(--accent);
    stroke-width: 2.6;
    stroke-linecap: round;
  }
  .in {
    animation: arc-in var(--dur-slow) var(--ease-out) both;
  }
  .out {
    animation: arc-out var(--dur-slow) var(--ease-out) both;
  }
  @keyframes arc-in {
    from {
      opacity: 0;
    }
  }
  @keyframes arc-out {
    to {
      opacity: 0;
    }
  }
</style>
