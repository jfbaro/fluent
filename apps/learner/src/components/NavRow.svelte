<script lang="ts">
  /**
   * A row of a Settings list that opens another screen: its name, what is chosen there, and a chevron. Settings and the
   * screens inside it (Study) use it for every such row, so they all look and behave the same.
   */
  import Icon from './Icon.svelte';
  import { router } from '../lib/router.svelte.ts';

  let {
    label,
    lang,
    value = '',
    path,
    onclick
  }: { label: string; lang?: string; value?: string; path?: string; onclick?: () => void } = $props();
</script>

<li>
  <button class="row" data-destination={path} onclick={onclick ?? (() => router.go(path ?? '/settings'))}>
    <span class="pair">
      <span class="grow">{label}</span>{#if value}<span class="value" {lang}>{value}</span>{/if}
    </span><span class="chev">
      <Icon name="chevron" size={22} stroke={2.1} />
    </span>
  </button>
</li>
