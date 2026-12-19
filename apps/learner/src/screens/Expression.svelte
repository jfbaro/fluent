<script lang="ts">
  /** Read an expression from the Library with its details and personal note. */
  import AudioRow from '../components/AudioRow.svelte';
  import ExpressionTitle from '../components/ExpressionTitle.svelte';
  import Icon from '../components/Icon.svelte';
  import MiniPlay from '../components/MiniPlay.svelte';
  import ConfirmSheet from '../components/ConfirmSheet.svelte';
  import Sheet, { SHEET_CLOSE_MS } from '../components/Sheet.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { toast } from '../components/Toast.svelte';
  import { app } from '../lib/app.svelte.ts';
  import { card as cardById, categoryName, officialCard } from '../lib/study/content.ts';
  import { LANGUAGE_NAMES, personalStatus, t, when } from '../lib/i18n/i18n.svelte.ts';
  import { overflows } from '../lib/overflow.ts';
  import { prefersReducedMotion } from '../lib/platform/platform.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings, translateLanguage } from '../lib/settings.svelte.ts';
  import { study } from '../lib/study/study.svelte.ts';
  import { highlight, meaningOf, translations } from '../lib/i18n/translations.svelte.ts';
  import { joinMeta } from '@fluent/shared/typeset';

  let { id }: { id: string } = $props();
  let menuOpen = $state(false);
  /** The words run under Restore to study: they fade there, and the button's area shows its top edge (0058) */
  let cut = $state(false);
  const fade = (more: boolean) => (cut = more);

  const record = $derived(app.personal.find((m) => m.id === id));
  // Read again when a personal expression changes, on this phone or another (decision 0189)
  const c = $derived.by(() => {
    void record;
    return cardById(id);
  });
  const cardState = $derived.by(() => {
    void study.revision;
    return study.card(id);
  });
  const hidden = $derived(!!cardState?.hidden);
  /** A shared expression the editor has made part of the catalog: point to that card (decision 0117) */
  const official = $derived(record && !record.private ? officialCard(record.term) : undefined);
  const parts = $derived(c ? highlight(c.x, c.t) : null);
  /** The language Translate shows; with none, the page shows no translation (decision 0093) */
  const translateTo = $derived(translateLanguage());
  const tr = $derived(c && translateTo && !c.personal ? translations.get(translateTo, c.i) : null);
  /** The meaning in the Meaning language, marked with the language it is really in, as on the card (Study) */
  const meaning = $derived(c ? meaningOf(c, settings.prefs.explanations) : null);
  const reviewLine = $derived.by(() => {
    const m = cardState?.memory;
    if (!m || m.state === 0) return t('notStudied');
    return t('nextReview', { when: when(m.dueAt.getTime()) });
  });
  const meta = $derived(
    c
      ? joinMeta([
          !c.personal && categoryName(c.c),
          reviewLine,
          record && personalStatus(record.private ? 'private' : record.status)
        ])
      : ''
  );

  async function restore() {
    try {
      await study.restore(id);
      toast(t('restored'));
    } catch {
      toast(t('changeFailed'));
    }
  }

  /** Says "hidden" only when the hide is saved; its Undo takes back that same action */
  async function hide() {
    menuOpen = false;
    if (!(await study.hide(id))) {
      toast(t('changeFailed'));
      return;
    }
    toast(t('cardHidden'), {
      label: t('undo'),
      run: () => void study.undoHide(id).catch(() => toast(t('changeFailed')))
    });
  }

  /** The form opens once the menu has left: until then the page under it cannot take the focus or typing */
  function edit() {
    menuOpen = false;
    setTimeout(() => router.go(`/library/${id}/edit`), prefersReducedMotion() ? 0 : SHEET_CLOSE_MS);
  }

  let deleteOpen = $state(false);
  let deleting = $state(false);

  /** Deleting private work asks first, names the expression and says what goes with it */
  function askDelete() {
    menuOpen = false;
    deleteOpen = true;
  }

  async function remove() {
    if (deleting) return;
    deleting = true;
    try {
      await app.deletePersonal(id);
      deleteOpen = false;
      router.back();
    } catch {
      deleteOpen = false;
      toast(t('deleteFailed'));
    } finally {
      deleting = false;
    }
  }
</script>

