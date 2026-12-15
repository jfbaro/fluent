<script lang="ts">
  import { player } from '../lib/audio.svelte.ts';
  import Icon from '../components/Icon.svelte';
  import Sheet from '../components/Sheet.svelte';
  import ToggleRow from '../components/ToggleRow.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { formatBytes, formatSpeed, LANGUAGE_NAMES, t, uiLanguage } from '../lib/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import { sw } from '../lib/sw-client.svelte.ts';
  import { SUPPORT, supportDestinations } from '../lib/support.ts';
  import pixQr from '../assets/pix-qr.svg';
  import { usage } from '../lib/usage.ts';
  import { homeScreen } from '../lib/home-screen.svelte.ts';
  import { reminders } from '../lib/reminders.svelte.ts';
  import { listenPublished } from '../lib/listen-entry.ts';
  import { REPOSITORY_URL } from '@fluent/shared/repository';
  import { reportIssueUrl } from '../lib/report.ts';
  import { shareFluent } from '../lib/share.ts';
  import { toast } from '../components/Toast.svelte';
  import { joinMeta } from '@fluent/shared/typeset';
  import { TOPICS } from '@fluent/shared/catalog';
  import { catalogCards } from '../lib/content.ts';
  import { catalogTopics } from '../lib/new-card-choice.ts';

  const p = $derived(settings.prefs);
  /** Topics show once the catalog has cards in more than one (decision 0082) */
  const topicsOffered = catalogTopics(catalogCards()).size > 1;
  const appearance = $derived(
    p.appearance === 'day' ? t('day') : p.appearance === 'night' ? t('night') : t('automatic')
  );
  const iface = $derived(p.interface === 'auto' ? LANGUAGE_NAMES[uiLanguage()] : LANGUAGE_NAMES[p.interface]);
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

  function openSupport() {
    supportOpen = true;
    copied = false;
    usage.count('support.opened');
  }

  async function copyPix() {
    try {
      await navigator.clipboard.writeText(support?.pixKey ?? '');
      copied = true;
      usage.count('support.pix');
    } catch {
      copied = false;
    }
  }
</script>

{#snippet link(label: string, value: string, path: string)}
  <li>
    <button class="row" onclick={() => router.go(path)}>
      <span class="pair">
        <span class="grow">{label}</span>{#if value}<span class="value">{value}</span>{/if}
      </span><span class="chev">
        <Icon name="chevron" size={22} stroke={2.1} />
      </span>
    </button>
  </li>
{/snippet}

<div class="screen">
  <TopBar title={t('settings')} />
  <div class="surface">
    <div class="scroll">
      <h2 class="group-title">{t('preferences')}</h2>
      <ul class="rows">
        {@render link(t('appearance'), appearance, '/settings/appearance')}
        {@render link(t('interface'), iface ?? '', '/settings/interface')}
        {@render link(t('explanations'), LANGUAGE_NAMES[p.explanations] ?? '', '/settings/explanations')}
        {@render link(
          t('pronunciation'),
          joinMeta([player.accentLabel(), formatSpeed(p.speed)]),
          '/settings/pronunciation'
        )}
      </ul>
      <h2 class="group-title">{t('study')}</h2>
      <ul class="rows">
        {@render link(t('newCardsPerDay'), String(p.newPerDay), '/settings/new-cards')}
        {#if topicsOffered}
          {@render link(
            t('topics'),
            p.topics.length === TOPICS.length
              ? t('topicsAll')
              : t('countOf', { n: p.topics.length, total: TOPICS.length }),
            '/settings/topics'
          )}
        {/if}
        <ToggleRow
          label={t('confirmBeforeHiding')}
          checked={p.confirmHide}
          onchange={(v) => settings.set('confirmHide', v)}
        />
        <ToggleRow
          label={t('confirmBeforeSharing')}
          checked={p.confirmShare}
          onchange={(v) => settings.set('confirmShare', v)}
        />
        <ToggleRow
          label={t('swipeFeedback')}
          checked={p.swipeFeedback}
          onchange={(v) => {
            usage.count(v ? 'feedback.turnedOn' : 'feedback.turnedOff');
            void settings.set('swipeFeedback', v);
          }}
        />
        {@render link(t('swipeGuide'), '', '/settings/swipe-guide')}
        {#if listenPublished()}
          {@render link(
            t('listen'),
            joinMeta([t('secondsShort', { n: p.listenThink }), formatSpeed(p.listenSpeed)]),
            '/settings/listen'
          )}
        {/if}
        {@render link(t('advanced'), '', '/settings/advanced')}
      </ul>
      <h2 class="group-title">{t('yourData')}</h2>
      <ul class="rows">
        {@render link(
          t('offlineDownloads'),
          sw.status.verifiedBytes ? formatBytes(sw.status.verifiedBytes) : '',
          '/settings/downloads'
        )}
        {@render link(t('accountBackup'), '', '/settings/account')}
      </ul>
      <h2 class="group-title">{t('thisPhone')}</h2>
      <ul class="rows">
        {@render link(t('reminders'), reminderLabel, '/settings/reminders')}
        {#if homeScreen.offered}
          <li>
            <button class="row" onclick={() => homeScreen.add()}>
              <span class="grow">{t('addToHomeScreen')}</span><span class="chev">
                <Icon name="chevron" size={22} stroke={2.1} />
              </span>
            </button>
          </li>
        {/if}
      </ul>
      <h2 class="group-title">{t('about')}</h2>
      <ul class="rows">
        <li>
          <a
            class="row"
            href={reportIssueUrl()}
            target="_blank"
            rel="noopener noreferrer"
            onclick={() => usage.count('report.opened')}
          >
            <span class="grow">{t('reportIssue')}</span><span class="mark"><Icon name="alert" size={22} /></span>
          </a>
        </li>
        <li>
          <button class="row" onclick={() => void shareFluent('settings', toast)}>
            <span class="grow">{t('shareFluent')}</span><span class="mark"><Icon name="share" size={22} /></span>
          </button>
        </li>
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
        <button class="btn-secondary copy" onclick={copyPix}>{copied ? t('keyCopied') : t('copyKey')}</button>
        <img class="qr" src={pixQr} alt={t('pixQr')} width="152" height="152" />
      </div>
    {/if}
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
    color: var(--ink-2);
    text-align: center;
    text-decoration: none;
  }
  /* A postscript to the note, in its ink and one size smaller; the part that leaves the app is in link colour */
  .open-source {
    display: block;
    min-height: var(--tap);
    margin: -16px 0 14px;
    padding: 10px 0;
    font-size: var(--fs-footnote);
    line-height: 1.4;
    color: var(--ink-2);
    text-decoration: none;
  }
  /* Kept in one piece: where the whole line does not fit, it starts the second line on its own */
  .see {
    color: var(--accent-text);
    font-weight: 600;
    white-space: nowrap;
  }
  .pix {
    display: grid;
    justify-items: center;
    padding: 14px 16px 18px;
    border-radius: 16px;
    background: var(--field);
    text-align: center;
  }
  /* Black on white in Day and Night alike: bank apps read a dark code on a light ground, not the other way round */
  .qr {
    display: block;
    width: 152px;
    height: 152px;
    margin-top: 18px;
    border-radius: 12px;
  }
  /* A key longer than the sheet is wide breaks where it must (line-breaks.css): its cell may be narrower than it */
  .key {
    max-width: 100%;
    margin-top: 2px;
    font-size: var(--fs-footnote);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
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
</style>
