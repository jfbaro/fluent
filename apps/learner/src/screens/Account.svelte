<script lang="ts">
  import { usage } from '../lib/usage.ts';
  import ButtonLabel from '../components/ButtonLabel.svelte';
  import EmailAddress from '@fluent/shared/components/EmailAddress.svelte';
  import Icon from '../components/Icon.svelte';
  import Sheet from '../components/Sheet.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { toast } from '../components/Toast.svelte';
  import { app } from '../lib/app.svelte.ts';
  import { applyBackup, createBackup, readBackup, type RestorePreview } from '../lib/backup.ts';
  import { formatDate, t } from '../lib/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { study } from '../lib/study.svelte.ts';

  let lastBackup = $state<number | null>(null);
  // Raw: the parsed file is handed to IndexedDB as it is, never wrapped in reactive state.
  let preview = $state.raw<Extract<RestorePreview, { ok: true }> | null>(null);
  let signOutOpen = $state(false);
  let fileInput: HTMLInputElement | undefined = $state();

  $effect(() => {
    void app.db?.meta<number>('lastBackupAt').then((v) => (lastBackup = v ?? null));
  });

  let saving = $state(false);

  /** The backup date changes only once the file was handed to the share sheet or the download; a cancel keeps it */
  async function save() {
    if (!app.db || !app.account || saving) return;
    saving = true;
    try {
      let made: Awaited<ReturnType<typeof createBackup>>;
      try {
        made = await createBackup(app.db, app.account.id);
      } catch (err) {
        console.warn('backup failed', err);
        toast(t('backupFailed'));
        return;
      }
      const { blob, filename } = made;
      const file = new File([blob], filename, { type: 'application/json' });
      const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
      try {
        if (nav.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
          await navigator.share({ files: [file], title: filename });
        } else {
          const url = URL.createObjectURL(blob);
          const a = Object.assign(document.createElement('a'), { href: url, download: filename });
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 10_000);
        }
      } catch {
        return; // the learner dismissed the share sheet: no backup was made
      }
      lastBackup = Date.now();
      await app.db.setMeta('lastBackupAt', lastBackup).catch(() => undefined);
      usage.count('backup.export');
    } finally {
      saving = false;
    }
  }

  async function pickFile(e: Event) {
    // currentTarget is null once the handler awaits, so keep the element.
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || !app.account) return;
    const result = await readBackup(await file.text(), app.account.id);
    input.value = '';
    if (!result.ok) {
      toast(result.reason === 'account' ? t('restoreWrongAccount') : t('restoreInvalid'));
      return;
    }
    preview = result;
  }

  async function restore() {
    if (!preview || !app.db) return;
    const file = preview.file;
    preview = null;
    try {
      await applyBackup(app.db, file);
    } catch (err) {
      console.warn('restore failed', err);
      toast(t('restoreFailed'));
      return;
    }
    usage.count('backup.import');
    study.dispose();
    await app.retry();
    toast(t('restoreDone'));
  }
</script>

<div class="screen">
  <TopBar title={t('accountBackup')}>
    {#snippet left()}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back()}>
        <Icon name="back" size={28} />
      </button>{/snippet}
  </TopBar>
  <div class="surface">
    <div class="scroll content">
      <div class="who">
        <span class="avatar"><Icon name="person" size={46} stroke={1.5} /></span>
        <div class="who-text">
          <p class="caption">{t('signedInAs')}</p>
          <p class="email"><EmailAddress address={app.account?.email ?? ''} /></p>
        </div>
      </div>
      <hr class="divider" />
      <h2 class="group-title section">{t('studyBackup')}</h2>
      <p class="body">{t('backupBody')}</p>
      <div class="row last">
        <Icon name="clock" size={26} />
        <span class="pair">
          <span class="grow">{t('lastBackup')}</span>
          <span class="value">{lastBackup ? formatDate(lastBackup) : t('never')}</span>
        </span>
      </div>
      <button class="btn-primary" disabled={saving} aria-busy={saving} onclick={save}>{t('saveBackup')}</button>
      <button class="btn-secondary restore" onclick={() => fileInput?.click()}>
        <Icon name="document" size={26} /><ButtonLabel text={t('restoreFromFile')} />
      </button>
      <input bind:this={fileInput} type="file" accept="application/json,.json" hidden onchange={pickFile} />
      <div class="spacer"></div>
      <button class="btn-text signout" onclick={() => (signOutOpen = true)}>{t('signOut')}</button>
    </div>
  </div>
</div>

<Sheet open={!!preview} onclose={() => (preview = null)} label={t('restore')}>
  <h2 class="sheet-title">{t('restore')}</h2>
  <p class="sheet-body">
    {preview ? t('restorePreview', { cards: preview.cards, reviews: preview.reviews, personal: preview.personal }) : ''}
  </p>
  <button class="btn-primary" onclick={restore}>{t('restore')}</button>
  <button class="btn-plain cancel" onclick={() => (preview = null)}>{t('cancel')}</button>
</Sheet>

<Sheet open={signOutOpen} onclose={() => (signOutOpen = false)} label={t('signOutTitle')}>
  <h2 class="sheet-title">{t('signOutTitle')}</h2>
  <p class="sheet-body">{t('signOutBody')}</p>
  <button
    class="btn-primary"
    onclick={() => {
      signOutOpen = false;
      void app.signOut();
    }}
  >
    {t('signOut')}
  </button>
  <button class="btn-plain cancel" onclick={() => (signOutOpen = false)}>{t('cancel')}</button>
</Sheet>

<style>
  .content {
    display: flex;
    flex-direction: column;
  }
  .who {
    display: flex;
    align-items: center;
    gap: 18px;
    padding-bottom: 26px;
  }
  .avatar {
    display: grid;
    color: var(--ink);
  }
  .who-text {
    flex: 1;
    min-width: 0;
  }
  .who-text .caption {
    margin: 0;
    font-size: var(--fs-subhead);
  }
  .email {
    margin: 2px 0 0;
    font-size: var(--fs-list-title);
    font-weight: 500;
  }
  .section {
    margin: 30px 0 10px;
  }
  .body {
    margin: 0 0 26px;
    font-size: var(--fs-row);
    line-height: 1.42;
    color: var(--ink-2);
  }
  /* A row without its rule; the date moves under its label when both do not fit on one line */
  .last {
    flex: none;
    gap: 14px;
    min-height: 0;
    margin-bottom: 26px;
    padding: 0;
    border-bottom: 0;
  }
  .restore {
    margin-top: 16px;
  }
  .spacer {
    flex: 1;
    min-height: 40px;
  }
  .signout {
    align-self: flex-start;
    min-width: var(--tap);
    min-height: var(--tap);
    font-size: var(--fs-row);
    font-weight: 600;
  }
  .cancel {
    display: block;
    width: 100%;
    margin-top: 8px;
    min-height: 54px;
  }
</style>