<div class="screen">
  <TopBar>
    {#snippet left()}
      <button class="back" onclick={() => router.back()}>
        <Icon name="back" size={28} />{t(
          router.route.from === '/progress' ? 'progress' : router.route.from === '/library' ? 'library' : 'back'
        )}
      </button>
    {/snippet}
    {#snippet right()}
      {#if c}<button class="icon-btn" aria-label={t('moreActions')} onclick={() => (menuOpen = true)}>
          <Icon name="more" size={26} />
        </button>{/if}
    {/snippet}
  </TopBar>
  <div class="surface">
    {#if c}
      <div class="scroll" class:fade-end={hidden && cut} use:overflows={fade}>
        {#if hidden}
          <p class="badge"><Icon name="eye-off" size={24} />{t('hiddenFromStudy')}</p>
        {/if}
        <ExpressionTitle text={c.t} place="page" />
        <div class="player"><AudioRow cardId={c.i} /></div>
        <hr class="divider" />
        {#if meaning?.text}
          <div class="playable">
            <p class="meaning" lang={meaning.lang}>{meaning.text}</p>
            <MiniPlay cardId={c.i} slot="meaning" label={t('playMeaning')} />
          </div>
        {:else if c.personal}
          <!-- A term saved alone is completed here, not by adding it again (decision 0189) -->
          <p class="caption">{t('meaningNeeded')}</p>
          <button class="btn-plain add-meaning" onclick={() => router.go(`/library/${id}/edit`)}>
            {t('addMeaning')}
          </button>
        {/if}
        {#if c.x}
          <div class="playable">
            <p class="example" lang="en">
              {#if parts}{parts.before}<strong>{parts.match}</strong>{parts.after}{:else}{c.x}{/if}
            </p>
            <MiniPlay cardId={c.i} slot="example" label={t('playExample')} />
          </div>
        {/if}
        {#if tr && translateTo}
          <div class="translation" lang={translateTo}>
            <p class="lang" lang={translateTo}>{LANGUAGE_NAMES[translateTo]}</p>
            <p class="tr">{tr[0]}</p>
            <p class="tr muted">{tr[1]}</p>
          </div>
        {/if}
        {#if c.personal && c.n}
          <div class="translation">
            <p class="lang">{t('privateNote')}</p>
            <p class="tr">{c.n}</p>
          </div>
        {:else if c.n}
          <div class="translation">
            <p class="lang">{t('usage')}</p>
            <p class="tr muted">{c.n}</p>
          </div>
        {/if}
        <p class="meta">{meta}</p>
        {#if official}
          <div class="translation official">
            <p class="lang">{t('officialNow')}</p>
            <p class="tr">{t('officialNowBody')}</p>
            <button class="btn-plain see-official" onclick={() => router.go(`/library/${official.i}`)}>
              {t('seeOfficialCard')}
            </button>
          </div>
        {/if}
      </div>
      {#if hidden}
        <div class="foot"><button class="btn-primary" onclick={restore}>{t('restoreToStudy')}</button></div>
      {/if}
    {/if}
  </div>
</div>

<Sheet open={menuOpen} onclose={() => (menuOpen = false)} label={t('moreActions')} close>
  <ul class="rows menu">
    {#if hidden}
      <li>
        <button
          class="row"
          onclick={() => {
            menuOpen = false;
            void restore();
          }}
        >
          <Icon name="undo" />{t('restoreToStudy')}
        </button>
      </li>
    {:else}
      <li><button class="row" onclick={hide}><Icon name="eye-off" />{t('hideFromStudy')}</button></li>
    {/if}
    {#if c?.personal}
      <li>
        <button class="row" onclick={edit}><Icon name="pencil" />{t('editExpression')}</button>
      </li>
      <li><button class="row danger" onclick={askDelete}><Icon name="trash" />{t('deleteExpression')}</button></li>
    {/if}
  </ul>
</Sheet>

<ConfirmSheet
  open={deleteOpen}
  onclose={() => (deleteOpen = false)}
  title={t('deleteTitle', { term: c?.t ?? '' })}
  body={record?.status === 'with_editor' ? `${t('deleteBody')} ${t('deleteWithdraws')}` : t('deleteBody')}
  danger
  confirm={{ label: t('deleteExpression'), onclick: remove, disabled: deleting }}
/>

<style>
  .back {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: var(--tap);
    font-size: var(--fs-row);
    color: var(--ink);
  }
  .badge {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 2px 0 26px;
    font-size: var(--fs-callout);
    letter-spacing: var(--track-small);
    color: var(--ink-2);
  }
  .player {
    margin: 28px 0 28px;
  }
  .divider {
    margin-bottom: 26px;
  }
  .example {
    color: var(--ink-2);
  }
  .example strong {
    color: var(--accent-text);
    font-weight: 700;
  }
  .translation {
    margin-bottom: 20px;
  }
  .lang {
    margin: 0 0 6px;
    font-size: var(--fs-footnote);
    letter-spacing: var(--track-small);
    color: var(--ink-2);
  }
  .tr {
    margin: 0 0 6px;
    font-size: var(--fs-row);
    line-height: 1.45;
  }
  .meta {
    margin: 26px 0 0;
    font-size: var(--fs-footnote);
    letter-spacing: var(--track-small);
    color: var(--ink-2);
  }
  .official {
    margin-top: 26px;
  }
  .see-official,
  .add-meaning {
    padding: 0;
    color: var(--accent-text);
  }
  .add-meaning {
    min-height: var(--tap);
    font-weight: 600;
  }
  .menu .row {
    gap: 18px;
  }
  .danger {
    color: var(--danger) !important;
  }
</style>
