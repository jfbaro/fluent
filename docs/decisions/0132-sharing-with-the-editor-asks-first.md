# 0132 Sharing with the editor asks first, and the editor sees no address

**Status.** Accepted. Recorded on 15 December 2026. Amends [0117](0117-keep-private-starts-off.md). Found by the design
audit of 15 December 2026 (B03, B04).

**Context.** Keep private starts off (0117), so Save sends the expression to the editor unless the learner switches it
on. The line under the switch says so, but it sits below the meaning and the note: with the keyboard open, or with a
meaning written, Save was in sight and the line was not. A phrase from a negotiation could reach the editor's queue
with one tap that looked local. The editor's Submissions list also showed the email address of whoever sent each
expression, while sign-in promised that Fluent uses the address only to sign in.

**Decision.**

- **Save asks before it shares.** With Keep private off, Save opens a sheet: "Share "…" with the editor?", what goes
  (the expression, its meaning and the meaning's language) and what stays (the private note), with Send to the editor,
  Keep private and Cancel. Keep private saves it privately; Cancel keeps the form as it was. Don't ask me again stops
  the question on this phone, and Settings › Confirm before sending to the editor brings it back, as Confirm before
  hiding does for Hide card. The default of 0117 does not change.
- **The editor sees the words, never who sent them.** The admin's submissions list no longer carries the author's
  email, in the API or on the screen. The submission stays tied to the account by id, so the decision still reaches
  the author's phone. People still lists accounts, which is separate.
- **Sign-in says what is true.** "Fluent uses your email only to sign you in" becomes "Your email is for signing in,
  never for marketing", in every language.
- **One checkbox.** Don't ask me again is one component (`DontAskAgain.svelte`) for both questions.

**Consequences.** Sharing takes one more tap until the learner ticks Don't ask me again. The editor cannot thank or
ask a sender directly; that needs its own decision if it is ever wanted. Regressions R139 and R140 keep both so.
