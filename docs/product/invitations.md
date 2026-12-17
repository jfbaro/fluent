# Invitation-only access: design

**Status.** Proposed, 16 December 2026, for the owner to decide before anything is built. Decision record:
[0157](../decisions/0157-fluent-can-be-by-invitation.md). Drawings: [`docs/design/proposals/invitations/`](../design/proposals/invitations/)
(390 pt, Day and Night). Nothing in this document is built yet. Links to decisions 0140, 0154, 0155 and the system
diagrams resolve once pull request 140 is merged.

## 1. What the owner asked

Access to Fluent by invitation, "member get member":

- The owner creates a few invitations in the admin. Each person who joins gets three invitations of their own.
- Someone who keeps using Fluent gets one more, quietly, as a surprise, not as a game.
- A simple admin screen on the phone that opens on the list of invitations and sends one by email, by WhatsApp, as a
  code shown large to read aloud, or as a QR code that opens Fluent with the invitation filled in.
- The account keeps its invitations and, once one is used, the address of the person who used it.
- One switch turns this off, and Fluent goes back to what it is today (anyone can join), and back on, losing nothing.

## 2. The idea in one paragraph

The sign-up switch that already exists (the red button of [0045](../decisions/0045-sign-up-red-button.md)) gets a third
position. **Open**: anyone can join, as today. **By invitation**: a new account needs an unused invitation. **Paused**:
nobody new joins, as today. An invitation is a single-use code of 12 digits with a link that carries it. A learner has
three, can send one from Settings with the phone's own share sheet or show it as a code or a QR code, and sees who joined
with each. For a public post, the owner can also make a **seats** invitation: one code for a set number of people, until
a set date. Existing accounts never need an invitation. Switching positions changes only who may create an account;
invitations, who invited whom and every account stay exactly as they were.

## 3. Words

The product uses these words the same way in code, copy and docs (rule 14).

| Word | Meaning |
| --- | --- |
| Invitation | One person's right to create a Fluent account, once, within 30 days |
| Invitation code | 12 digits in three groups, `4821 9930 1765`, read aloud or typed |
| Invitation link | `https://fluent.barolab.dev/invite#482199301765`: Fluent's address with the code after `#` |
| Available | An invitation the member has not sent yet |
| Waiting | Sent (created), not used yet; it expires 30 days after it was created |
| Used | Someone created an account with it; it shows their address |
| Cancelled, expired | It no longer works, and the member gets it back as available |
| Seats invitation | The owner's only: one code that a set number of people (its seats) can each use once, until a set date, for a public post |
| Seat | One account created with a seats invitation; it shows that account's address to the admin |
| Who can join | The admin's switch: Open, By invitation, Paused |

"Invite" replaces "Share Fluent" only while the switch is on By invitation (section 6.6). The admin's existing
**People › Invite someone** creates an account for an address straight away; it becomes **Add someone**, so "invitation"
has one meaning.

## 4. The switch: who can join

Admin › Overview's **Sign-ups** card ([0045](../decisions/0045-sign-up-red-button.md)) becomes **Who can join** with
three positions. The red **Pause sign-ups** button stays the one big action; the other two are quieter buttons under it.
Every change asks for confirmation and says what happens.

