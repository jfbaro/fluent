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

  import Sheet from './Sheet.svelte';
  import { t } from '../lib/i18n.svelte.ts';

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
    <h2 class="title">{title}</h2>
    {#if body}<p class="body">{body}</p>{/if}
    {#if children}<div class="extra">{@render children()}</div>{/if}
    <div class="answers">
      {#each answers as answer (answer.look)}
        <button class={answer.look} type="button" disabled={answer.disabled} onclick={answer.onclick}>
          {answer.label}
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
  /* A question, not a state: the section-heading size, balanced so a long expression name wraps evenly */
  .title {
    margin: 0 0 10px;
    font-size: var(--fs-heading);
    font-weight: 800;
    letter-spacing: var(--track-heading);
    line-height: 1.15;
    text-wrap: balance;
  }
  .body {
    margin: 0;
    font-size: var(--fs-callout);
    line-height: 1.4;
    color: var(--ink-2);
    text-wrap: pretty;
  }
  .extra {
    margin-top: 14px;
  }
  .answers {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-top: 24px;
  }
  .destroy {
    color: var(--danger);
  }
  .btn-plain.not-now {
    width: 100%;
    min-height: 56px;
    font-size: var(--fs-button);
    font-weight: 500;
  }
</style>
