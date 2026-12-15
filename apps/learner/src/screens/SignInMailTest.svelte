<script lang="ts">
  /**
   * Staging only (decision 0124): the Gmail links tried on real phones and computers, with our real sender, before
   * one is chosen for the code screen's button. Back goes to the code screen, whose sign-in is still waiting. Remove
   * with lib/gmail-test-links.ts and the Worker's mailTest option once the owner has chosen.
   */
  import Brand from '../components/Brand.svelte';
  import Icon from '../components/Icon.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { toast } from '../components/Toast.svelte';
  import { app } from '../lib/app.svelte.ts';
  import { gmailTestLinks, testReport, type TestResult } from '../lib/gmail-test-links.ts';
  import { t } from '../lib/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';

  const sender = $derived(app.signInOptions?.mailTest?.sender ?? '');
  const links = $derived(sender ? gmailTestLinks(app.pendingEmail, sender) : []);
  let results: Record<string, TestResult | undefined> = $state({});
  const CHOICES: [TestResult, 'mailTestWorked' | 'mailTestNoSearch' | 'mailTestError'][] = [
    ['worked', 'mailTestWorked'],
    ['no-search', 'mailTestNoSearch'],
    ['error', 'mailTestError']
  ];

  // Production has no such page, and neither has a sign-in that is no longer waiting
  $effect(() => {
    if (!app.pendingEmail || !sender) router.go('/sign-in/code', { replace: true, direction: 'back' });
  });

  async function copy() {
    const standalone =
      matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
    const report = testReport(links, results, { standalone, userAgent: navigator.userAgent });
    try {
      await navigator.clipboard.writeText(report);
      toast(t('mailTestCopied'));
    } catch {
      // The report is on the screen below, to select by hand
    }
  }
</script>

<div class="screen">
  <TopBar>
    {#snippet left()}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back()}>
        <Icon name="back" size={28} />
      </button>{/snippet}
    {#snippet center()}<Brand />{/snippet}
  </TopBar>
  <div class="surface">
    <div class="scroll screen-intro list">
      <h1 class="screen-title">{t('mailTestTitle')}</h1>
      <p class="screen-lead">{t('mailTestLead', { sender })}</p>
      {#each links as link (link.id)}
        <section class="link" aria-label={link.id}>
          <a class="btn-secondary" href={link.url} target="_blank" rel="noopener noreferrer">
            <strong>{link.id}</strong><span class="form">{link.form}</span>
          </a>
          <div class="choices" role="group" aria-label={link.id}>
            {#each CHOICES as [value, label] (value)}
              <button
                type="button"
                class="choice"
                class:picked={results[link.id] === value}
                aria-pressed={results[link.id] === value}
                onclick={() => (results[link.id] = value)}
              >
                {t(label)}
              </button>
            {/each}
          </div>
        </section>
      {/each}
      <button type="button" class="btn-primary copy" onclick={copy}>{t('mailTestCopy')}</button>
    </div>
  </div>
</div>

<style>
  .list {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .screen-lead {
    margin-bottom: 4px;
  }
  .link {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .link a {
    text-decoration: none;
  }
  .form {
    font-size: var(--fs-subhead);
    overflow-wrap: anywhere;
  }
  .choices {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
  }
  .choice {
    min-height: var(--tap);
    padding: 6px 8px;
    border-radius: var(--radius-control);
    background: var(--field);
    font-size: var(--fs-subhead);
    line-height: 1.2;
  }
  .choice.picked {
    background: var(--accent);
    color: var(--on-accent, #fff);
  }
  .copy {
    margin-top: 8px;
  }
</style>
