<script lang="ts">
  /**
   * Releases: on staging, Publish to production, which gives production exactly the release staging serves once it
   * has passed every check (decision 0081); then every publication of the learner app, newest first, and putting an
   * earlier one back as a new generation, so installed apps never move backwards (decision 0039). A site that moved
   * from its workers.dev address also shows how long no browser has used the old one (decision 0500).
   */
  import { wording } from '../lib/wording.ts';

  import {
    isUnderWay,
    type OldAddressView,
    type PromotionView,
    type PublicationView,
    type PublicationsReport
  } from '@fluent/shared/api';
  import { utcDay } from '@fluent/shared/time';
  import PageHeader from '../components/PageHeader.svelte';
  import Panel from '../components/Panel.svelte';
  import ScrollTable from '../components/ScrollTable.svelte';
  import { api } from '../lib/api.ts';
  import { flash } from '../lib/feedback.svelte.ts';
  import { wrappingDate } from '../lib/format.ts';
  import { PROMOTION_POLL_MS, confirmQuestion, runSentence, shortCommit } from '../lib/promotion.ts';
  import { fail } from '../lib/session.svelte.ts';
  import { commandWords, oldAddressFacts } from '../lib/old-address.ts';

  let publications = $state<PublicationView[]>();
  let oldAddress = $state<OldAddressView | null>(null);
  let promotion = $state<PromotionView | null>(null);
  let starting = $state(false);

  async function load() {
    try {
      let report: PublicationsReport;
      [report, promotion] = await Promise.all([
        api<PublicationsReport>('/api/v1/admin/publications'),
        api<PromotionView>('/api/v1/admin/promotion')
      ]);
      publications = report.publications;
      oldAddress = report.oldAddress ?? null;
    } catch (err) {
      fail(err, load);
    }
  }

  async function askToPublish() {
    if (!promotion?.available || !promotion.pass || !confirm(confirmQuestion(promotion.pass))) return;
    starting = true;
    try {
      promotion = await api<PromotionView>('/api/v1/admin/promotion', {
        method: 'POST',
        body: { commit: promotion.pass.commit }
      });
      flash('Asked GitHub. Approve the publish there.');
    } catch (err) {
      fail(err, load);
    } finally {
      starting = false;
    }
  }

  // While a publish waits or runs, ask how it goes now and then
  $effect(() => {
    if (!promotion?.available || !isUnderWay(promotion.run)) return;
    const timer = setTimeout(() => void load(), PROMOTION_POLL_MS);
    return () => clearTimeout(timer);
  });

  async function republish(p: PublicationView) {
    if (!confirm(wording.republish(p.generation))) return;
    try {
      const res = await api<{ generation: number }>(`/api/v1/admin/publications/${p.generation}/republish`, {
        method: 'POST'
      });
      flash(`Generation ${res.generation} is now live.`);
      await load();
    } catch (err) {
      fail(err, load);
    }
  }

  $effect(() => {
    void load();
  });
</script>

