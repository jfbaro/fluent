<script lang="ts">
  /** A determinate progress bar: Study, Offline downloads and Listen. An empty label accompanies a visible count. */
  /**
   * `percent`: a whole number from 0 to 100; `thin` draws a slim line, for a place in a list (Listen's resume); `slim`
   * is the line of a top bar, as Study's plan and Listen's time show it. `valuetext` says the value in words for a
   * screen reader, where a number of percent would mean nothing (Listen's time).
   */
  let {
    percent,
    label,
    thin = false,
    slim = false,
    valuetext
  }: { percent: number; label: string; thin?: boolean; slim?: boolean; valuetext?: string } = $props();
  const pct = $derived(Math.max(0, Math.min(100, percent)));
</script>

<span
  class="bar"
  class:thin
  class:slim
  role="progressbar"
  aria-valuemin="0"
  aria-valuemax="100"
  aria-valuenow={pct}
  aria-valuetext={valuetext}
  aria-hidden={!label}
  aria-label={label || undefined}
>
  <span style="transform:scaleX({pct / 100})"></span>
</span>

<style>
  .bar {
    display: block;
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
  /* A top bar's line: the height of Study's plan bar, on the track colour */
  .bar.slim {
    flex: 1 0 var(--tap);
    height: var(--grid);
    border-radius: calc(var(--grid) / 2);
    background: var(--track);
  }
  .bar.slim span {
    border-radius: calc(var(--grid) / 2);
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
