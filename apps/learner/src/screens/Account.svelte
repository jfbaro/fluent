<script lang="ts">
  /** The learner controls how progress is saved, backed up and shared across their own phones (0114). */
  import { passkeysWork } from '@fluent/shared/passkey';
  import { usage } from '../lib/usage/usage.ts';
  import ButtonLabel from '../components/ButtonLabel.svelte';
  import EmailAddress from '@fluent/shared/components/EmailAddress.svelte';
  import Icon from '../components/Icon.svelte';
  import ConfirmSheet from '../components/ConfirmSheet.svelte';
  import NavRow from '../components/NavRow.svelte';
  import ToggleRow from '../components/ToggleRow.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { toast } from '../components/Toast.svelte';
  import { app } from '../lib/app.svelte.ts';
  import { applyBackup, readBackup, saveBackup, type RestorePreview } from '../lib/progress/backup.ts';
  import { LAST_BACKUP_KEY } from '../lib/progress/backup-offer.ts';
  import { formatDate, formatMoment, t } from '../lib/i18n/i18n.svelte.ts';
  import type { SyncProblem } from '../lib/progress/progress-sync.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import type { StringKey } from '../lib/i18n/strings.ts';
  import { study } from '../lib/study/study.svelte.ts';
  import { autoSyncChanged, syncNow, syncStatus } from '../lib/progress/sync-status.svelte.ts';

  /** What keeps the progress from reaching the account now, in the learner's words (decision 0114) */
  const PROBLEM: Record<NonNullable<SyncProblem>, StringKey> = {
    offline: 'accountSaveOffline',
    signedOut: 'accountSaveSignedOut',
    update: 'accountSaveNeedsUpdate',
    failed: 'accountSaveFailed'
  };

  let lastBackup = $state<number | null>(null);
  // Raw: the parsed file is handed to IndexedDB as it is, never wrapped in reactive state.
  let preview = $state.raw<Extract<RestorePreview, { ok: true }> | null>(null);
  let restoreError = $state<StringKey | null>(null);
  let signOutOpen = $state(false);
  let fileInput: HTMLInputElement | undefined = $state();

  $effect(() => {
    void app.db?.meta<number>(LAST_BACKUP_KEY).then((v) => (lastBackup = v ?? null));
  });

  /** Only a phone that can keep a passkey offers them (decision 0534) */
  let passkeys = $state(false);
  void passkeysWork().then((work) => (passkeys = work));

  let saving = $state(false);

  /** Usage statistics: counts uploaded about once a day, switched off here (decision 0011); a phone keeps counting */
  async function setShareUsage(on: boolean) {
    await settings.set('shareUsage', on);
    await usage.setEnabled(on);
  }

  async function setAutoSync(on: boolean) {
    await settings.set('autoSync', on);
    autoSyncChanged();
  }

  const manual = $derived(!settings.prefs.autoSync);
  const message = $derived.by(() => {
    const problem = syncStatus.problem;
    if (syncStatus.running) return null;
    if (problem === 'failed' && manual) return t('manualFailed');
    if (problem && problem !== 'offline') return t(PROBLEM[problem]);
    if (!syncStatus.pending && !problem) return null;
    if (!app.online) return t(manual ? 'manualOffline' : 'accountSaveOffline');
    return t(manual ? 'manualPending' : 'accountCardPending');
  });

  /** Save now: says how it went, and offers Sign in when the session has ended */
  async function sync() {
    if (syncStatus.running) return;
    const ok = await syncNow();
    const problem = syncStatus.problem;
    if (ok && !syncStatus.pending) toast(t('accountSaved'));
    else if (problem === 'signedOut')
      toast(t('accountSaveSignedOut'), { label: t('signIn'), run: () => app.signInAgain() });
    else if (!message) toast(t('accountSaveFailed'));
  }

  async function save() {
    if (!app.db || !app.account || saving) return;
    saving = true;
    const result = await saveBackup(app.db, app.account.id);
    saving = false;
    if (result === 'failed') toast(t('backupFailed'));
    if (result === 'saved') lastBackup = Date.now();
  }

  async function pickFile(e: Event) {
    // currentTarget is null once the handler awaits, so keep the element.
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || !app.account) return;
    input.value = '';
    restoreError = null;
    const account = app.account;
    let result;
    try {
      result = await readBackup(await file.text(), account.id);
    } catch {
      restoreError = 'restoreUnreadable';
      return;
    }
    if (account.id !== app.account?.id) return;
    if (!result.ok) {
      restoreError = result.reason === 'account' ? 'restoreWrongAccount' : 'restoreInvalid';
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
  <TopBar title={t('accountData')}>
    {#snippet left()}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back()}>
        <Icon name="back" size={28} />
      </button>{/snippet}
  </TopBar>
  <div class="surface">
    <div class="scroll content">
      <header>
        <p class="caption">{t('signedInAs')}</p>
        <p class="email"><EmailAddress address={app.account?.email ?? ''} /></p>
      </header>
      {#if passkeys}<ul class="rows"><NavRow label={t('passkeys')} path="/settings/passkeys" /></ul>{/if}
      <h2 class="group-title">{t('accountProgress')}</h2>
      <p class="body caption">{t('accountProgressBody')}</p>
      <ul class="rows">
        <ToggleRow
          label={t('saveAutomatically')}
          note={t(manual ? 'saveManuallyNote' : 'saveAutomaticallyNote')}
          checked={settings.prefs.autoSync}
          onchange={setAutoSync}
        />
      </ul>
      <div class="row when saved">
        <span class="pair">
          <span class="grow">{t('lastSaved')}</span>
          <span class="value caption">
            {syncStatus.lastSyncedAt ? formatMoment(syncStatus.lastSyncedAt) : t('never')}
          </span>
        </span>
      </div>
      {#if message}
        <p class="caption problem" role="status">
          {message}
          {#if syncStatus.problem === 'signedOut'}
            <button class="btn-text sign-in" onclick={() => app.signInAgain()}>{t('signIn')}</button>
          {/if}
        </p>
      {/if}
      <button
        class={manual && syncStatus.pending ? 'btn-primary' : 'btn-secondary'}
        disabled={syncStatus.running}
        aria-busy={syncStatus.running}
        onclick={sync}
      >
        <Icon name="cloud-up" size={24} /><ButtonLabel text={syncStatus.running ? t('savingNow') : t('saveNow')} />
      </button>
      <h2 class="group-title">{t('studyBackup')}</h2>
      <p class="body caption">{t('backupBody')}</p>
      <div class="row when last">
        <span class="pair">
          <span class="grow">{t('lastBackup')}</span>
          <span class="value caption">{lastBackup ? formatDate(lastBackup) : t('never')}</span>
        </span>
      </div>
      <button class="btn-secondary" disabled={saving} aria-busy={saving} onclick={save}>
        <Icon name="download" size={24} /><ButtonLabel text={t('saveBackup')} />
      </button>
      {#if restoreError}<p class="caption" role="alert">{t(restoreError)}</p>{/if}
      <button class="btn-secondary restore" onclick={() => fileInput?.click()}>
        <Icon name="document" size={24} /><ButtonLabel
          text={t(restoreError ? 'chooseAnotherFile' : 'restoreFromFile')}
        />
      </button>
      <input bind:this={fileInput} type="file" accept="application/json,.json" hidden onchange={pickFile} />
      <h2 class="group-title">{t('privacy')}</h2>
      <ul class="rows">
        <ToggleRow
          label={t('shareUsage')}
          note={t('shareUsageBody')}
          checked={settings.prefs.shareUsage}
          onchange={setShareUsage}
        />
      </ul>
      <div class="spacer"></div>
      <button class="btn-text signout whole-words" onclick={() => (signOutOpen = true)}>{t('signOut')}</button>
    </div>
  </div>
</div>

<!-- What leaves this phone is this phone's choice: a backup never changes it (decision 0184) -->
<ConfirmSheet
  open={!!preview}
  onclose={() => (preview = null)}
  title={t('restore')}
  body={`${preview ? t('restorePreview', { cards: preview.cards, reviews: preview.reviews, personal: preview.personal }) : ''} ${t('restoreKeepsChoices')}`}
  confirm={{ label: t('restore'), onclick: restore }}
/>

<ConfirmSheet
  open={signOutOpen}
  onclose={() => (signOutOpen = false)}
  title={t('signOutTitle')}
  body={t('signOutBody')}
  confirm={{
    label: t('signOut'),
    onclick: () => {
      signOutOpen = false;
      void app.signOut();
    }
  }}
/>

<style>
  .content {
    display: flex;
    flex-direction: column;
  }
  header {
    padding-bottom: 20px;
    border-bottom: 1px solid var(--line);
  }
  .email {
    margin: 4px 0 0;
    font-size: var(--fs-row);
    font-weight: 600;
  }
  .body {
    margin-bottom: 16px;
  }
  /* A row without its rule; the date moves under its label when both do not fit on one line */
  .when {
    flex: none;
    font-size: var(--fs-subhead);
    letter-spacing: var(--track-small);
    min-height: 0;
    margin-bottom: 16px;
    padding: 0;
    border-bottom: 0;
  }
  .saved {
    margin-top: 16px;
  }
  .problem {
    margin: 0 0 16px;
  }
  .sign-in {
    display: block;
    margin-left: -4px;
    font-size: var(--fs-row);
    font-weight: 600;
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
</style>