| Position | A new address | An existing account | Invitations |
| --- | --- | --- | --- |
| Open (today's default) | Creates an account, as today | Signs in | Still work if someone has a link, and record who invited whom; members see "Share Fluent", not their invitations |
| By invitation | Needs an unused invitation | Signs in | Members see "Invite" and their invitations |
| Paused (red) | Nobody new, invitation or not | Signs in | Waiting invitations do not work while paused; they keep their 30 days |

- Stored where the switch is today: the `signUp` row of `app_settings`, values `open`, `invitations`, `paused`. No new
  table for the switch. Today's `invite` value (it reads as paused, 0045) keeps reading as paused; the relay mode's
  internal name `invite` becomes `relay` in code so the two never meet.
- People added under **Add someone** sign in in every position, as today.
- Switching from By invitation to Open does not delete, spend or cancel anything. Switching back shows each member the
  same invitations in the same state, and the 30 days of a waiting one keep counting the whole time.
- The daily cap on codes to new addresses ([0014](../decisions/0014-open-sign-up-and-abuse-protection.md)) applies in
  Open and in By invitation; it protects the email quota, whatever the reason someone is new.

## 5. Journeys

### 5.1 The owner sends an invitation from the phone

1. The owner opens the admin on the phone. While the switch is on By invitation, the admin opens on **Invitations**,
   which is the first tab on a phone. On a desk the admin still opens on Overview, with Invitations as a tab.
2. **New invitation** asks for an optional note ("Who is it for? Only you see this") and the language of the message
   (Português, English, Español, Français; the last one chosen comes first). Create.
3. A sheet shows the invitation and five ways to pass it on, each one tap:
   - **WhatsApp**: opens WhatsApp with the message ready (`https://wa.me/?text=…`); the owner picks the person there.
   - **Email**: opens the owner's own mail app with subject and message ready (`mailto:?subject=…&body=…`). The email
     goes from the owner's address, which reads as personal, costs nothing from Fluent's email quota and cannot be used
     by anyone to make Fluent send mail.
   - **Show code**: the 12 digits across the whole screen, to read aloud, with "fluent.barolab.dev › I have an
     invitation" under them.
   - **QR code**: a large QR code of the invitation link on white (Day and Night), so a phone camera opens Fluent with
     the invitation filled in.
   - **Copy link**.
4. The list shows Waiting, Used and Ended (cancelled or expired) invitations. A waiting one opens the same sheet, plus
   **Cancel invitation**. A used one shows who joined and when.

The owner's invitations have no limit. Each one is single-use and lasts 30 days, like a member's, and each creation is
in the admin audit log.

### 5.2 An invited person, by link or QR code

1. The link opens `/invite#482199301765`. The page reads the code from after `#` (the code never reaches the server's
   logs, a `Referer` or the link preview's request) and asks the server whether it still works.
2. A valid code shows **You're invited to Fluent**: one line on what Fluent is, "This invitation is for one person", the
   two ways in (**Continue with Google** first, **Use an email code** second) and one line in small text: "The person
   who invited you will see the address you join with."
3. Google, or an email and its six-digit code, as today. The account is created and the invitation is used in the same
   database transaction, so two people can never use one code.
4. Then the usual first steps: Your way, the first card. On an iPhone in Safari, Add to Home Screen is offered after
   the account exists ([0101](../decisions/0101-continue-in-safari-warns-first.md)); in the Home Screen app the person
   signs in once more and needs no invitation, because the account exists. This order (account first, then the Home
   Screen) is deliberate: the Home Screen app does not share Safari's storage, so an invitation opened in Safari would
   otherwise be lost on the way. When the person taps Add to Home Screen before joining, the code is copied, and the
   app's **I have an invitation** field offers to paste it.
5. A code that no longer works says why in one calm line: already used, expired or cancelled. It offers **I have
   another invitation** and, for someone who already uses Fluent, **Sign in**.
6. Someone already signed in who opens an invitation link sees "You already use Fluent. This invitation stays unused
   for someone else," and goes to Study.

### 5.3 An invited person, by code read aloud

Sign in shows **I have an invitation** while the switch is on By invitation. It opens a field for the 12 digits
(number keyboard; spaces, dashes and a pasted message are accepted, as in the sign-in code field,
`lib/sign-in-code.ts`). A valid code continues as 5.2 step 2.

### 5.4 Someone without an invitation

- Welcome and Sign in say, in one quiet line, "Fluent is by invitation for now. Members can invite you." Existing
  members sign in as always.
- **Continue with Google** with a new address and no invitation ends on a calm screen like the paused one of 0045:
  "Fluent is by invitation for now", nothing went wrong on your side, ask someone who uses Fluent, plus one line that
  teaches an expression, "word of mouth". Buttons: **I have an invitation**, **Back to sign in**.
- **Email code** with a new address and no invitation gets the same answer as any address (no code is sent), so the
  answer never tells whether an address has an account (0014). The code screen says codes go to addresses that already
  have an account or that came with an invitation.

### 5.5 A member invites someone

- **Settings › About › Invite** (in place of Share Fluent) shows how many are available, for example "2 available".
- The **Invitations** screen: one line ("Each invitation is for one person and lasts 30 days"), the **Invite someone**
  button while one is available, then the member's invitations: Waiting (sent on, expires on; **Send again**, **Show
  code**, **Cancel**), Used (the address of the person who joined and the day).
- Invite someone creates the invitation and opens the phone's share sheet with the message and the link, as Share Fluent
  does today (`lib/share.ts`, `sendLink`); the member picks WhatsApp, Mail or Messages there. **Show code** and **QR
  code** are the same full screens as the admin's, for meeting someone in person.
- With no invitation available, the screen says so in one line, without a countdown or a promise.

### 5.6 The quiet extra invitation

- A member gets one more invitation after using Fluent on **20 of the last 30 days** (the owner chose this on 16
  December over every day for 30 days in a row and 25 of 30). Then the count starts again from zero.
- A member never has more than three available at once: someone who has not invited anyone gets nothing more.
- It is not announced in advance and never counted down. The day it is given, the All done card shows one quiet line
  once, "One more invitation is waiting in Settings", and the Invite row shows the new number. No badge, no sound, no
  animation, no "streak".
- "Used Fluent on a day" means the app reached Fluent's server, signed in, on that UTC day. The server already notes
  this for the session (`users.last_seen_at`, once an hour), so the count costs no new request, and it reads nothing of
  the learner's progress (0114 keeps progress for the learner's own phones only). Days studied offline and never online
  do not count; 20 of 30 leaves room for that, for a trip and for a weekend.

