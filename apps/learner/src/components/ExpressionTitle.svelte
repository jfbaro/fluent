<script lang="ts">
  /**
   * An expression set large: on its card, in Listen, on its own page and in the sound preview (0048, 0060, 0337).
   * Its words stay whole: a line breaks between words including compounds, never with an
   * added hyphen. A word too long for the line makes the whole expression smaller, down to the secondary text size; only past that does
   * the word break.
   */
  import { fitText } from '@fluent/shared/fit-text';

  let {
    text,
    place = 'card'
  }: {
    text: string;
    /** The card and sound preview are sections. Only the full page gets a page title. */
    place?: 'card' | 'page' | 'preview';
  } = $props();

  const fit = $derived({ min: place === 'preview' ? 0.7 : 0.3, text });
</script>

<!-- Two plain headings rather than <svelte:element>, which would add about 2 KB to the launch scripts -->
{#if place === 'page'}
  <h1 class="hero whole-words page" lang="en" use:fitText={fit}>{text}</h1>
{:else}
  <h2 class="hero whole-words" class:preview={place === 'preview'} lang="en" use:fitText={fit}>{text}</h2>
{/if}

<style>
  .hero {
    margin: 0;
    font-size: max(var(--fs-subhead), calc(var(--fs-display) * var(--fit, 1)));
    font-weight: 700;
    letter-spacing: var(--track-display);
    line-height: 1.06;
  }
  .preview {
    --fs-display: var(--fs-display-sm);
    margin: 8px 0 12px;
    letter-spacing: var(--track-title);
  }
  .page {
    font-size: max(var(--fs-subhead), calc(var(--fs-screen) * var(--fit, 1)));
  }
</style>
