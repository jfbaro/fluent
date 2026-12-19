<script lang="ts">
  /**
   * Every question a sheet asks before something happens (Hide card, Share with the editor, Discard, Delete, Sign
   * out, Restore, Cancel invitation, the browser warning): one title, one line or two of explanation, anything that
   * belongs with the answer (the "Don't ask me again" switch), then the answers as full-width buttons, one under the
   * other. Whatever is safe to do is the filled button, so a thumb that lands on it loses nothing; a destructive
   * `confirm` is a quiet red button below it (decision 0270). One place sets the type, the spacing and the order, so
   * the sheets cannot drift apart.
   */
  import type { Snippet } from 'svelte';

  import ButtonLabel from './ButtonLabel.svelte';
  import Sheet from './Sheet.svelte';
  import { t } from '../lib/i18n/i18n.svelte.ts';

  interface Answer {
    label: string;
    onclick: () => void;
    disabled?: boolean;
  }

  let {
    open,
    onclose,
    title,
    body,
    confirm,
    alternative,
    cancel,
    danger = false,
    children
  }: {
    open: boolean;
    /** Leaving without answering: the handle, a tap outside, Escape and Back */
    onclose: () => void;
    title: string;
    body?: string;
    /** The thing being asked */
    confirm: Answer;
    /** A second way to go on, as a quiet filled button (Keep private) */
    alternative?: Answer;
    /** Not now. Says Cancel and just closes the sheet unless given */
    cancel?: Partial<Answer>;
    /** `confirm` destroys something: the safe answer is filled and first, `confirm` follows in red */
    danger?: boolean;
    children?: Snippet;
  } = $props();

  /** The answers top to bottom, each with the class that draws it */
  const answers = $derived.by(() => {
    const notNow = { label: cancel?.label ?? t('cancel'), onclick: cancel?.onclick ?? onclose };
    return danger
      ? [
          { ...notNow, look: 'btn-primary' },
          { ...confirm, look: 'btn-secondary destroy' }
        ]
      : [
          { ...confirm, look: 'btn-primary' },
          ...(alternative ? [{ ...alternative, look: 'btn-secondary' }] : []),
          { ...notNow, look: 'btn-plain not-now' }
        ];
  });
</script>

<Sheet {open} {onclose} label={title}>
  <div class="confirm">
    <h2 class="group-title title">{title}</h2>
    {#if body}<p class="caption body">{body}</p>{/if}
    {#if children}<div class="extra">{@render children()}</div>{/if}
    <div class="answers">
      {#each answers as answer (answer.look)}
        <button class={answer.look} type="button" disabled={answer.disabled} onclick={answer.onclick}>
          <ButtonLabel text={answer.label} />
        </button>
      {/each}
    </div>
  </div>
</Sheet>

<style>
  .confirm {
    display: flex;
    flex-direction: column;
  }
  .extra {
    margin-top: 16px;
  }
  .answers {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin-top: 24px;
  }
  .destroy {
    color: var(--danger);
  }
  .btn-plain.not-now {
    display: flex;
    justify-content: center;
    align-items: center;
    width: 100%;
    min-height: 56px;
    font-size: var(--fs-button);
    font-weight: 400;
  }
</style>
