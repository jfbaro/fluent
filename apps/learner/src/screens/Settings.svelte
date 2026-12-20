<script lang="ts">
  /** The learner’s settings and current account status, including what stays on this phone (0145). */
  import { copyText } from '@fluent/shared/clipboard';
  import EmailAddress from '@fluent/shared/components/EmailAddress.svelte';
  import { app } from '../lib/app.svelte.ts';
  import { player } from '../lib/audio.svelte.ts';
  import Avatar from '../components/Avatar.svelte';
  import Icon from '../components/Icon.svelte';
  import Sheet from '../components/Sheet.svelte';
  import NavRow from '../components/NavRow.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { formatBytes, formatSpeed, LANGUAGE_NAMES, t, uiLanguage } from '../lib/i18n/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import { sw } from '../lib/release/sw-client.svelte.ts';
  import { SUPPORT, supportDestinations } from '../lib/support.ts';
  import pixQr from '../assets/pix-qr.svg';
  import { usage } from '../lib/usage/usage.ts';
  import { homeScreen } from '../lib/platform/home-screen.svelte.ts';
  import { reminders } from '../lib/reminders.svelte.ts';
  import { listenPublished } from '../lib/listen/listen-entry.ts';
  import { guidanceFor } from '../lib/listen/listen-choices.ts';
  import { syncStatus } from '../lib/progress/sync-status.svelte.ts';
  import { REPOSITORY_URL } from '@fluent/shared/repository';
  import { reportIssueUrl } from '../lib/usage/report.ts';
  import { shareFluent } from '../lib/share.ts';
  import { toast } from '../components/Toast.svelte';
  import { joinMeta } from '@fluent/shared/typeset';

  const p = $derived(settings.prefs);
  /** What the account card says about the progress kept in the account (decisions 0114 and 0145) */
  const accountLine = $derived.by(() => {
    if (syncStatus.running) return t('savingNow');
    if (syncStatus.problem && syncStatus.problem !== 'offline') return t('accountCardProblem');
    if (syncStatus.pending || syncStatus.problem === 'offline') {
      if (!p.autoSync) return t(app.online ? 'manualPending' : 'manualOffline');
      return t(app.online ? 'accountCardPending' : 'accountCardWaiting');
    }
    if (!p.autoSync) return t('accountCardOff');
    return t(syncStatus.lastSyncedAt ? 'accountCardSaved' : 'accountCardNotYet');
  });
  const email = $derived(app.account?.email ?? '');
  const guidance = $derived(
    guidanceFor(p.listenGuidance, p.listenIntroHeard) === 'guided' ? t('guided') : t('minimal')
  );
  $effect(() => void sw.request({ type: 'status' }));

  // A phone still on monthly reminders shows weekly: it moves to them at its next launch online (decision 0112)
  const reminderLabel = $derived(
    reminders.choice === 'daily'
      ? t('remindersAfterADay')
      : reminders.choice === 'off'
        ? t('remindersOff')
        : t('remindersWeekly')
  );
  const support = supportDestinations();
  let supportOpen = $state(false);
  let copied = $state(false);
  let copyFailed = $state(false);

  function openSupport() {
    supportOpen = true;
    copyFailed = false;
    copied = false;
    usage.count('support.opened');
  }

  async function copyPix() {
    copied = await copyText(support?.pixKey ?? '');
    copyFailed = !copied;
    if (copied) usage.count('support.pix');
  }
</script>

