<script lang="ts">
  /**
   * Settings › Listen: the four choices of Listen's first screen (decision 0050), and where they live once a pass has
   * played (decision 0144). A pass in progress takes them up at once, as in the player's options.
   */
  import Icon from '../components/Icon.svelte';
  import ListenChoices from '../components/ListenChoices.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { t } from '../lib/i18n/i18n.svelte.ts';
  import { listen } from '../lib/listen/listen-player.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
</script>

<div class="screen">
  <TopBar title={t('listenSettings')}>
    {#snippet left()}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back()}>
        <Icon name="back" size={28} />
      </button>{/snippet}
  </TopBar>
  <div class="surface">
    <div class="scroll">
      <ListenChoices onchange={() => listen.choicesChanged()} />
    </div>
  </div>
</div>
