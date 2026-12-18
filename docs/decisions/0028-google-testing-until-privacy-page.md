# 0028 Google sign-in stays in Testing until the privacy page is live

**Current scope.** The original device-only policy wording is superseded by
[0114](0114-progress-is-kept-in-the-learners-account.md). The public page also covers
[0150](0150-issue-attempts.md) and [0236](0236-daily-cleanup.md). Check publication of the OAuth client
independently.

**Status.** Accepted.

**Context.** Google lets anyone use an OAuth client only after it is published, and publishing needs a home page
and a privacy policy address on the Branding page. In Testing, only test users listed in Google Cloud can sign in.

**Decision.**

- The Google client stays in **Testing**, with the owner as a test user, until the privacy page is deployed.
- The Worker serves a plain privacy policy at `/privacy`, readable without signing in and outside the learner app.
- The policy says what the server keeps: the account address and status, sessions, daily usage statistics unless
  switched off, expressions shared with the editor, Ko-fi tips and abuse-protection counters. It says that
  learning history, notes and progress never leave the phone ([0002](0002-learning-history-stays-on-the-device.md)),
  and that Google sign-in uses only the email address.
- Then the owner enters the home page and `/privacy` on Google's Branding page and publishes the client.

**Consequences.** Until then, learners other than test users see a Google error and must use an email code.
The policy must change whenever the server starts keeping something new.
