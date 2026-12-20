<script lang="ts">
  /**
   * Owner alerts on this computer (decisions 0155 and 0242): turn push notifications for the site's alerts on or off.
   */
  import { onMount } from 'svelte';
  import { alertText, alertLanguage, type AlertReport } from '@fluent/shared/alerts';
  import { api, ApiFailure } from '../lib/api.ts';
  import { issues } from '../lib/strings.ts';
  import { wrappingDate, formatCount } from '../lib/format.ts';
  import Panel from './Panel.svelte';

  let { alerts }: { alerts: AlertReport } = $props();
  const language = alertLanguage(document.documentElement.lang);
  const text = alertText[language];
  const route = '/api/v1/admin/alerts';
  const supported = 'serviceWorker' in navigator && 'Notification' in window && 'PushManager' in window;
  const scope = new URL('/admin/', location.href).href;
  let enabled = $state(false);
  let busy = $state(true);
  let error = $state('');

  async function subscription() {
    const reg = await navigator.serviceWorker.getRegistration(scope);
    // A registration at the root belongs to study reminders. Never change it.
    return reg?.scope === scope ? reg.pushManager.getSubscription() : null;
  }
  onMount(() => {
    void (async () => {
      try {
        if (!supported || !alerts.pushKey || Notification.permission !== 'granted') return;
        const sub = await subscription();
        if (sub)
          enabled = (await api<{ enabled: boolean }>(route, { body: { endpoint: sub.endpoint }, safeToRepeat: true }))
            .enabled;
      } catch {
        error = text.failed;
      } finally {
        busy = false;
      }
    })();
  });

  async function toggle() {
    if (busy || !alerts.pushKey) return;
    busy = true;
    error = '';
    try {
      if (enabled) {
        const sub = await subscription();
        if (sub) {
          await api(route, { method: 'DELETE', body: { endpoint: sub.endpoint } });
          await sub.unsubscribe();
        }
        enabled = false;
      } else {
        if ((await Notification.requestPermission()) !== 'granted') {
          error = text.setup;
          return;
        }
        const reg = await navigator.serviceWorker.register('/admin/alerts.js', { scope: '/admin/' });
        const worker = reg.installing ?? reg.waiting;
        if (!reg.active && worker)
          await new Promise<void>((resolve, reject) => {
            worker.addEventListener('statechange', () => {
              if (worker.state === 'activated') resolve();
              if (worker.state === 'redundant') reject(new Error());
            });
          });
        const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: alerts.pushKey });
        const { endpoint, keys } = sub.toJSON();
        await api(route, { method: 'PUT', body: { endpoint, ...keys, language } });
        enabled = true;
      }
    } catch (err) {
      error = err instanceof ApiFailure && err.code === 'ALERT_DEVICES_FULL' ? text.full : text.failed;
    } finally {
      busy = false;
    }
  }
</script>

<Panel title={text.title} class="owner-alerts">
  <div class="stack">
    {#if alerts.pushKey !== undefined}
      <button
        class="button"
        role="switch"
        aria-checked={enabled}
        aria-label={text.device}
        onclick={toggle}
        disabled={!alerts.pushKey || !supported || busy}
      >
        {text.device} · {enabled ? issues.on : issues.off}
      </button>
      {#if !alerts.pushKey || !supported || error}<p class="note" role="status">
          {error || (!alerts.pushKey ? text.off : text.setup)}
        </p>{/if}
    {/if}
    {#each alerts.incidents as incident (incident.kind)}
      <div>
        <strong>{text[incident.kind]}</strong>
        <div class="meta">
          {incident.active
            ? incident.count > 1
              ? formatCount(incident.count) + ' · '
              : ''
            : text.recovery + ' · '}{wrappingDate(incident.at)}
        </div>
      </div>
    {:else}
      <p class="meta">{text.empty}</p>
    {/each}
  </div>
</Panel>
