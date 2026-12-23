<script lang="ts">
  /**
   * After a sign-in with Google or a code, over the first card, Fluent asks once per phone whether to sign in with Face
   * ID next time, or with what that phone has (decision 0537). It comes this soon because making a passkey needs a
   * sign-in from the last ten minutes. Turn on is the first thing that asks the network or the phone's own dialog.
   */
  import { passkeysWork, passkeyUsedHere } from '@fluent/shared/passkey';
  import { onMount } from 'svelte';
  import ConfirmSheet from '../components/ConfirmSheet.svelte';
  import { SHEET_CLOSE_MS } from '../components/Sheet.svelte';
  import { toast } from '../components/Toast.svelte';
  import { app } from '../lib/app.svelte.ts';
  import { t } from '../lib/i18n/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { makePasskey, passkeyHeld, passkeyName } from '../lib/sign-in/make-passkey.ts';
  import { readPrompts, writePrompts } from '../lib/storage/device-prompts.ts';
  import { usage } from '../lib/usage/usage.ts';

  let wanted = $state(false);
  let open = $state(false);
  let busy = $state(false);
  let answered = $state(false);

  onMount(() => {
    let here = true;
    const needless = passkeyUsedHere('learner') || readPrompts().passkeyAsked || app.signInOptions?.passkeys === false;
    void Promise.resolve(!needless && passkeysWork()).then((ask) => {
      if (!here) return;
      if (ask) wanted = true;
      else app.passkeyOffer = false;
    });
    return () => (here = false);
  });

  // The first card comes first
  $effect(() => {
    if (!wanted || app.boot !== 'ready' || router.route.name !== 'study') return;
    wanted = false;
    open = true;
    usage.count('passkeyOffer.shown');
  });

  // The question is over once its sheet has gone: what waits for it, such as the gesture demonstration, starts then
  $effect(() => {
    if (!answered) return;
    const gone = setTimeout(() => (app.passkeyOffer = false), SHEET_CLOSE_MS);
    return () => clearTimeout(gone);
  });

  function answer(how: 'turnedOn' | 'failed' | 'notNow'): void {
    writePrompts({ passkeyAsked: true });
    usage.count(`passkeyOffer.${how}`);
    open = false;
    answered = true;
  }

  function notNow(): void {
    if (!busy && !answered) answer('notNow');
  }

  async function turnOn(): Promise<void> {
    if (busy || answered) return;
    busy = true;
    // A key that came to this phone from another one counts too: the phone says it has it, and Sign in can use it
    const failed = await makePasskey().then(
      () => false,
      (err: unknown) => !passkeyHeld(err)
    );
    busy = false;
    answer(failed ? 'failed' : 'turnedOn');
    toast(failed ? t('passkeyLater') : t('passkeyReady', { way: passkeyName() }));
  }
</script>

<ConfirmSheet
  {open}
  onclose={notNow}
  title={t('passkeyOffer', { way: passkeyName('phoneLock') })}
  body={t('passkeyOfferBody')}
  confirm={{ label: t('turnOn'), onclick: turnOn, disabled: busy }}
  cancel={{ label: t('notNow') }}
/>
