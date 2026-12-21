<script lang="ts">
  /**
   * One person's invitations in People: seats left, waiting and used, and who joined through them (decision 0214).
   */
  import { api } from '../lib/api.ts';
  import { fail } from '../lib/session.svelte.ts';
  import { invitations as text } from '../lib/invitation-copy.ts';
  let { id }: { id: string } = $props();
  type History = {
    available: number;
    waiting: number;
    used: number;
    owner: { email: string | null; linked: number };
    people: { email: string; id: string }[];
  };
  let info = $state<History>();
  let pending = $state(false);
  const load = async (user: string) => {
    pending = true;
    try {
      info = await api<History>('/api/v1/admin/users/' + user + '/invitations');
    } catch (err) {
      fail(err, () => load(user));
    } finally {
      pending = false;
    }
  };
</script>

<details
  ontoggle={(e) => {
    if (e.currentTarget.open && !pending) void load(id);
  }}
>
  <summary>{text.title}</summary>
  {#if info}
    {#if info.owner.email}<p>{info.owner.linked ? text.by + ' ' + info.owner.email : text.added}</p>{/if}
    <p>{text.used} {info.used} · {text.waiting} {info.waiting} · {text.available} {info.available}</p>
    {#each info.people as person}<p>{person.email}</p>{/each}
  {/if}
</details>

<style>
  details {
    font-size: var(--fs-footnote);
    white-space: normal;
  }
  summary {
    cursor: pointer;
    line-height: var(--tap);
    color: var(--accent-text);
  }
  p {
    margin-bottom: 8px;
  }
</style>
