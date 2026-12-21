<script lang="ts">
  /**
   * The sheet an app on the old address shows: Fluent moved, and a link to the new address (decisions 0123 and 0225).
   */
  import { onMount } from 'svelte';
  import Sheet from '../components/Sheet.svelte';
  import ButtonLabel from '../components/ButtonLabel.svelte';
  import { app } from '../lib/app.svelte.ts';
  import { t } from '../lib/i18n/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { usage } from '../lib/usage/usage.ts';

  let { address, onclose }: { address: string; onclose: () => void } = $props();
  onMount(() => {
    usage.count('install.oldAddress');
  });
</script>

<Sheet open {onclose} label={t('movedTitle')} close>
  <h2 class="sheet-title">{t('movedTitle')}</h2>
  <p class="sheet-body">{t(app.boot === 'ready' ? 'movedBody' : 'movedSignIn')}</p>
  <p class="sheet-body">{address.slice(8)}</p>
  <a class="btn-primary sheet-cta" href={address} rel="noopener noreferrer" target="_blank">
    <ButtonLabel text={t('openAddress')} />
  </a>
  {#if app.boot === 'ready'}
    <button
      class="btn-plain sheet-cancel"
      onclick={() => {
        onclose();
        router.go('/settings/account');
      }}
    >
      {t('accountData')}
    </button>
  {/if}
  <button class="btn-plain sheet-cancel" onclick={onclose}>{t('notNow')}</button>
</Sheet>
