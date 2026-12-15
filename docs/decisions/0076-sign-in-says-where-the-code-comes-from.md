# 0076 Sign in leads with Google and says where a code comes from

**Status.** Accepted, amended by [0136](0136-sign-in-takes-a-cancel-calmly-and-a-new-account-opens-at-once.md) (the line under Continue with Google). Recorded on 13 December 2026. Amends [0008](0008-sign-in-code-delivery.md),
[0022](0022-sign-in-with-google.md) and [0045](0045-sign-up-red-button.md) on the sign-in screens. Part of
[0075](0075-first-open-like-a-finished-app.md), stage 1.

**Context.** Production cannot email codes on the free plan, so an administrator relays them
(`OTP_DELIVERY=admin-relay`): the code shows in the admin, and the administrator passes it on. Since a relayed
code only reaches someone the administrator knows, email codes in that mode are by invitation only, and a new
address gets no code at all. The Worker answers the same either way (decision 0014). The learner app did not know
any of this: Sign in opened on "We'll email you a one-time code", and the next screen said "Check your email". A
new person waited for an email that would never come (R72). Google, the way in that works for everyone, was the
second button, below the fold on an iPhone SE in Safari.

**Decision.**

- **Sign in leads with Google.** Title, one line ("With your Google account, in one tap."), Continue with Google as
  the filled button, then a text button for the code way in, and at the foot a line on what Fluent does with the
  address. The sign-up paused note follows Google's mode, as before.
- **The code way in is its own screen, `/sign-in/email`, named after where the code comes from.** Where an
  administrator relays codes (sign-up mode `invite` in `/api/v1/auth/options`, which only that mode returns): "I
  have an invitation code", then "Invitation code: enter the email you were invited with; the person who invited
  you will give you a 6-digit code", a Continue button, and at the foot "No invitation? Use Continue with Google on
  the previous screen." The code screen says "Enter your code" and who gives it, never "Check your email", and
  points back to Google. Where the Worker emails codes: "Sign in with an email code", "Sign in with email", "We'll
  email you a one-time code", Send code, and "Check your email", as before.
- **Without Google, the code is the only way.** Sign in goes straight to the code screen, with no Back button. The
  admin's side of a site without Google is decision 0078 (R75).
- No Worker change to who gets a code: the answer stays the same for every address.

**Cost.** Someone who signs in with an email code taps once more. The copy depends on the sign-up mode the options
report, so an options request that fails (no network) shows the email wording; signing in needs the network anyway
and says so. The browser tests run with codes in the local log, so the relayed wording is tested by changing the
options answer on its way to the page.
