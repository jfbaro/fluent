<script lang="ts">
  import Brand from './components/Brand.svelte';
  import Toast, { dismissToast } from './components/Toast.svelte';
  import Account from './screens/Account.svelte';
  import AddExpression from './screens/AddExpression.svelte';
  import Advanced from './screens/Advanced.svelte';
  import Choice from './screens/Choice.svelte';
  import Code from './screens/Code.svelte';
  import Downloads from './screens/Downloads.svelte';
  import Expression from './screens/Expression.svelte';
  import Library from './screens/Library.svelte';
  import Progress from './screens/Progress.svelte';
  import Pronunciation from './screens/Pronunciation.svelte';
  import Settings from './screens/Settings.svelte';
  import SignIn from './screens/SignIn.svelte';
  import Study from './screens/Study.svelte';
  import { app } from './lib/app.svelte.ts';
  import { t } from './lib/i18n.svelte.ts';
  import { router } from './lib/router.svelte.ts';

  const route = $derived(router.route);

  // A toast belongs to the screen that raised it.
  $effect(() => {
    void route.path;
    dismissToast();
  });
  const authRoute = $derived(route.name === 'sign-in' || route.name === 'code');

  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ease = (t: number) => 1 - Math.pow(1 - t, 3.2);

  // Native push and pop. Only transform and opacity change, so the compositor does the work.
  function screenIn(_node: Element) {
    const dir = router.direction;
    if (dir === 'none' || reduce()) return { duration: 0 };
    return {
      duration: 360,
      easing: ease,
      css: (t: number) =>
        dir === 'forward'
          ? `z-index:2;transform:translate3d(${(1 - t) * 100}%,0,0);box-shadow:-12px 0 32px rgba(0,0,0,${0.08 * t})`
          : `z-index:1;transform:translate3d(${-(1 - t) * 28}%,0,0);opacity:${0.65 + 0.35 * t}`
    };
  }

  function screenOut(_node: Element) {
    const dir = router.direction;
    if (dir === 'none' || reduce()) return { duration: 0 };
    return {
      duration: 360,
      easing: ease,
      css: (t: number) =>
        dir === 'forward'
          ? `z-index:1;transform:translate3d(${-(1 - t) * 28}%,0,0);opacity:${0.65 + 0.35 * t}`
          : `z-index:2;transform:translate3d(${(1 - t) * 100}%,0,0);box-shadow:-12px 0 32px rgba(0,0,0,${0.08 * t})`
    };
  }
</script>

{#if app.boot === 'ready' || (app.boot === 'signed-out' && authRoute)}
  {#key route.path}
    <div class="layer" in:screenIn out:screenOut>
      {#if route.name === 'study'}<Study />
      {:else if route.name === 'sign-in'}<SignIn />
      {:else if route.name === 'code'}<Code />
      {:else if route.name === 'library'}<Library />
      {:else if route.name === 'expression' && route.param}<Expression id={route.param} />
      {:else if route.name === 'add'}<AddExpression />
      {:else if route.name === 'progress'}<Progress />
      {:else if route.name === 'settings'}<Settings />
      {:else if route.name === 'pronunciation'}<Pronunciation />
      {:else if route.name === 'downloads'}<Downloads />
      {:else if route.name === 'account'}<Account />
      {:else if route.name === 'advanced'}<Advanced />
      {:else if route.name === 'appearance' || route.name === 'interface' || route.name === 'explanations' || route.name === 'new-cards'}<Choice kind={route.name} />
      {/if}
    </div>
  {/key}
{:else if app.boot === 'failed'}
  <div class="splash">
    <Brand />
    <p>{t('preparingFailed')}</p>
    <button class="btn-primary" onclick={() => app.retry()}>{t('tryAgain')}</button>
  </div>
{:else}
  <div class="splash" aria-busy="true"><Brand /></div>
{/if}

<Toast />

<style>
  .layer {
    position: absolute;
    inset: 0;
    background: var(--page);
  }
  .splash {
    position: absolute;
    inset: 0;
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 22px;
    padding: 32px;
    text-align: center;
    color: var(--ink-2);
    font-size: 18px;
    animation: fade-in 400ms 300ms both;
  }
  .splash :global(.btn-primary) {
    width: auto;
    padding: 0 28px;
  }
</style>
