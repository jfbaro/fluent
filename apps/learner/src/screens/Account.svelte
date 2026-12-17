<script lang="ts">
  import { usage } from '../lib/usage.ts';
  import ButtonLabel from '../components/ButtonLabel.svelte';
  import EmailAddress from '@fluent/shared/components/EmailAddress.svelte';
  import Icon from '../components/Icon.svelte';
  import Sheet from '../components/Sheet.svelte';
  import ToggleRow from '../components/ToggleRow.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { toast } from '../components/Toast.svelte';
  import { app } from '../lib/app.svelte.ts';
  import { applyBackup, readBackup, saveBackup, type RestorePreview } from '../lib/backup.ts';
  import { LAST_BACKUP_KEY } from '../lib/backup-offer.ts';
  import { formatDate, formatMoment, t } from '../lib/i18n.svelte.ts';
  import type { SyncProblem } from '../lib/progress-sync.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import type { StringKey } from '../lib/strings.ts';
  import { study } from '../lib/study.svelte.ts';
  import { autoSyncChanged, syncNow, syncStatus } from '../lib/sync-status.svelte.ts';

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
      <div class="who">
        <span class="avatar"><Icon name="person" size={46} stroke={1.5} /></span>
        <div class="who-text">
          <p class="caption">{t('signedInAs')}</p>
          <p class="email"><EmailAddress address={app.account?.email ?? ''} /></p>
        </div>
      </div>
      <hr class="divider" />
      <h2 class="group-title section">{t('accountProgress')}</h2>
      <p class="body">{t('accountProgressBody')}</p>
      <ul class="rows">
        <ToggleRow
          label={t('saveAutomatically')}
          note={t('saveAutomaticallyNote')}
          checked={settings.prefs.autoSync}
          onchange={setAutoSync}
        />
      </ul>
      <div class="row when saved">
        <Icon name="clock" size={26} />
        <span class="pair">
          <span class="grow">{t('lastSaved')}</span>
          <span class="value">{syncStatus.lastSyncedAt ? formatMoment(syncStatus.lastSyncedAt) : t('never')}</span>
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
        <Icon name="cloud-up" size={26} /><ButtonLabel text={syncStatus.running ? t('savingNow') : t('saveNow')} />
      </button>
      <h2 class="group-title section">{t('studyBackup')}</h2>
      <p class="body">{t('backupBody')}</p>
      <div class="row when last">
        <Icon name="clock" size={26} />
        <span class="pair">
          <span class="grow">{t('lastBackup')}</span>
          <span class="value">{lastBackup ? formatDate(lastBackup) : t('never')}</span>
        </span>
      </div>
      <button class="btn-secondary" disabled={saving} aria-busy={saving} onclick={save}>
        <Icon name="document" size={26} /><ButtonLabel text={t('saveBackup')} />
      </button>
      {#if restoreError}<p class="caption" role="alert">{t(restoreError)}</p>{/if}
      <button class="btn-secondary restore" onclick={() => fileInput?.click()}>
        <Icon name="document" size={26} /><ButtonLabel
          text={t(restoreError ? 'chooseAnotherFile' : 'restoreFromFile')}
        />
      </button>
      <input bind:this={fileInput} type="file" accept="application/json,.json" hidden onchange={pickFile} />
      <h2 class="group-title section">{t('usageStatistics')}</h2>
      <ul class="rows">
        <ToggleRow
          label={t('shareUsage')}
          note={t('shareUsageBody')}
          checked={settings.prefs.shareUsage}
          onchange={setShareUsage}
        />
      </ul>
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
  <!-- What leaves this phone is this phone's choice: a backup never changes it (decision 0184) -->
  <p class="sheet-body">{t('restoreKeepsChoices')}</p>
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
  .when {
    flex: none;
    gap: 14px;
    min-height: 0;
    margin-bottom: 26px;
    padding: 0;
    border-bottom: 0;
  }
  .saved {
    margin-top: 18px;
  }
  .problem {
    margin: -12px 0 22px;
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
  .cancel {
    display: block;
    width: 100%;
    margin-top: 8px;
    min-height: 54px;
  }
</style>
