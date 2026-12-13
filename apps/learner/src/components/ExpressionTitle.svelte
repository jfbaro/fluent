<script lang="ts">
  /**
   * An expression set large: on the study card, in Listen and as the title of its own page (decisions 0048, 0060).
   * Its words stay whole: a line breaks between words or after a hyphen the expression already has, never with an
   * added hyphen. A word too long for the line makes the whole expression smaller, down to 65%; only past that does
   * the word break.
   */
  import { fitText } from '../lib/fit-text.ts';

  let {
    text,
    place = 'card'
  }: {
    text: string;
    /** On a card (study card, Listen) it heads the card; on its own page it is the page's title, set a little smaller */
    place?: 'card' | 'page';
  } = $props();
</script>

<svelte:element
  this={place === 'page' ? 'h1' : 'h2'}
  class="hero whole-words"
  class:page={place === 'page'}
  lang="en"
  use:fitText={{ min: 0.65, text }}
>
  {text}
</svelte:element>

<style>
  .hero {
    margin: 0;
    font-size: calc(var(--fs-display) * var(--fit, 1));
    font-weight: 800;
    letter-spacing: var(--track-display);
    line-height: 1.01;
  }
  .page {
    font-size: calc(var(--fs-screen) * var(--fit, 1));
  }
</style>
