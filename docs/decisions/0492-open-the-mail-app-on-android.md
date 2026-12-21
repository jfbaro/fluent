# 0492 Open the mail app from the code screen on Android

Accepted on 21 December 2026, at the owner's request of 20 December. Amends [0221](0221-code-screen.md): the code screen
still never takes a learner to a website, and on Android it may now hand the learner to their mail app. Does not bring
back [0124](0124-open-the-mailbox-from-the-code-screen.md), whose web link opened a browser without the learner's login.

**Context.** After "Send code" a learner on an Android phone leaves Fluent, finds the email and comes back. The owner
asked for one button that opens the mail app, for the main providers, on Android only, never a website. Landing in the
Play Store when the app is missing is acceptable. An iPhone gets no button.

**Decision.**

- **On Android the code screen shows one button, "Open the Gmail app"** (or Outlook, Yahoo Mail, Proton Mail), above the
  code boxes, when the address is on that provider's own domain. The list of domains is exact: a domain is matched whole,
  so `gmail.com.example` and `mail.gmail.com` do not match.
- **The link is an Android intent**, `intent://<place>#Intent;scheme=<the app's scheme>;package=<the app>;end`, the form
  Chrome documents for opening an app from a page. It is never an `http` address, so it cannot open a website. Chrome
  and the browsers built on it need a tap to follow it, and the button is that tap. If the app is not installed, Chrome
  sends the learner to its page in the Play Store.
- **No button** on an iPhone, an iPad or a computer; inside another app's page (a WebView, which cannot hand a link to
  another app); for iCloud (it has no Android app); for any other or custom domain (a company on Google Workspace or
  Microsoft 365 cannot be told apart from the address, and a wrong guess opens the wrong app); and where an
  administrator relays codes (no email comes).
- **Nothing leaves the phone to find the provider.** The address is read on the phone and no link carries it.
- **Where it lives.** `apps/learner/src/lib/platform/mail-app.ts`, the one place that knows the Android intents, one
  line per app, with a unit test; the screen only shows what it returns (the learner asks which system it runs on only
  through `lib/platform/`).
- **Copy** is `openMailApp` in the four languages: "Open the {name} app", "Abrir o app {name}", "Abrir la app de
  {name}", "Ouvrir l’application {name}". The names are brands and stay as they are.

**What is not known.** This was written without an Android phone. Chrome opens only links that an app declares for
browsers, so each app's scheme (`googlegmail`, `ms-outlook`, `ymail`, `protonmail`) is the part to confirm on a real
phone with the app installed, and again without it. If an app takes no such link, the button shows that app's Play Store
page, where "Open" works, and the fix is one line in `PROVIDERS`. Nothing about this changes without the owner trying it.

**Consequences.** One tap from the code screen to the mail app for Android learners on a large provider. The button
adds under 1 KB of scripts. The browser tests prove who gets a button and that its link is an intent; opening the app
needs a real phone.
