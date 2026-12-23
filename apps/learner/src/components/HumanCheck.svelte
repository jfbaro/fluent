<script lang="ts">
  /**
   * Holds the invisible human check of a sign-in screen (decision 0014). Shows nothing unless Cloudflare
   * asks for one interaction; then its checkbox appears here.
   */
  import { humanCheck, type HumanCheck } from '@fluent/shared/human-check';
  import { onDestroy } from 'svelte';
  import { settings } from '../lib/settings.svelte.ts';
  import { uiLanguage } from '../lib/i18n/i18n.svelte.ts';

  let { siteKey }: { siteKey: string | null } = $props();
  let container: HTMLDivElement | undefined = $state();
  let check: HumanCheck | null = null;

  $effect(() => {
    if (!container || !siteKey || check) return;
    const appearance = settings.prefs.appearance;
    const theme = appearance === 'day' ? 'light' : appearance === 'night' ? 'dark' : 'auto';
    check = humanCheck(container, siteKey, { theme, language: uiLanguage().toLowerCase() });
  });

  onDestroy(() => check?.dispose());

  /** A token for one code request; null when the check could not run, undefined when it is off */
  export async function token(): Promise<string | null | undefined> {
    if (!siteKey) return undefined;
    return check ? check.token() : null;
  }
</script>

<div class="human-check" bind:this={container}></div>

<style>
  .human-check:not(:empty) {
    margin-top: 16px;
  }
</style>
