<script lang="ts">
  /**
   * The quiet Add to Home Screen note under the study card, only in a browser tab (decision 0024).
   * Android installs in one tap through Chrome's prompt; iPhone gets the steps.
   */
  import Icon from './Icon.svelte';
  import InstallSteps from './InstallSteps.svelte';
  import { homeScreen } from '../lib/home-screen.svelte.ts';
  import { t } from '../lib/i18n.svelte.ts';
  import { usage } from '../lib/usage.ts';

  let stepsOpen = $state(false);

  $effect(() => {
    if (homeScreen.noteVisible) usage.count('install.shown');
  });

  async function add(): Promise<void> {
    if (await homeScreen.install()) return;
    stepsOpen = true;
    usage.count('install.guide');
  }
</script>

{#if homeScreen.noteVisible}
  <aside class="install-note" aria-label={t('installTitle')}>
    <span class="text">
      <strong>{t('installTitle')}</strong>
      <span class="body">{t('installBody')}</span>
    </span>
    <button class="btn-secondary add" onclick={add}>{homeScreen.way === 'prompt' ? t('install') : t('showMe')}</button>
    <button class="icon-btn close" aria-label={t('notNow')} onclick={() => homeScreen.notNow()}>
      <Icon name="close" size={20} />
    </button>
  </aside>
{/if}

<InstallSteps open={stepsOpen} onclose={() => (stepsOpen = false)} />

<style>
  .install-note {
    flex: none;
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0 var(--inset) calc(var(--inset) + env(safe-area-inset-bottom));
    padding: 12px 6px 12px 18px;
    border-radius: var(--radius-surface);
    background: var(--surface);
    box-shadow: var(--surface-shadow);
    animation: rise var(--dur-slow) var(--ease-out) both;
  }
  .text {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: 2px;
  }
  strong {
    font-size: var(--fs-callout);
    font-weight: 600;
  }
  .body {
    font-size: var(--fs-footnote);
    color: var(--ink-2);
  }
  .add {
    flex: none;
    width: auto;
    min-height: 40px;
    padding: 0 16px;
  }
  .close {
    flex: none;
    color: var(--ink-3);
  }
  @keyframes rise {
    from {
      opacity: 0;
      transform: translate3d(0, 12px, 0);
    }
  }
</style>
