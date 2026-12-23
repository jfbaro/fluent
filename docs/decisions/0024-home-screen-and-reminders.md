# 0024 Add to Home Screen, study reminders and the note on computers

**Current scope.** The computer notice was replaced by the phone window check in [0164](0164-phone-window.md). The reminder
service still sees no ratings. Account saving uses the separate route in [0114](0114-progress-is-kept-in-the-learners-account.md).

**Status.** Reminders amended by [0112](0112-reminders-only-when-asked.md): off until turned on in Settings, never offered on All done.
[0572](0572-reminders-every-minute.md) sends each one in its minute, at most once.

The install flow is amended by [0119](0119-harden-add-to-home-screen.md): a refused or closed prompt, nothing on a computer or once installed, and three more counters.

**Decision.** The learner app invites learners to add it to the Home Screen, offers study reminders by Web Push
after a finished session, and tells visitors on a computer that it is made for phones. Everything runs on the
free Workers plan with free Web Push (VAPID); no paid service is involved.

**Amends** [0002](0002-learning-history-stays-on-the-device.md): the server now also keeps, per phone that turns
reminders on, its push address, how often to remind it and when the next reminder is due. Never cards, ratings,
progress or text. Backlog items 6 and 8.

## Add to Home Screen

- **Where.** A quiet note under the study card while Fluent runs in a browser tab, from the first study screen,
  and a row in Settings › This phone. The note does not wait for a finished session: on iPhone the Home Screen app
  keeps its own storage, separate from Safari, so progress made in the tab would not follow the learner into the
  app. Starting in the app is better.
- **Android (Chrome).** One tap: Install opens Chrome's own prompt (`beforeinstallprompt`, captured in `main.ts`
  before anything renders). The note appears only when Chrome offers it.
- **iPhone.** Safari has no install prompt, so Show me opens a sheet: Share (under the ⋯ menu in newer Safari),
  Add to Home Screen, open Fluent from the Home Screen and sign in.
  **Amended by** [0074](0074-home-screen-steps-point-at-the-button.md): the steps name the button for the learner's
  Safari and point an arrow at it.
- **Never once installed** (`display-mode: standalone` or `navigator.standalone`).
- **Not now** hides the note for two weeks, at most three times. The Settings row stays. This state belongs to
  the phone, not the account, so it is kept in `localStorage` (`fluent.prompts`).

## Study reminders

- **When it asks.** On the All done card after a finished session, once per phone: "Remind me weekly" or "Not
  now". The permission prompt opens only from that tap. On iPhone, Web Push exists only in the Home Screen app
  (iOS 16.4 or later), so a browser tab offers the Home Screen steps instead.
- **Settings › Reminders.** Off, Every day, Every week, Every month. Off by default until the learner says yes;
  weekly is what the offer suggests.
- **Schedule.** The phone sends the first reminder time: one period from now, so reminders come at about the
  time the learner studies. The server repeats it in UTC ([0015](0015-server-time-is-utc.md)); missed reminders
  are skipped, never sent in a burst. Monthly on the 31st falls on the last day of shorter months.
- **Sending.** A cron trigger every 10 minutes sends what is due, at most 40 per run because the free plan allows
  50 outgoing requests per invocation (about 5,700 a day). Payloads are encrypted (RFC 8291, aes128gcm) and
  signed with VAPID (RFC 8292) using WebCrypto only; `worker/src/reminders/web-push.ts` reproduces the RFC's example byte
  for byte. The push carries no text: the service worker shows the words the page last gave it in the learner's
  interface language.
- **Addresses.** Only Apple, Google, Mozilla and Microsoft push services are accepted, so the Worker never posts
  to an address a client chose. An address is deleted when the learner turns reminders off or signs out, when
  the push service answers 404 or 410, after five failed sends in a row, and with the account. At most 10 phones
  per account.
- **Keys.** `npm run deploy` creates the VAPID key pair once: the private key becomes the Worker secret
  `VAPID_PRIVATE_KEY`, the public key a plain variable. The contact sent to push services is
  `mailto:OWNER_EMAIL` unless `VAPID_SUBJECT` is set.

## On a computer

A wide window with a mouse (`(hover: hover) and (pointer: fine) and (min-width: 700px)`) shows "Fluent is made
for phones" with the address to open on a phone, and Continue in this browser for the rest of the visit. Only the
learner app: `/admin` is a separate app and never shows it.

## Usage statistics

New counters, listed in `COUNTER_NOTES`: `install.*` (shown, prompted, guide, notNow, done) and `reminders.*`
(asked, on, off, notNow, denied, failed).
