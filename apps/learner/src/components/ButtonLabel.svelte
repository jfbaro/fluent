<script lang="ts">
  import { fitText } from '@fluent/shared/fit-text';

  /**
   * The words of a wide button whose translation can run long. They keep one line and get smaller, down to 80% (as a
   * top bar title does), rather than wrap; only below that do they take two balanced lines (decisions 0048 and 0058).
   */
  let { text }: { text: string } = $props();
</script>

<span class="btn-label" use:fitText={{ min: 0.8, text }}>{text}</span>

<style>
  .btn-label {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    font-size: calc(1em * var(--fit, 1));
  }
  .btn-label:global([data-overfull]) {
    white-space: normal;
  }
</style>