### 5.7 A seats invitation for a public post

For a post in a community, such as a Reddit group about web apps, where one code must let in a few strangers and then
stop. Owner only; members' invitations stay one person each.

- **New invitation** has one more choice at its top: **One person** (the default) or **Seats**. Seats asks for the
  number of seats (2 to 50, 10 at first) and the last day (7 days at first, at most 30). The note says where it goes
  ("Reddit, r/PWA"). The rest is the same: the same code, link, QR code and send sheet.
- **The seat is taken when the account is created**, never when the link is opened, the code is typed or an email code
  is asked for. Opening or sharing the link costs nothing.
- **The count can never pass the cap.** Creating the account, taking the seat and recording who took it are one D1
  batch whose first statement is `UPDATE invitations SET seats_taken = seats_taken + 1 WHERE id = ? AND seats_taken <
  seats AND expires_at > ? AND cancelled_at IS NULL`; the account and the record are written only if that statement
  changed a row. SQLite runs a batch as one transaction, so two people finishing at the same moment for the last seat
  get one account between them, and the other is told there are no seats left.
- **One seat per address.** A seat is taken only by a new account, and an address has one account, whether it proved
  itself with Google or an email code. Someone who already uses Fluent and opens the link just signs in; no seat is
  taken.
- **The usual limits apply.** The human check, the per-address and per-network limits and the daily cap on codes to new
  addresses (0014). A seats invitation also counts its new accounts per network: at most 3 an hour from one network,
  Google included, so one person on one connection cannot take every seat. Optional, free: the invisible Turnstile
  human check also runs on the invitation page before Continue with Google, for seats invitations only (Turnstile runs
  only on the email screens today).
- **Full or past its date**, the link and the code show the same calm screen as someone without an invitation, with
  one different line: "This invitation has no seats left" (or "has ended"). Nothing counts down or says how many are
  left, before or after.
- **The admin** sees each seats invitation in the list as "Reddit, r/PWA · 7 of 10 seats · until 24 Dec". Its sheet
  lists who took each seat (address and day) under the send options. **Revoke** on a seat blocks that account, as
  People › Block does today; the seat is not given back, so a revoked seat cannot be reused by the next stranger. To let
  more people in, the owner raises the number of seats or makes a new invitation. **End now** stops the code at once.