{#snippet state(p: PublicationView)}
  {#if p.current}
    <span class="badge accent"><span class="dot" aria-hidden="true"></span>Live</span>
  {:else}
    <button class="button" aria-label="Republish generation {p.generation}" onclick={() => republish(p)}>
      Republish
    </button>
  {/if}
{/snippet}

<PageHeader title="Releases" lead="Phones take the live release at their next launch, once every file is verified." />

<div class="stack">
  {#if promotion?.available}
    {@const view = promotion}
    <Panel
      title="Publish to production"
      note="Production gets exactly the release staging serves, once it has passed every check below. The button only asks. You approve on GitHub, which checks everything again first."
    >
      <dl class="facts long-values">
        <div>
          <dt>Staging serves</dt>
          <dd>
            {view.staging ? `Generation ${view.staging.generation}` : 'Nothing yet'}
            {#if view.staging}<span class="meta">Release <code>{view.staging.releaseId}</code></span>{/if}
          </dd>
        </div>
        <div>
          <dt>Built from commit</dt>
          <dd>
            {#if view.pass}
              <a class="link" href={`https://github.com/${view.repository}/commit/${view.pass.commit}`}>
                {shortCommit(view.pass.commit)}
              </a>
            {:else}
              –
            {/if}
          </dd>
        </div>
        <div>
          <dt>Passed its outside check</dt>
          <dd>{wrappingDate(view.pass?.at)}</dd>
        </div>
        <div>
          <dt>Production last got</dt>
          <dd>
            {view.production ? `Generation ${view.production.generation}` : 'Not known yet'}
            {#if view.production}<span class="meta">{wrappingDate(view.production.at)}</span>{/if}
          </dd>
        </div>
      </dl>

      <h3 class="group-title before">Before production</h3>

      <ul class="rows checks" aria-label="Checks before production">
        {#each view.checks as check (check.label)}
          <li>
            <span class="check">
              {check.label}
              {#if check.detail}<span class="meta">{check.detail}</span>{/if}
            </span>
            {#if check.ok}
              <span class="badge accent">Yes</span>
            {:else}
              <span class="badge danger">Not yet</span>
            {/if}
          </li>
        {/each}
      </ul>

      {#if view.run}
        <p class="note run">
          {runSentence(view.run)}
          <a class="link" href={view.run.url} target="_blank" rel="noopener">
            {view.run.state === 'approval' ? 'Approve on GitHub' : 'See it on GitHub'}
          </a>
        </p>
      {/if}

      <div class="publish">
        <button class="button primary big" disabled={!view.ready || starting} onclick={askToPublish}>
          Ask to publish to production
        </button>
        {#if !view.ready && !isUnderWay(view.run)}<p class="note">The button works once every check says yes.</p>{/if}
      </div>
    </Panel>
  {/if}

  {#if oldAddress}
    <Panel
      title="Old address"
      note={`Phones installed from it keep their study and updates there. It may be turned off only after ${oldAddress.quietDays} days without a browser on it, and comes back the same when turned on again.`}
    >
      <dl class="facts long-values">
        {#each oldAddressFacts(oldAddress, utcDay()) as fact (fact.label)}
          <div>
            <dt>{fact.label}</dt>
            <dd>
              {#if fact.host}
                <code>
                  {#each fact.host as piece, i (i)}{piece}<wbr />{/each}
                </code>
              {:else}
                {fact.value}
              {/if}
              {#if fact.meta}<span class="meta">{fact.meta}</span>{/if}
            </dd>
          </div>
        {/each}
      </dl>
      <p class="note run">
        On the Mac:
        <code class="command">
          {#each commandWords(oldAddress.command) as word, i (i)}{#if i}{' '}{/if}<span>{word}</span>{/each}
        </code>
      </p>
    </Panel>
  {/if}

  <Panel
    title="Publication history"
    note="Republishing an earlier generation creates a new one with the same content, so installed apps never move backwards."
  >
    {#if publications?.length === 0}
      <p class="empty" role="status">{wording.noReleases}</p>
    {:else if publications}
      <ScrollTable label="Publication history" class="releases records">
        <thead class="head-when-wide">
          <tr>
            <th scope="col" class="when-wide">{wording.generation}</th>
            <th scope="col">Release</th>
            <th scope="col" class="when-wide">Published</th>
            <th scope="col" class="action when-wide"><span class="visually-hidden">State</span></th>
          </tr>
        </thead>
        <tbody>
          {#each publications as p (p.generation)}
            <tr>
              <td class="generation when-wide">{p.generation}</td>
              <td class="release">
                <div class="generation when-narrow">{wording.generation} {p.generation}</div>
                <code>{p.releaseId}</code>
                {#if p.note}<span class="meta">{p.note}</span>{/if}
                <div class="when-narrow">
                  <span class="meta">{wrappingDate(p.publishedAt)}</span>
                  <span class="meta">{p.publishedBy}</span>
                  <div class="state">{@render state(p)}</div>
                </div>
              </td>
              <td class="when-wide">
                <span class="nowrap">{wrappingDate(p.publishedAt)}</span>
                <span class="meta">{p.publishedBy}</span>
              </td>
              <td class="action when-wide">{@render state(p)}</td>
            </tr>
          {/each}
        </tbody>
      </ScrollTable>
    {/if}
  </Panel>
</div>

<style>
  .long-values dd {
    min-width: 0;
  }
  @container (width < 32rem) {
    .long-values > div {
      grid-template-columns: minmax(0, 1fr);
    }
    .long-values dd {
      text-align: left;
    }
  }
  a.link {
    display: inline-flex;
    align-items: center;
  }
  /* A check's words on the left, its answer on the right; why not, under the words */
  .before {
    margin-top: 24px;
  }
  .checks li {
    align-items: center;
  }
  .check {
    flex: 1 1 10rem;
    min-width: 0;
  }
  .check .meta {
    display: block;
    margin-top: 2px;
  }
  .run {
    margin-top: 16px;
  }
  /* A command breaks between its words only, so "--old-address" stays whole and copies as typed */
  .command span {
    white-space: nowrap;
  }
  .publish {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px 20px;
    margin-top: 20px;
  }
  /* In one wide row the cells meet in the middle; in a narrow panel the generation starts its own line */
  @container (min-width: 56rem) {
    :global(.releases) td {
      vertical-align: middle;
    }
  }
  .generation {
    font-size: var(--fs-row);
    font-weight: 700;
  }
  td .meta {
    display: block;
    margin-top: 2px;
  }
  .action {
    width: 1%;
    text-align: right;
    white-space: nowrap;
  }
  /* In a narrow panel the state sits under the release, at the left edge of its words */
  .state {
    margin-top: 10px;
  }
</style>