<div class="screen">
  <TopBar title={t('settings')} />
  <div class="surface">
    <div class="scroll">
      <!-- The account first, as on an iPhone: who is signed in and whether the progress is kept (decision 0145) -->
      <div class="account-card">
        <Avatar fallback={email.charAt(0).toUpperCase()} />
        <button class="account" data-destination="/settings/account" onclick={() => router.go('/settings/account')}>
          <span class="who">
            <span class="email"><EmailAddress address={email} /></span>
            <span class="state whole-words">{accountLine}</span>
          </span>
          <span class="chev"><Icon name="chevron" size={22} stroke={2.1} /></span>
        </button>
      </div>
      <h2 class="group-title">{t('learning')}</h2>
      <ul class="rows">
        <NavRow
          label={t('study')}
          value={p.newPerDay === 0 ? t('reviewsOnly') : t('newPerDayValue', { n: p.newPerDay })}
          path="/settings/study"
        />
        <NavRow
          label={t('explanations')}
          lang={p.explanations}
          value={LANGUAGE_NAMES[p.explanations] ?? ''}
          path="/settings/explanations"
        />
        <NavRow
          label={t('pronunciation')}
          value={joinMeta([player.accentLabel(), formatSpeed(p.speed)])}
          path="/settings/pronunciation"
        />
        {#if listenPublished()}
          <NavRow
            label={t('listen')}
            value={joinMeta([guidance, t('secondsShort', { n: p.listenThink })])}
            path="/settings/listen"
          />
        {/if}
      </ul>
      <h2 class="group-title">{t('thisPhone')}</h2>
      <ul class="rows">
        <NavRow label={t('appearanceLanguage')} path="/settings/appearance" />
        <NavRow label={t('reminders')} value={reminderLabel} path="/settings/reminders" />
        <NavRow
          label={t('offlineDownloads')}
          value={sw.status.verifiedBytes ? formatBytes(sw.status.verifiedBytes) : ''}
          path="/settings/downloads"
        />
        {#if homeScreen.offered}
          <NavRow label={t('addToHomeScreen')} onclick={() => homeScreen.add()} />
        {/if}
      </ul>
      <h2 class="group-title">{t('about')}</h2>
      <ul class="rows">
        <li>
          <a
            class="row"
            href={reportIssueUrl()}
            aria-describedby="report-public"
            aria-label={t('reportIssue')}
            target="_blank"
            rel="noopener noreferrer"
            onclick={() => void usage.reportAttempt(uiLanguage()).catch(() => undefined)}
          >
            <span class="grow">
              {t('reportIssue')}<span id="report-public" class="caption">{t('reportPublic')}</span>
            </span><span class="mark"><Icon name="external" size={22} /></span>
          </a>
        </li>
        {#if app.invitationInfo?.mode === 'invitations'}
          <NavRow label={t('invite')} value={String(app.invitationInfo.available)} path="/settings/invitations" />
        {:else if app.invitationInfo?.mode !== 'paused'}
          <li>
            <button class="row" onclick={() => void shareFluent('settings', toast)}>
              <span class="grow">{t('shareFluent')}</span><span class="mark"><Icon name="share" size={22} /></span>
            </button>
          </li>
        {/if}
        <NavRow label={t('aboutFluent')} path="/settings/about" />
      </ul>
      <!-- The quiet last lines: who made Fluent, and where its open source code is (decisions 0013, 0049 and 0122) -->
      <footer class="colophon">
        {#if support}
          <button class="quiet" onclick={openSupport}>{t('supportLine', { name: SUPPORT.creator })}</button>
        {/if}
        <a class="quiet" href={REPOSITORY_URL} target="_blank" rel="noopener noreferrer">{t('openSourceOnGitHub')}</a>
      </footer>
    </div>
  </div>
</div>

{#if support}
  <Sheet open={supportOpen} onclose={() => (supportOpen = false)} label={t('supportTitle')} close>
    <div class="support">
      <h2 class="sheet-title">{t('supportTitle')}</h2>
      <p class="sheet-body">{t('supportBody', { name: SUPPORT.creator })}</p>
      <!-- Before the ways to give: anyone can read every line of the app they are supporting (decision 0122) -->
      <a class="open-source" href={REPOSITORY_URL} target="_blank" rel="noopener noreferrer">
        {t('openSourceNote')} <span class="see">{t('seeOnGitHub')}</span>
      </a>
      {#if support.kofiUrl}
        <a
          class="btn-primary"
          href={support.kofiUrl}
          target="_blank"
          rel="noopener noreferrer"
          onclick={() => usage.count('support.kofi')}
        >
          {t('coffeeOnKofi')}
        </a>
      {/if}
      {#if support.pixKey}
        <!-- Pix: the key to paste into this phone's bank app first, where it shows without scrolling, then the QR code
           for another phone's (decision 0080) -->
        <div class="pix" class:after={!!support.kofiUrl}>
          <span class="caption">{t('pixKey')}</span>
          <span class="key">{support.pixKey}</span>
          {#if copyFailed}<p role="status" class="caption">{t('pixCopyFailed')}</p>{/if}
          <button class="btn-secondary copy" onclick={copyPix}>
            {copied ? t('keyCopied') : t(copyFailed ? 'tryAgain' : 'copyKey')}
          </button>
          <img class="qr" src={pixQr} alt={t('pixQr')} width="152" height="152" />
        </div>
      {/if}
    </div>
  </Sheet>
{/if}

<style>
  /* Every row of a list here, the switch rows of ToggleRow included */
  .rows :global(.row) {
    min-height: 54px;
    padding: 8px 0;
    font-size: var(--fs-row);
  }
  .group-title {
    margin-top: 20px;
  }
  .group-title:first-child {
    margin-top: 4px;
  }
  #report-public {
    display: block;
    margin-top: 4px;
  }
  /* The account card: grey like a field, the signed-in address and one line about the progress in the account */
  .account-card {
    container-type: inline-size;
    font-size: var(--fs-row);
    display: flex;
    align-items: center;
    gap: 14px;
    width: 100%;
    min-height: 72px;
    margin: 4px 0 6px;
    padding-inline-start: 14px;
    border-radius: 18px;
    background: var(--field);
  }
  .account {
    display: flex;
    align-items: center;
    align-self: stretch;
    flex: 1;
    min-width: 0;
    gap: 14px;
    padding: 12px 14px 12px 0;
    text-align: left;
  }
  .who {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    flex: 1;
    gap: 2px;
    min-width: 0;
  }
  .email {
    font-size: var(--fs-row);
    font-weight: 600;
    overflow-wrap: break-word;
  }
  .state {
    font-size: var(--fs-footnote);
    letter-spacing: var(--track-small);
    line-height: 1.35;
    color: var(--ink-2);
  }
  .account .chev {
    flex: none;
    color: var(--ink-3);
  }
  /* Report an issue leaves the app for GitHub, so it is a link drawn as a row */
  a.row {
    text-decoration: none;
    -webkit-user-select: none;
    user-select: none;
  }
  /* What an About row does, drawn on the right where other rows have their chevron */
  .mark {
    display: grid;
    flex: none;
    color: var(--ink-2);
  }
  /* Deliberately quiet: the last lines of Settings, small and centred, never during study. Secondary ink, not the
     fainter third, so small text still reads clearly (4.5:1) */
  .colophon {
    display: grid;
    justify-items: center;
    margin: 30px 0 4px;
  }
  .quiet {
    display: inline-flex;
    align-items: center;
    min-height: var(--tap);
    padding: 0 16px;
    font-size: var(--fs-caption);
    letter-spacing: var(--track-small);
    color: var(--ink-2);
    text-align: center;
    text-decoration: none;
  }
  .support {
    text-align: center;
    text-wrap: balance;
  }
  .support p {
    text-wrap: balance;
  }
  .sheet-body {
    font-size: var(--fs-subhead);
    letter-spacing: var(--track-small);
  }
  /* A postscript to the note, in its ink and one size smaller; the part that leaves the app is in link colour */
  .open-source {
    display: block;
    min-height: var(--tap);
    margin: -16px 0 14px;
    padding: 10px 0;
    font-size: var(--fs-footnote);
    letter-spacing: var(--track-small);
    line-height: 1.45;
    color: var(--ink-2);
    text-decoration: none;
  }
  /* Give the link its own line and let longer labels wrap with the system type size. */
  .see {
    color: var(--accent-text);
    font-weight: 600;
    display: block;
  }
  .pix {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    justify-items: center;
    padding: 14px 16px 18px;
    border-radius: var(--radius-control);
    background: var(--field);
  }
  /* Black on white in Day and Night alike: bank apps read a dark code on a light ground, not the other way round */
  .qr {
    display: block;
    max-width: 100%;
    height: auto;
    margin-top: 18px;
    border-radius: 12px;
  }
  /* A key longer than the sheet is wide breaks where it must (line-breaks.css): its cell may be narrower than it */
  .key {
    max-width: 100%;
    margin-top: 2px;
    font-size: var(--fs-footnote);
    letter-spacing: var(--track-small);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    -webkit-user-select: all;
    user-select: all;
  }
  /* On the grey of its card the button takes the sheet's own colour, so it still reads as a button */
  .copy {
    margin-top: 14px;
    background: var(--surface);
  }
  .pix.after {
    margin-top: 14px;
  }
  /* Keep editing the avatar available. Give the progress line the space below the initials on narrow rows. */
  @container (max-width:18em) {
    .account-card .who .state {
      max-width: none;
    }
    .account-card :global(.avatar) {
      align-self: flex-start;
      margin-block-start: 12px;
    }
    .email {
      min-height: var(--tap);
      align-content: center;
    }
    .state {
      margin-inline-start: calc(-1 * (var(--tap) + var(--account-gap, 14px)));
      margin-top: 6px;
    }
  }
  @container (max-width:12em) {
    .account {
      align-items: flex-start;
    }
    .account .chev {
      align-content: center;
      height: var(--tap);
    }
    .account-card .who .email {
      max-width: none;
      margin-top: calc(var(--tap) + 10px);
      margin-inline-start: calc(-1 * (var(--tap) + var(--account-gap, 14px)));
    }
  }
  @media (max-width: 359px) {
    .account-card {
      --account-gap: 6px;
      gap: var(--account-gap);
      padding-inline-start: 6px;
    }
    .account {
      gap: 4px;
      padding-inline-end: 6px;
    }
  }
</style>
