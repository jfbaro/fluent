<script lang="ts">
  import DontAskAgain from '../components/DontAskAgain.svelte';
  import Icon from '../components/Icon.svelte';
  import Sheet from '../components/Sheet.svelte';
  import Toggle from '../components/Toggle.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { toast } from '../components/Toast.svelte';
  import { app } from '../lib/app.svelte.ts';
  import { catalogCards, normalize, search } from '../lib/content.ts';
  import { t } from '../lib/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import { forgetDraft, keepDraft, recallDraft } from '../lib/add-draft.ts';

  // Back from a suggested match brings the draft back as it was.
  const restored = recallDraft(app.account?.id, router.direction === 'back');
  let term = $state(restored?.term ?? '');
  let meaning = $state(restored?.meaning ?? '');
  let note = $state(restored?.note ?? '');
  let keepPrivate = $state(restored?.keepPrivate ?? false);
  let showMeaning = $state(restored?.showMeaning ?? false);
  let showNote = $state(restored?.showNote ?? false);

  $effect(() => {
    keepDraft(app.account?.id, { term, meaning, note, keepPrivate, showMeaning, showNote });
  });

  /** A field that was just opened takes the focus once it is on screen */
  function focusOnOpen(node: HTMLTextAreaElement) {
    if (!restored) requestAnimationFrame(() => node.focus());
  }

  let asking = $state(false);
  let leaving = false;
  function confirmBack() {
    if (leaving || router.route.name !== 'add') return false;
    if (!term.trim() && !meaning.trim() && !note.trim()) {
      forgetDraft();
      return false;
    }
    asking = true;
    return true;
  }
  $effect(() => {
    router.confirmBack = confirmBack;
    return () => {
      if (router.confirmBack === confirmBack) router.confirmBack = undefined;
    };
  });
  function discard() {
    leaving = true;
    asking = false;
    forgetDraft();
    router.back();
  }
  let saving = $state(false);
  let input: HTMLInputElement | undefined = $state();

  const matches = $derived(normalize(term).length >= 3 ? search(term, catalogCards()).slice(0, 3) : []);

  $effect(() => {
    if (!restored) input?.focus();
  });

  /** Save on an expression that would go to the editor asks first, until Don't ask me again (decision 0184) */
  let askOpen = $state(false);
  let dontAsk = $state(false);

  function save() {
    if (!term.trim() || saving) return;
    if (keepPrivate || !settings.prefs.confirmShare) return void store();
    dontAsk = false;
    askOpen = true;
  }

  /** The learner's answer: send it to the editor, or keep it private after all */
  function answer(send: boolean) {
    askOpen = false;
    if (send && dontAsk) void settings.set('confirmShare', false);
    if (!send) keepPrivate = true;
    void store();
  }

  async function store() {
    saving = true;
    try {
      const rec = await app.addPersonal({ term, meaning, note, private: keepPrivate });
      forgetDraft();
      router.go(`/library/${rec.id}`, { replace: true });
    } catch {
      toast(t('errGeneric'));
    } finally {
      saving = false;
    }
  }
</script>

