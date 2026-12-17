<script lang="ts">
  /**
   * An expression set large: on the study card, in Listen and as the title of its own page (decisions 0048, 0060).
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
    /** On a card (study card, Listen) it heads the card; on its own page it is the page's title, set a little smaller */
    place?: 'card' | 'page';
  } = $props();

  const fit = $derived({ min: 0.3, text });
</script>

<!-- Two plain headings rather than <svelte:element>, which would add about 2 KB to the launch scripts -->
{#if place === 'page'}
  <h1 class="hero whole-words page" lang="en" use:fitText={fit}>{text}</h1>
{:else}
  <h2 class="hero whole-words" lang="en" use:fitText={fit}>{text}</h2>
{/if}

<style>
  .hero {
    margin: 0;
    /* --title-scale: the study card makes room for its first tip with a smaller expression (lib/front-fit.ts, R94) */
    font-size: max(var(--fs-subhead), calc(var(--fs-display) * var(--fit, 1) * var(--title-scale, 1)));
    font-weight: 800;
    letter-spacing: var(--track-display);
    line-height: 1.01;
  }
  .page {
    font-size: max(var(--fs-subhead), calc(var(--fs-screen) * var(--fit, 1)));
  }
</style>
