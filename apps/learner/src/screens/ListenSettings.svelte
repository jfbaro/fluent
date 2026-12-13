<script lang="ts">
  /** Settings › Listen: the same three choices as Listen's own screen (decision 0046) */
  import Icon from '../components/Icon.svelte';
  import ListenChoices from '../components/ListenChoices.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { t } from '../lib/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
</script>

<div class="screen">
  <TopBar title={t('listen')}>
    {#snippet left()}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back()}>
        <Icon name="back" size={28} />
      </button>{/snippet}
  </TopBar>
  <div class="surface">
    <div class="scroll">
      <ListenChoices />
    </div>
  </div>
</div>
