<script lang="ts" generics="T">
  /** A part of one person's row in People that loads each time it is opened (decisions 0214 and 0482) */
  import type { Snippet } from 'svelte';
  import { api } from '../lib/api.ts';
  import { sectionFail } from '../lib/session.svelte.ts';

  const fail = sectionFail();
  let { title, path, children }: { title: string; path: string; children: Snippet<[T]> } = $props();
  let loaded = $state<T>();
  let pending = false;

  async function load() {
    pending = true;
    try {
      loaded = await api<T>(path);
    } catch (err) {
      fail(err, load);
    } finally {
      pending = false;
    }
  }
</script>

<details
  ontoggle={(e) => {
    if (e.currentTarget.open && !pending) void load();
  }}
>
  <summary>{title}</summary>
  {#if loaded}{@render children(loaded)}{/if}
</details>

<style>
  details {
    font-size: var(--fs-footnote);
    white-space: normal;
  }
  summary {
    line-height: var(--tap);
    color: var(--accent-text);
  }
  details > :global(p) {
    margin-bottom: 8px;
  }
</style>
