<script lang="ts">
  /**
   * A switch beside its label with the explanation across the column below (rule 59), for Settings rows.
   */
  let {
    checked,
    label,
    description,
    disabled = false,
    onchange
  }: {
    checked: boolean;
    label: string;
    description?: string;
    disabled?: boolean;
    onchange: (value: boolean) => void;
  } = $props();
</script>

<button
  class="toggle"
  class:on={checked}
  role="switch"
  aria-checked={checked}
  aria-label={label}
  aria-describedby={description}
  {disabled}
  onclick={() => onchange(!checked)}
>
  <span class="knob"></span>
</button>

<style>
  .toggle {
    position: relative;
    flex: none;
    width: 64px;
    height: 38px;
    border-radius: 19px;
    background: var(--track);
    /* A visible edge when off, so the switch reads as a control outdoors */
    box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--ink) 20%, transparent);
  }
  /* On, the accent layer fades in over the track: opacity and the knob's transform only (decision 0191) */
  .toggle::before {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: var(--accent);
    opacity: 0;
    transition: opacity var(--dur) var(--ease-out);
  }
  .toggle.on::before {
    opacity: 1;
  }
  /* The drawn switch stays 64 × 38; the touch area reaches 44 high */
  .toggle::after {
    content: '';
    position: absolute;
    inset: -4px -2px;
  }
  .knob {
    position: absolute;
    top: 3px;
    left: 3px;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    background: var(--knob);
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.18);
    transition: transform var(--dur) var(--ease-spring);
  }
  /* A switch that cannot change now, like the last topic left on (decision 0082) */
  .toggle:disabled {
    opacity: 0.45;
  }
  .on .knob {
    transform: translateX(26px);
  }
</style>