<div class="screen">
  <TopBar title={t('addExpression')}>
    {#snippet left()}<button class="btn-plain nav" onclick={() => router.back()}>{t('cancel')}</button>{/snippet}
    {#snippet right()}<button class="btn-text nav save" disabled={!term.trim() || saving} onclick={save}>
        {t('save')}
      </button>{/snippet}
  </TopBar>
  <div class="surface">
    <div class="scroll">
      <label class="label" for="term">{t('expression')}</label>
      <input
        id="term"
        class="term"
        lang="en"
        bind:this={input}
        bind:value={term}
        autocapitalize="off"
        autocomplete="off"
        spellcheck="true"
        enterkeyhint="done"
        maxlength="120"
      />
      {#if matches.length}
        <div class="matches">
          <p class="caption">{t('alreadyInFluent')}</p>
          {#each matches as m (m.i)}
            <button class="match" onclick={() => router.go(`/library/${m.i}`)}>
              <span lang="en">{m.t}</span><Icon name="chevron" size={18} />
            </button>
          {/each}
        </div>
      {/if}
      <hr class="divider" />

      {#if showMeaning}
        <label class="field">
          <span class="label">{t('meaning')}</span>
          <textarea rows="3" bind:value={meaning} maxlength="500" use:focusOnOpen></textarea>
        </label>
      {:else}
        <button class="row add-row" onclick={() => (showMeaning = true)}>
          <span class="grow">{t('addMeaning')}</span><span class="plus"><Icon name="plus" size={26} /></span>
        </button>
      {/if}

      {#if showNote}
        <label class="field">
          <span class="label">{t('privateNote')}</span>
          <textarea rows="3" bind:value={note} maxlength="1000" use:focusOnOpen></textarea>
        </label>
      {:else}
        <button class="row add-row" onclick={() => (showNote = true)}>
          <span class="grow">{t('privateNote')}</span><span class="plus"><Icon name="plus" size={26} /></span>
        </button>
      {/if}

      <div class="row private">
        <Icon name="lock" size={26} />
        <span class="grow">{t('keepPrivate')}</span>
        <Toggle checked={keepPrivate} label={t('keepPrivate')} onchange={(v) => (keepPrivate = v)} />
      </div>
      <p class="caption note">{keepPrivate ? t('savedOnDevice') : t('sharedWithEditor')}</p>
    </div>
  </div>
</div>

<Sheet open={asking} label={t('discardDraft')} onclose={() => (asking = false)}>
  <h2 class="sheet-title question">{t('discardDraft')}</h2>
  <button class="btn-primary" onclick={() => (asking = false)}>{t('keepEditing')}</button>
  <button class="btn-plain sheet-cta" onclick={discard}>{t('discard')}</button>
</Sheet>

<Sheet open={askOpen} onclose={() => (askOpen = false)} label={t('shareTitle', { term: term.trim() })}>
  <h2 class="sheet-title">{t('shareTitle', { term: term.trim() })}</h2>
  <p class="sheet-body">{t('shareBody')}</p>
  <DontAskAgain bind:checked={dontAsk} />
  <button class="btn-primary sheet-cta" onclick={() => answer(true)}>{t('sendToEditor')}</button>
  <button class="btn-secondary keep" onclick={() => answer(false)}>{t('keepPrivate')}</button>
  <button class="btn-plain sheet-cancel" onclick={() => (askOpen = false)}>{t('cancel')}</button>
</Sheet>

<style>
  .question {
    font-size: var(--fs-list-title);
    text-wrap: balance;
  }
  .keep {
    margin-top: 10px;
  }
  .nav {
    font-size: var(--fs-row);
  }
  .save {
    font-weight: 600;
  }
  .save:disabled {
    color: var(--ink-3);
  }
  .label {
    display: block;
    font-size: var(--fs-subhead);
    color: var(--ink-2);
    margin-bottom: 10px;
  }
  .term {
    width: 100%;
    border: 0;
    outline: 0;
    background: transparent;
    font-size: var(--fs-heading);
    font-weight: 500;
    letter-spacing: var(--track-heading);
    padding: 2px 0 20px;
    caret-color: var(--accent);
  }
  .matches {
    margin: -6px 0 14px;
  }
  .match {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    min-height: var(--tap);
    font-size: var(--fs-subhead);
    color: var(--accent-text);
  }
  .add-row {
    min-height: 76px;
    font-size: var(--fs-row);
  }
  /* A grid, so the plus sits in the middle of the row's text (R29) */
  .plus {
    display: grid;
    color: var(--accent);
  }
  .field {
    display: block;
    padding: 16px 0;
    border-bottom: 1px solid var(--line);
  }
  .field textarea {
    width: 100%;
    border: 0;
    outline: 0;
    resize: none;
    background: var(--field);
    border-radius: 12px;
    padding: 12px 14px;
    font-size: var(--fs-callout);
    line-height: 1.4;
  }
  /* The fields drop the browser outline for their own look, so the keyboard needs this one */
  .term:focus-visible {
    border-radius: 0;
    box-shadow: inset 0 -2px 0 var(--accent);
  }
  .field textarea:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .private {
    min-height: 82px;
    gap: 16px;
    border-bottom: 0;
    font-size: var(--fs-row);
  }
  .note {
    margin: 0;
    font-size: var(--fs-subhead);
  }
</style>