- **Behind the same switch.** A seats invitation works while Open (it records who came from the post) and By
  invitation, and does nothing while Paused, like any invitation.
- A person who joined with a seat is a member like any other: three invitations of their own, opening on their third
  day of use if the owner keeps that choice (section 10, choice 2).

### 5.8 Switching off and on

- **By invitation → Open**: new addresses join as today. Settings shows Share Fluent again; the All done offer is again
  "Share Fluent". Waiting invitations still work and still record who invited whom; nothing is cancelled.
- **Open → By invitation**: every existing account keeps signing in. Every member has three available (minus any
  waiting or used), including members who joined while Open. Invite appears in Settings at the next launch; the switch
  reaches phones through the sign-in options they already read, not through a release.
- **Any → Paused**: as today. Nobody new joins, invited or not; invitations keep their state and their 30 days.

## 6. Every place this touches

### 6.1 Sign-in (learner and server)

| Place | Change |
| --- | --- |
| `GET /api/v1/auth/options` | `signUp` gains `invitations`; Google's mode follows the same switch |
| `POST /api/v1/auth/invitation` (new) | Checks a code: valid, or one reason it is not; rate-limited per network |
| `POST /api/v1/auth/request` | Accepts `invitation`. An invalid invitation is refused **before** the address is looked up, with the same answer for every address, so it cannot reveal an account. A valid one lets a new address get a code while By invitation |
| `POST /api/v1/auth/verify` | Creates the account and marks the invitation used in one D1 batch; if it was used meanwhile, the person is told so and no account is made. An address that already has an account just signs in and the invitation stays unused |
| Google start and callback | The invitation travels in the Google sign-in record (`google_sign_ins`, one new column), not in the URL to Google |
| `accountFor()` | `'paused'` becomes `'closed'` with a reason (paused, or invitation needed), so one function keeps the rule |
| Screens | Welcome and Sign in show the By invitation line and I have an invitation; new Invitation landing and Invitation code screens; the paused screen of 0045 gains its By invitation twin |
| Existing invitation mockup (26) | It is the relay mode's email screen; it stays, renamed in text only if relay copy changes |

### 6.2 Existing accounts

