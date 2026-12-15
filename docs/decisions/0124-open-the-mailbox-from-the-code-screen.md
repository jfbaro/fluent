# 0124 Open the mailbox from the code screen

**Status.** Accepted. Recorded on 15 December 2026. Builds on [0107](0107-resend-emails-sign-in-codes.md) (codes are
emailed from a sender the owner sets) and [0121](0121-sign-in-emails-for-mail-apps-that-find-codes.md).

**Context.** After "Send code" a learner has to leave Fluent, find the email and come back. Sign-in screens that
send a code by email, such as Slack's and Stripe's, answer this with a button named after the learner's mailbox
("Open Gmail", "Open Outlook"). The owner asked for the same, opening the mailbox on our sender where that is
possible, as in `https://mail.google.com/mail/u/0/#search/from%3Anotifications%40stripe.com`.

What a link can do, checked against provider documents and maintained lists of providers, not on a phone:

- **Gmail** documents the address `https://mail.google.com/mail/u/<address>/#search/<query>`. The address in the
  path picks the right account for someone signed in to several, and `from:<sender> in:anywhere` finds the email in
  Spam and Promotions too.
- **Outlook, Yahoo, iCloud and Proton** publish no search link we could confirm. Each has a stable web inbox, where
  the newest email is first.
- **Phone apps** (`googlegmail://`, `ms-outlook://`) were not used. From an installed app a link to an app that is
  missing fails with no message, they cannot search by sender, and the web address works everywhere.
- **Custom domains** (a company on Google Workspace or Microsoft 365) cannot be told apart from the address, so
  they show no button. A wrong guess would open a mailbox the learner does not use.

**Decision.**

- **The code screen shows one "Open <mailbox>" button** above the code boxes, when the address is on a provider's own
  domain: Gmail (`gmail.com`, `googlemail.com`) with the search for our sender, and Outlook (Outlook, Hotmail, Live,
  MSN), Yahoo Mail, iCloud Mail and Proton Mail with their inbox. Any other address shows no button.
- **The list is exact.** A domain is matched whole, so `gmail.com.example` and `mail.gmail.com` do not match. It is
  written in `apps/learner/src/lib/mailbox.ts` with a test, and a provider is added only with a link we have
  confirmed.
- **The link is plain `https`**, opened in a new tab with `noopener`. From an installed app on a phone the web
  mail opens over Fluent and closing it returns to the code, which stays where it was.
- **The Worker names the sender** in `GET /api/v1/auth/options` as `emailSender`, only when it emails codes
  (`OTP_DELIVERY=email`) and null when an administrator relays them, so no button promises an email that will not
  come. The sender is not a secret: it is the From address of every email. Staging and production set it as before
  (0077); nothing new is configured.
- **Nothing leaves the phone to find the provider.** The address is read on the phone. The link carries the address
  only to the provider that already holds that mailbox.
- **Copy** is `openMailbox`: "Open {name}", "Abrir o {name}", "Abrir {name}", "Ouvrir {name}". The names are brands
  and stay as they are.

**Consequences.** One tap from the code screen to the email for the large majority of learners (a Gmail address is
searched; the others reach the inbox). A provider that changes its web address makes the button land on its start
page, never on a wrong mailbox; the list is short enough to check each year. Not checked on a real phone: how Safari
and Chrome show the link from an installed app. Gmail's mobile web may offer to open its app first.
