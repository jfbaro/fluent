# 0157 Fluent can be by invitation, and members invite others

**Status.** Accepted as amended by [0212](0212-invitation-rules.md). The original proposal below records
the fixed numbers. The owner chose adjustable grants, immediate access, full email visibility and Invitations
first on a phone in all modes. Amends [0014](0014-open-sign-up-and-abuse-protection.md), [0044](0044-share-fluent.md) and
[0045](0045-sign-up-red-button.md). Full design: [invitations](../product/invitations.md).

**Context.** The owner wants Fluent to grow by invitation: a few invitations from the admin, three for each person who
joins, one more as a quiet surprise for someone who keeps using Fluent, and a simple admin screen on the phone to send
them by email, by WhatsApp, as a code read aloud or as a QR code. It must be possible to turn this off and go back to
open sign-up, and on again, without losing anything. Fluent's audience is senior professionals
([0120](0120-who-fluent-is-for.md)), so it must stay sober: no points, streaks or noise.

**Decision.**

- The sign-up switch has three positions: **Open** (as today), **By invitation** (a new account needs an unused
  invitation) and **Paused** (the red button, nobody new). Stored in the existing `signUp` setting as `open`,
  `invitations` or `paused`. Existing accounts sign in in every position. Changing position deletes, spends or cancels
  nothing.
- An invitation is single-use, lasts 30 days and is a 12-digit code with a link that carries it after `#`
  (`/invite#…`). The account is created and the invitation used in one D1 batch. A cancelled or expired invitation
  comes back to its owner.
- For a public post the owner can make a **seats** invitation: one code for 2 to 50 people, until a set day (at most 30).
  A seat is taken only when an account is created, in the same D1 batch, by a statement that raises `seats_taken` only
  while it is below `seats`, so the cap can never be passed. One seat per new address; existing accounts take none.
  Usual limits plus at most 3 new accounts an hour per network for one seats invitation. Full or ended, it shows the
  same calm screen as no invitation. The admin sees each seat holder and can revoke a seat (it blocks that account and
  is not given back). Same switch: nothing while Paused.
- Each member holds three; the owner's are unlimited. After 20 days of use in the last 30 a member gets one more, never
  above three available at once, announced only by one quiet line on All done the day it is given. A day of use is a day
  the app reached the server signed in; progress is never read for it.
- Invitations live in the shared D1 (`invitations`, migration 0011): they need a global index of codes and the admin
  needs who invited whom. An invitation points to the account that used it and never copies its address. The inviter
  and the admin see that address; the invited person is told before joining.
- Members invite from Settings › Invite (in place of Share Fluent while By invitation is on) with the phone's share
  sheet, or by showing the code or a QR code. The owner sends from Admin › Invitations, the first tab on a phone while
  By invitation is on: WhatsApp and email open the owner's own apps; Fluent sends no mail for invitations.
- An invalid invitation is refused before the address is looked up, so a request never tells whether an address has an
  account. People › Invite someone becomes Add someone.

**Why.** One switch with three positions keeps the existing red button and its meaning, and makes the change
reversible by design. Codes of 12 digits read aloud in any language and type on a number keyboard. Sending from the
owner's and members' own apps is personal, costs no email quota and cannot be abused to make Fluent send mail. Counting
days the server already sees keeps the surprise honest without touching the learner's progress. "20 of 30" forgives a
trip or a day offline, which "every day" would not.

**Considered.** Pre-made codes for every slot: codes that nobody asked for, and harder to cancel. Invitations tied to
an email typed by the inviter: the inviter rarely knows which address a colleague will use, and it stores the address of
someone who never joined. Letters and digits: shorter, but harder to read aloud. Fluent emailing the invitation: costs
quota and invites abuse. Counting a seat when the link is opened or a code is asked for: bots and curious clicks would
use up the seats. Giving a revoked seat back: the next stranger could take it. Keeping invitations in the per-learner store of the target architecture: a code must be found
from any account.

**Costs.** A migration (0011). About seven days of work, seats included, planned before the architecture move and the
refactor. About 45 new strings in four languages. On an iPhone, someone who joins in Safari signs in
once more in the Home Screen app. The admin's script budget rises about 2 KB. Sign-in, the most sensitive door, gets a
new rule on every path.