Keep everything. They never need an invitation, in any position. Their `invited_by` stays as it is (empty for anyone
who signed up while Open; the admin's id for people added under People).

### 6.3 Admin

- **Invitations** (new section, first tab on a phone while By invitation is on): section 5.1.
- **Overview**: Who can join, three positions (section 4). Two lines: invitations used in the last 7 days, waiting now.
- **Seats invitations** (section 5.7): a choice in New invitation and a list of seat holders with Revoke in the
  invitation's sheet. No other screen.
- **People**: Invite someone becomes **Add someone**. Each person shows **Invited by** (an address, or "Added by an
  administrator", or nothing) and **Invitations**: used, waiting, available. A person's page lists whom they invited, so
  the owner can follow a chain. No tree drawing.
- **Usage**: daily counts of invitations created, used, expired and extra ones given; Coming back (0066) can later be
  split by invited and not invited.
- **Health**: none; invitations fail as sign-in fails, through the counters below.
- New sign-in events (`SECURITY_EVENTS`): `invitation.created`, `invitation.used`, `invitation.notValid`,
  `invitation.extraGiven`, `invitation.seatTaken`, `invitation.seatsFull`, `code.withoutInvitation`,
  `google.withoutInvitation`. The owner gets one alert when a seats invitation fills
  ([0155](../decisions/0155-alerts-reach-the-owner-off-email.md)). New phone counters (`COUNTER_NOTES`,
  daily counts only): `invite.opened`, `invite.shared`, `invite.codeShown`, `invite.qrShown`. No counter holds a code
  or an address.

### 6.4 Account deletion and blocking

Deletion is done by the owner on request today (privacy page); the procedure gains these steps:

- **Deleting a member who invited people**: their waiting invitations stop working at once; the people they invited
  keep their accounts; those people's `invited_by` is cleared. The deleted member's invitation rows go with them.
- **Deleting a member who was invited**: the inviter's row stays Used, with no address ("Account closed"). The address
  is not kept anywhere else, because an invitation's use points to the account (`invitation_uses.user_id`), it does not
  copy the email. The inviter does not get that invitation back, and a seat is not given back either.
- **Blocking**: a blocked member's waiting invitations stop working while blocked and work again if unblocked (within
  their 30 days). The people they invited are not blocked with them; the owner can see them under People and decide.

### 6.5 Privacy

- An invitation stores no address. It points to the account that used it, and the address lives only in `users`.
- The inviter sees the address their invitation joined with, as the owner asked. The invited person is told before they
  join (5.2 step 2) and the privacy page says so. The admin sees who invited whom; no one else does.
- The admin's note on an invitation is visible only to administrators and is deleted with the invitation.
- Days of use for the extra invitation are kept 31 days, then deleted by the nightly cleanup of
  [0140](../decisions/0140-data-kept-for-a-set-time-and-cleaned-every-night.md). No screen shows them.
- Waiting, cancelled and expired invitations are deleted 90 days after they end; used ones stay while both accounts exist.
- Nothing here reads or shows the learner's progress, ratings or notes (0114, 0115).

### 6.6 Share Fluent and the All done offer

- **Settings › About**: Share Fluent while Open; Invite (with the number available) while By invitation. Same place,
  same row shape.
- **All done, once per phone** ([0044](../decisions/0044-share-fluent.md)): the same strong-day rule. While By
  invitation it offers Invite, and only if the member has one available; otherwise it is not shown and keeps its one
  chance for later. Once shown it never comes back, whichever it was.
- The message the share sheet carries: the member's interface language. Example in Portuguese: "Quero te convidar para o
  Fluent, para dominar expressões avançadas em inglês. O convite vale para uma pessoa, por 30 dias: [link]
  Código: 4821 9930 1765".

### 6.7 Link preview

The link is Fluent's own page, so WhatsApp, iMessage and Mail show the usual preview
([0047](../decisions/0047-link-previews.md)). The code is after `#`, which no preview fetcher sends. A preview that says
"invitation" would need a page of its own in the release tooling (`publication.ts`, plan-first) for little gain, since
the message above the link already says it is an invitation. Not proposed.

### 6.8 Offline and the service worker

- Nothing new runs before the first card. Study, Listen, Library and Progress are untouched.
- `/invite` is an ordinary screen of the app: the service worker already answers every navigation without a file
  extension with the active release's page, and the Worker answers first visits with the learner page. No change in
  `src/sw/`.
- The Invitations screen needs a connection to create or cancel. Each invitation's code is kept on the phone once
  created, so **Show code** and **QR code** work offline, in a meeting room with no signal. With no connection the screen
  shows the last list it had and says it needs a connection to invite.
- Joining needs a connection, as today.

### 6.9 Traffic spikes ([0154](../decisions/0154-a-spike-never-slows-a-normal-day.md))

By invitation is itself a limit on growth: each member adds at most three people, plus one a month at most, and a
public post cannot bring 50,000 people in an hour. Invited people's code emails still go through the mail module and
its queue when built. The red button still wins over everything.

### 6.10 Architecture and data

Where things live, today and in the target ([system diagrams](../architecture/system-diagrams.md), once PR 140 lands):

- **Invitations and the allowance live in the shared D1.** A code must be found from any account (a global index), and
  the admin needs who invited whom across accounts. This is account data, like `users.invited_by`, small and rarely
  written. It does not belong in the per-learner store.
- **Days of use** sit beside the session touch: in D1 today (in the same batch as the hourly `last_seen_at` update), and
  in the learner store once sessions move there. The store then asks D1 for one extra invitation at most once a month
  per member.
- Diagrams: when this is accepted, TARGET's D1 box gains "invitations, who invited whom" and the learner store gains
  "days of use, 31 days". AS-IS changes when it is built (rule 58).

Migration `0011_invitations.sql` (number held; 0010 is held by another branch):

```sql
CREATE TABLE invitations (
  id TEXT PRIMARY KEY,
  -- HMAC of the 12-digit code; the code itself is worked out from the id with a secret, never stored
  code_mac TEXT NOT NULL UNIQUE,
  inviter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- Administrators only, at most 60 characters
  note TEXT,
  language TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  -- 1 for a person's invitation; 2 to 50 for the owner's seats invitation
  seats INTEGER NOT NULL DEFAULT 1 CHECK (seats BETWEEN 1 AND 50),
  -- Raised in the same batch that creates the account, only while seats_taken < seats
  seats_taken INTEGER NOT NULL DEFAULT 0,
  cancelled_at INTEGER
);
CREATE INDEX invitations_by_inviter ON invitations (inviter_id, created_at);

-- Who joined with each invitation: one row for a person's invitation, one per seat for a seats invitation
CREATE TABLE invitation_uses (
  invitation_id TEXT NOT NULL REFERENCES invitations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  used_at INTEGER NOT NULL,
  PRIMARY KEY (invitation_id, user_id)
);

-- Invitations each account may hold in total: 3, plus the extra ones given
ALTER TABLE users ADD COLUMN invitations_granted INTEGER NOT NULL DEFAULT 3;
ALTER TABLE users ADD COLUMN extra_invitation_at INTEGER;

-- Days the account reached the server signed in, for the extra invitation; kept 31 days
CREATE TABLE account_days (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  PRIMARY KEY (user_id, day)
);

ALTER TABLE google_sign_ins ADD COLUMN invitation_id TEXT;
```

A person's invitation and a seats invitation are the same row, so sign-in has one path: a person's invitation is a seats
invitation of one seat. Available = granted − waiting − used. Cancelled and expired ones do not count, so they come back. The code is derived
from the id with HMAC (`OTP_PEPPER` with its own label), so a copy of the database alone shows no code, and the member
can still show their code again at any time.

### 6.11 Abuse

| Risk | What stops it |
| --- | --- |
| Guessing a code | 12 digits: a trillion codes for perhaps a thousand live ones. The check is limited per network (the existing 60 checks an hour bucket) and by the edge limiter. A rise in `invitation.notValid` alerts the owner ([0155](../decisions/0155-alerts-reach-the-owner-off-email.md)) |
| A code posted in public | One use; the first person wins and the member sees who. The member or the owner can cancel a waiting one. 30-day expiry |
| One person making many accounts with their own invitations | Each code still needs an address proved by email or Google; the human check, per-network new-address limits and the daily cap all still apply. Recommended: a new member's invitations open on their third day of use (section 10, choice 2) |
| Two people using one code at once | One D1 batch creates the account only if it could take a seat (`seats_taken < seats`); a person's invitation has one |
| A seats code posted in public and swept by one person | One seat per new account and address; at most 3 new accounts an hour per network for one seats invitation, Google included; the usual human check, limits and daily cap; optional Turnstile before Google; the owner sees every seat holder and can revoke one or end the code |
| A seats code shared on past its post | It ends at its last day or when its seats are taken, whichever comes first, and says so calmly |
| Learning whether an address has an account | An invalid invitation is refused before the address is read; a code request answers the same for every address |
| Fluent sending mail for members | It never does: members and the owner send from their own apps |
| A blocked member's invitations | Stop working while blocked |

### 6.12 Languages

About 45 new keys in `strings.ts` and its three twins (pt-BR, es, fr), written naturally, plus the four message
templates (share sheet, WhatsApp, email subject and body). The admin stays in English, as it is, except the message it
sends, which goes in the language picked for the invitation.

### 6.13 Tests

- Unit: code format and reading (spaces, dashes, a pasted message), available count, extra invitation rule (20 of 30,
  never above three available, at most one a month), the switch's three positions in `accountFor`.
- Worker: an invalid invitation answers the same for an existing and a new address; one code cannot create two
  accounts (parallel verify); a seats invitation of 3 with 10 sign-ups finishing at once creates exactly 3 accounts; an
  existing account takes no seat; a revoked seat is blocked and not given back; Paused beats a valid invitation; blocked inviter; deleting either side.
- Browser (`tests/browser/invitations.spec.ts`, new area): by link with Google and with an email code; by code read
  aloud; a seats invitation until it is full, then the no seats left screen; without invitation (Google refusal screen, email code screen); a member invites, shows the code offline,
  cancels; Open ↔ By invitation keeps everything; the admin's phone screen sends by WhatsApp and email (the links it
  opens), shows code and QR (decoded with `jsqr`, already a dependency). Two journeys tagged `@smoke`: joining by link,
  and Open still working as today.
