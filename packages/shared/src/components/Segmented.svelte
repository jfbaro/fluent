<script lang="ts" generics="T extends string | number">
  /** Offer one choice from a short list. Stack all options when the row would cut a label (0255). */
  import { fitText } from '../fit-text.ts';
  import { radioGroup } from '../radio-group.ts';
  import { stackable } from '../typeset.ts';

  let {
    options,
    value,
    label,
    onchange,
    size = 'md'
  }: {
    options: { value: T; label: string; accessibleLabel?: string }[];
    value: T;
    label: string;
    onchange: (v: T) => void;
    /** sm: the admin's size, as tall as its fields and buttons where a mouse points; still 44 pt under a finger */
    size?: 'sm' | 'md' | 'lg';
  } = $props();
  const index = $derived(
    Math.max(
      0,
      options.findIndex((o) => o.value === value)
    )
  );
  /** Labels never go below 13 px, the size of Apple's own segmented controls */
  const min = $derived(size === 'lg' ? 0.65 : 0.77);
</script>

<div
  class="seg {size}"
  role="radiogroup"
  aria-label={label}
  style:--n={options.length}
  style:--i={index}
  use:fitText={{ min, parts: '.label', text: options.map((o) => o.label).join('\n') }}
  use:radioGroup
>
  <span class="thumb" aria-hidden="true"></span>
  {#each options as o (o.value)}
    {@const words = stackable(o.label)}
    <button
      role="radio"
      aria-label={o.accessibleLabel}
      aria-checked={o.value === value}
      class:active={o.value === value}
      onclick={() => onchange(o.value)}
    >
      <!-- The hidden bold copy keeps room for the label's selected weight, so choosing it never makes it too wide -->
      <span class="label">{words}<span class="bold" aria-hidden="true">{words}</span></span>
    </button>
  {/each}
</div>

<style>
  .seg {
    position: relative;
    display: grid;
    /* Equal segments whatever their labels say */
    grid-template-columns: repeat(var(--n), minmax(0, 1fr));
    padding: 4px;
    border-radius: var(--seg-radius, 14px);
    background: var(--field);
  }
  .thumb {
    position: absolute;
    top: 4px;
    bottom: 4px;
    left: 4px;
    width: calc((100% - 8px) / var(--n));
    border-radius: var(--seg-thumb-radius, 11px);
    background: var(--surface);
    box-shadow: 0 1px 3px rgba(20, 22, 34, 0.12);
    transform: translateX(calc(100% * var(--i)));
    transition: transform var(--dur) var(--ease-out);
  }
  :global([data-theme='night']) .seg .thumb {
    background: var(--chip);
  }
  @media (prefers-color-scheme: dark) {
    :global(:root:not([data-theme='day'])) .seg .thumb {
      background: var(--chip);
    }
  }
  /* All labels share one size: when one is too long (36 500 jours, Aujourd'hui) they all get smaller together, down
     to 13 px, rather than one wrapping or spilling out of its segment (decision 0048) */
  button {
    position: relative;
    min-height: var(--tap);
    padding: 0 4px;
    border-radius: var(--seg-thumb-radius, 11px);
    font-size: calc(var(--fs-callout) * var(--fit, 1));
    color: var(--ink);
    font-weight: 400;
  }
  /* Label widths round to integer pixels. The padding takes a small fraction, even after selecting (0328). */
  .label {
    display: block;
    white-space: nowrap;
  }
  .bold {
    display: block;
    height: 0;
    /* A zero line height hides the selected width from WebKit (0255). */
    line-height: 1px;
    font-weight: 600;
    visibility: hidden;
  }
  .seg:global([data-overfull]) .label {
    white-space: normal;
    text-wrap: balance;
    line-height: 1.2;
  }
  /* A label whose word cannot fit its segment even at the smallest size (Accepted at 320 pt with larger text): the
     options stand one under another, each on a whole line, rather than break a word (decision 0190) */
  .seg:global([data-overfull]) {
    grid-template-columns: minmax(0, 1fr);
  }
  /* A stacked option can have its own height. Only slide within a row (0259). */
  .seg:global([data-overfull]) .thumb {
    display: none;
  }
  .seg:global([data-overfull]) .active {
    background: var(--surface);
  }
  button.active {
    font-weight: 600;
  }
  .sm button {
    font-size: calc(var(--fs-subhead) * var(--fit, 1));
  }
  @media (pointer: fine) {
    .sm button {
      min-height: calc(var(--tap) - 8px);
    }
  }
  .lg button {
    min-height: 50px;
    font-size: calc(var(--fs-row) * var(--fit, 1));
  }
</style>
