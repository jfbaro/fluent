<script lang="ts">
  /** Identify the current account on this phone with initials or a photo (0152, 0260). */
  import { app } from '../lib/app.svelte.ts';
  import { AVATAR_PHOTO_KEY, shrinkPhoto } from '../lib/avatar-photo.ts';
  import { t } from '../lib/i18n/i18n.svelte.ts';
  import Sheet from './Sheet.svelte';
  import { toast } from './Toast.svelte';

  let { fallback }: { fallback: string } = $props();
  // Account-local metadata, outside both progress sync and exported settings (0152, 0260).
  const db = app.db;
  const key = 'avatarInitials';
  let saved = $state('');
  let draft = $state('');
  let savedPhoto = $state('');
  let draftPhoto = $state('');
  let picker: HTMLInputElement | undefined = $state();
  let open = $state(false);
  let busy = $state(false);
  const initials = $derived(draft.trim().normalize().toUpperCase());
  const valid = $derived(/^\p{L}{0,2}$/u.test(initials));
  const changed = $derived(saved !== initials || savedPhoto !== draftPhoto);

  $effect(() => {
    void db
      ?.meta<string>(key)
      .then((value) => (saved = value ?? ''))
      .catch(() => toast(t('errGeneric')));
    void db
      ?.meta<string>(AVATAR_PHOTO_KEY)
      .then((value) => (savedPhoto = value ?? ''))
      .catch(() => toast(t('errGeneric')));
  });

  async function pick(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      draftPhoto = await shrinkPhoto(file);
    } catch {
      toast(t('photoUnreadable'));
    }
  }

  async function save(e: SubmitEvent) {
    e.preventDefault();
    if (!db || busy || !valid) return;
    busy = true;
    const value = initials;
    try {
      if (value !== saved) await db.setMeta(key, value);
      if (draftPhoto !== savedPhoto) {
        if (draftPhoto) await db.setMeta(AVATAR_PHOTO_KEY, draftPhoto);
        else await db.delete('meta', AVATAR_PHOTO_KEY);
      }
      saved = value;
      savedPhoto = draftPhoto;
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
  aria-label={t('editAvatar')}
  onclick={() => {
    draft = saved;
    draftPhoto = savedPhoto;
    open = true;
  }}
>
  {#if savedPhoto}<img src={savedPhoto} alt="" />{:else}{saved || fallback}{/if}
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18">
    <circle cx="9" cy="9" r="9" fill="var(--field)" />
    <path
      fill="currentColor"
      d="m4 11.5 7-7 2.5 2.5-7 7H4zM12 3.5l.7-.7a1 1 0 0 1 1.4 0l1.1 1.1a1 1 0 0 1 0 1.4l-.7.7z"
    />
  </svg>
</button>

<Sheet {open} label={t('editAvatar')} onclose={() => (open = false)}>
  <form onsubmit={save}>
    <h2 class="sheet-title">{t('editAvatar')}</h2>
    <div class="preview" aria-hidden="true">
      {#if draftPhoto}<img src={draftPhoto} alt="" />{:else}{initials || fallback}{/if}
    </div>
    <input bind:this={picker} class="file" type="file" accept="image/*" onchange={pick} hidden />
    <button class="btn-secondary photo" type="button" onclick={() => picker?.click()}>
      {draftPhoto ? t('changePhoto') : t('choosePhoto')}
    </button>
    {#if draftPhoto}
      <button class="btn-plain photo" type="button" onclick={() => (draftPhoto = '')}>{t('removePhoto')}</button>
    {/if}
    <label class="field-label" for="initials">{t('initialsLabel')}</label>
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
    <p class="sheet-body hint" id="initials-hint">{t('avatarHint')}</p>
    <button class="btn-primary sheet-cta" type="submit" disabled={!valid || busy || !changed}>
      {t('save')}
    </button>
    <button class="btn-plain sheet-cancel" type="button" onclick={() => (open = false)}>{t('cancel')}</button>
  </form>
</Sheet>

<style>
  /* Initials are a mark inside the same circle as a photo. The editable name still follows text size. */
  .avatar,
  .preview {
    --diameter: var(--tap);
    width: var(--diameter);
    height: var(--diameter);
    border-radius: 50%;
    background: var(--accent);
    color: var(--accent-ink);
    font-size: min(var(--fs-title), calc(var(--diameter) * 0.38));
    font-weight: 700;
    white-space: nowrap;
  }
  .avatar {
    position: relative;
    flex: none;
  }
  img {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: 50%;
    object-fit: cover;
  }
  .preview {
    display: grid;
    place-items: center;
    overflow: hidden;
    --diameter: 96px;
    margin: 0 auto 16px;
  }
  .photo {
    display: block;
    width: 100%;
    margin-bottom: 8px;
  }
  .field-label {
    display: block;
    margin: 14px 0 8px;
    font-size: var(--fs-footnote);
    letter-spacing: var(--track-small);
    color: var(--ink-2);
  }
  .hint {
    margin: 12px 0 0;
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
