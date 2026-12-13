<script lang="ts">
  /** A ring that fills with `value` (0 to 1). At 0 it shows only its track: a dot there would read as a spinner. */
  let { value, size = 24 }: { value: number; size?: number } = $props();
  const r = 9;
  const c = 2 * Math.PI * r;
</script>

<svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
  <circle cx="12" cy="12" {r} fill="none" stroke="var(--track)" stroke-width="2.6" />
  <circle
    cx="12"
    cy="12"
    {r}
    fill="none"
    stroke="var(--accent)"
    stroke-width="2.6"
    stroke-linecap="round"
    stroke-dasharray={c}
    stroke-dashoffset={c * (1 - Math.max(0.02, Math.min(1, value)))}
    opacity={value > 0 ? 1 : 0}
    transform="rotate(-90 12 12)"
    style="transition: stroke-dashoffset var(--dur-slow) var(--ease-out)"
  />
</svg>