- Renders and mockups for every new screen, Day and Night, and the 320 pt check.

### 6.14 Size

The QR code is drawn with `uqr`, already used by the Pix QR tool, only when QR code is tapped: a separate chunk in both
apps, so the launch budgets do not move. The admin's script budget (44 KB, 43.4 used) needs about 2 KB more for the new
section; the record will ask for it.

## 7. What is simple and what is risky

**Simple.** The switch (one more value in a row that exists). The admin list and its share buttons (links the phone
already knows how to open). Showing a code and a QR. The Settings row and the Invitations screen (existing rows, sheets
and `sendLink`). The extra invitation (one more statement in a batch that already runs).

**Risky, and why.**

1. **Sign-in.** It is the door. Every path (email code, Google in a tab, Google in the installed iPhone sheet, relay)
   learns a new rule, and a mistake either locks out real people or lets anyone in. This is where most of the tests go.
2. **iPhone: Safari and the Home Screen app do not share storage.** The order "join first, then Add to Home Screen"
   avoids losing the invitation, at the price of signing in twice on an iPhone. It needs a real-phone check.
3. **Not leaking whether an address has an account** while adding an invitation to the same request.
4. **Deletion and blocking** across two accounts that now point at each other.

## 8. Effort

Four pull requests, about seven days of work (seats add about one), in this order (each green and reviewed on staging):

