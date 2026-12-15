# 0124 Open the mailbox from the code screen

**Status.** Accepted. Recorded on 15 December 2026, changed the same day (see "Changed after the first test"). Builds on [0107](0107-resend-emails-sign-in-codes.md) (codes are
emailed from a sender the owner sets) and [0121](0121-sign-in-emails-for-mail-apps-that-find-codes.md).

**Context.** After "Send code" a learner has to leave Fluent, find the email and come back. Sign-in screens that
send a code by email, such as Slack's and Stripe's, answer this with a button named after the learner's mailbox
("Open Gmail", "Open Outlook"). The owner asked for the same, opening the mailbox on our sender where that is
possible, as in `https://mail.google.com/mail/u/0/#search/from%3Anotifications%40stripe.com`.

What a link can do, checked against provider documents and maintained lists of providers, not on a phone:

- **Gmail**: a blog post on deep links gives `https://mail.google.com/mail/u/<address>/#search/<query>`, and Gmail's
  own help documents the search operators, but no Google page documents that link. It was the first version of this
  button, and it failed (below).
- **Outlook, Yahoo, iCloud and Proton** publish no search link we could confirm. Each has a stable web inbox, where
  the newest email is first.
- **Phone apps** (`googlegmail://`, `ms-outlook://`) were not used. From an installed app a link to an app that is
  missing fails with no message, they cannot search by sender, and the web address works everywhere.
- **Custom domains** (a company on Google Workspace or Microsoft 365) cannot be told apart from the address, so
  they show no button. A wrong guess would open a mailbox the learner does not use.

**Decision.**

- **The code screen shows one "Open <mailbox>" button** above the code boxes, when the address is on a provider's own
  domain: Gmail (`gmail.com`, `googlemail.com`), Outlook (Outlook, Hotmail, Live, MSN), Yahoo Mail, iCloud Mail and
  Proton Mail. It opens that provider's web inbox. Any other address shows no button.
- **The list is exact.** A domain is matched whole, so `gmail.com.example` and `mail.gmail.com` do not match. It is
  written in `apps/learner/src/lib/mailbox.ts` with a test, and a provider is added only with a link we have
  confirmed.
- **The link is the provider's plain web inbox**, `https`, opened in a new tab with `noopener`. It carries no account
  and no search. From an installed app on a phone the web mail opens over Fluent and closing it returns to the code,
  which stays where it was.
- **Nothing leaves the phone to find the provider.** The address is read on the phone, and no link carries it.
- **Copy** is `openMailbox`: "Open {name}", "Abrir o {name}", "Abrir {name}", "Ouvrir {name}". The names are brands
  and stay as they are.

**Changed after the first test.** The first version opened Gmail on the learner's account with a search for our sender
(`/mail/u/<address>/#search/from:<sender> in:anywhere`) and told the Worker's sender address to the app. On
15 December 2026 the owner tried it on staging in Chrome on an iPhone, and Gmail answered "Temporary Error (404): your
account is temporarily unavailable" (R135). The cause was not confirmed: the address in the path, its encoding, or the
phone web, which does not take a search in the address. We could not test Gmail from the build environment. What is
known is that the link failed for a real learner, and that Google documents no such link. So the button now opens the
plain inbox for every provider, and the search and the account are gone. The Worker no longer sends its sender address,
only whether it emails codes. A Gmail search can come back only with a link checked on an iPhone and an Android phone
and a computer.

**Consequences.** One tap from the code screen to the inbox for learners on a large provider, where our email is the
newest. A provider that changes its web address makes the button land on its start page, never on a wrong mailbox; the
list is short enough to check each year. Not checked on a real phone: the plain Gmail inbox from an installed app (the
owner will try it on staging), and the other providers' inboxes.
