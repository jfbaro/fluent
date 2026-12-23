<script lang="ts">
  /**
   * One person's invitations in People: seats left, waiting and used, and who joined through them (decision 0214).
   */
  import { invitations as text } from '../lib/invitation-copy.ts';
  import PersonDetails from './PersonDetails.svelte';

  let { id }: { id: string } = $props();
  type History = {
    available: number;
    waiting: number;
    used: number;
    owner: { email: string | null; linked: number };
    people: { email: string; id: string }[];
  };
</script>

<PersonDetails title={text.title} path="/api/v1/admin/users/{id}/invitations">
  {#snippet children(info: History)}
    {#if info.owner.email}<p>{info.owner.linked ? text.by + ' ' + info.owner.email : text.added}</p>{/if}
    <p>{text.used} {info.used} · {text.waiting} {info.waiting} · {text.available} {info.available}</p>
    {#each info.people as person}<p>{person.email}</p>{/each}
  {/snippet}
</PersonDetails>
