<script lang="ts" generics="T extends string | number">
  let {
    options,
    value,
    label,
    onchange,
    size = 'md',
    variant = 'plain'
  }: {
    options: { value: T; label: string }[];
    value: T;
    label: string;
    onchange: (v: T) => void;
    size?: 'md' | 'lg';
    variant?: 'plain' | 'accent';
  } = $props();
  const index = $derived(
    Math.max(
      0,
      options.findIndex((o) => o.value === value)
    )
  );
</script>

<div class="seg {size} {variant}" role="radiogroup" aria-label={label} style="--n:{options.length};--i:{index}">
  <span class="thumb" aria-hidden="true"></span>
  {#each options as o (o.value)}
    <button
      role="radio"
      aria-checked={o.value === value}
      class:active={o.value === value}
      onclick={() => onchange(o.value)}
    >
      {o.label}
    </button>
  {/each}
</div>

<style>
  .seg {
    position: relative;
    display: grid;
    grid-template-columns: repeat(var(--n), 1fr);
    padding: 4px;
    border-radius: 14px;
    background: var(--field);
  }
  .thumb {
    position: absolute;
    top: 4px;
    bottom: 4px;
    left: 4px;
    width: calc((100% - 8px) / var(--n));
    border-radius: 11px;
    background: var(--surface);
    box-shadow: 0 1px 3px rgba(20, 22, 34, 0.12);
    transform: translateX(calc(100% * var(--i)));
    transition: transform var(--dur) var(--ease-out);
  }
  :global([data-theme='night']) .plain .thumb {
    background: var(--chip);
  }
  @media (prefers-color-scheme: dark) {
    :global(:root:not([data-theme='day'])) .plain .thumb {
      background: var(--chip);
    }
  }
  button {
    position: relative;
    min-height: 44px;
    border-radius: 11px;
    font-size: var(--fs-callout);
    color: var(--ink);
    font-weight: 500;
  }
  button.active {
    font-weight: 600;
  }
  .accent .thumb {
    background: var(--accent);
    box-shadow: none;
  }
  .accent button.active {
    color: var(--accent-ink);
  }
  .lg button {
    min-height: 50px;
    font-size: var(--fs-row);
  }
</style>
