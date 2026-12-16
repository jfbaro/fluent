<script lang="ts">
  /** A determinate progress bar: Offline downloads › Full library, and Listen while it prepares a list */
  /** `percent`: a whole number from 0 to 100; `thin` draws a slim line, for a place in a list (Listen's resume) */
  let { percent, label, thin = false }: { percent: number; label: string; thin?: boolean } = $props();
  const pct = $derived(Math.max(0, Math.min(100, percent)));
</script>

<div
  class="bar"
  class:thin
  role="progressbar"
  aria-valuemin="0"
  aria-valuemax="100"
  aria-valuenow={pct}
  aria-label={label}
>
  <span style="transform:scaleX({pct / 100})"></span>
</div>

<style>
  .bar {
    height: 20px;
    border-radius: 10px;
    background: var(--field);
    overflow: hidden;
  }
  .bar.thin {
    height: 6px;
    border-radius: 3px;
  }
  .bar.thin span {
    border-radius: 3px;
  }
  .bar span {
    display: block;
    height: 100%;
    border-radius: 10px;
    background: var(--accent);
    transform-origin: left;
    transition: transform var(--dur-slow) var(--ease-out);
  }
</style>