1. Server: migration 0011, `worker/src/invitations.ts`, the switch's third position, sign-in rules, seats, extra
   invitation, counters, cleanup. Worker tests. About 2.5 days.
2. Admin: Invitations (list, new with Seats, send sheet with seat holders, code, QR), Who can join, People's Invited by
   and Add someone. About 1.5 days.
3. Learner: Invitation landing and code screens, the By invitation lines and refusal, Settings › Invite and the
   Invitations screen, the All done offer, four languages. About 2 days.
4. Browser tests, renders, mockups, requirements and privacy page, diagrams. About 1 day, partly inside the others.

The switch stays on Open until the owner turns it, on staging first.

**When.** The owner placed this in batch 7: after the current work, before the move to the target architecture (batch
8) and before the full technical-quality refactor (batch 9). Invitations live in the shared D1, which the move keeps, so
building them first adds no work to the move.

## 9. Not included

Seats invitations for members (owner only), a count of seats left shown to the public, a drawn tree of who invited whom, invitations sent by Fluent's own email, a waiting list
for people without an invitation, a page for an invitation's link preview, choosing a number of invitations per person
in the admin (the owner can ask later; the column already allows it).

## 10. Owner's choices

The defaults this design uses, and the question for each:

1. **The extra invitation**: **decided 16 December: 20 days of use in the last 30.** Not chosen: every day for 30
   days in a row (one day offline starts it over) and 25 of 30.
2. **A new member's three invitations**: open on their third day of use (recommended: stops making accounts just to
   collect invitations, and a real member rarely invites on day one), or at once.
3. **How long an invitation lasts**: 30 days (recommended), or no expiry.
4. **What the inviter sees**: the full address of who joined (the owner's ask; recommended, with the notice to the
   invited person), or only "Used on 14 Dec".
5. **The admin on a phone**: opens on Invitations while By invitation is on (recommended), or always on Overview.
