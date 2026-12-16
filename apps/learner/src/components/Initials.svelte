<script lang="ts">
  import { app } from '../lib/app.svelte.ts';
  import { t } from '../lib/i18n.svelte.ts';
  import Sheet from './Sheet.svelte';
  import { toast } from './Toast.svelte';

  let { fallback }: { fallback: string } = $props();
  // Account-local metadata, outside both progress sync and exported settings (0152).
  const db = app.db;
  const key = 'avatarInitials';
  let saved = $state('');
  let draft = $state('');
  let open = $state(false);
  let busy = $state(false);
  const initials = $derived(draft.trim().normalize().toUpperCase());
  const valid = $derived(/^\p{L}{0,2}$/u.test(initials));

  $effect(() => {
    void db
      ?.meta<string>(key)
      .then((value) => (saved = value ?? ''))
      .catch(() => toast(t('errGeneric')));
  });

  async function save(e: SubmitEvent) {
    e.preventDefault();
    if (!db || busy || !valid) return;
    busy = true;
    const value = initials;
    try {
      await db.setMeta(key, value);
      saved = value;
      open = false;
    } catch {
      toast(t('errGeneric'));
    } finally {
      busy = false;
    }
  }
</script>

<button
  class="avatar"
  aria-label={t('editInitials')}
  onclick={() => {
    draft = saved;
    open = true;
  }}
>
  {saved || fallback}
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18">
    <circle cx="9" cy="9" r="9" fill="var(--field)" />
    <path
      fill="currentColor"
      d="m4 11.5 7-7 2.5 2.5-7 7H4zM12 3.5l.7-.7a1 1 0 0 1 1.4 0l1.1 1.1a1 1 0 0 1 0 1.4l-.7.7z"
    />
  </svg>
</button>

<Sheet {open} label={t('editInitials')} onclose={() => (open = false)}>
  <form onsubmit={save}>
    <h2 class="sheet-title"><label for="initials">{t('editInitials')}</label></h2>
    <p class="sheet-body" id="initials-hint">{t('initialsHint')}</p>
    <input
      id="initials"
      aria-describedby="initials-hint"
      aria-invalid={!valid}
      placeholder={fallback}
      autocomplete="off"
      autocapitalize="characters"
      spellcheck="false"
      maxlength="2"
      bind:value={draft}
    />
    <button class="btn-primary sheet-cta" type="submit" disabled={!valid || busy || saved === initials}>
      {t('save')}
    </button>
    <button class="btn-plain sheet-cancel" type="button" onclick={() => (open = false)}>{t('cancel')}</button>
  </form>
</Sheet>

<style>
  .avatar {
    position: relative;
    flex: none;
    width: var(--tap);
    height: var(--tap);
    border-radius: 50%;
    background: var(--accent);
    color: var(--accent-ink);
    font-size: min(var(--fs-subhead), calc(var(--tap) * 0.38));
    font-weight: 700;
  }
  svg {
    position: absolute;
    bottom: 0;
    right: 0;
    transform: translate(18%, 18%);
    color: var(--ink-2);
  }
  input {
    width: 100%;
    min-height: var(--tap);
    text-transform: uppercase;
    text-align: center;
    background: var(--field);
    border: 0;
    border-radius: var(--radius-field);
    font-size: var(--fs-heading);
  }
</style>
