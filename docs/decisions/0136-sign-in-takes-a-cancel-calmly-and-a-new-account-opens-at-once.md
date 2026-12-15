# 0136 Sign-in takes a cancel calmly, and a new account opens at once

**Status.** Accepted. Recorded on 15 December 2026. Amends [0022](0022-sign-in-with-google.md) (a closed Google
page), [0045](0045-sign-up-red-button.md) (the "rain check" line is gone), [0076](0076-sign-in-says-where-the-code-comes-from.md)
(the line under Continue with Google), [0079](0079-a-welcome-your-way-and-a-guided-first-card.md) (the welcome card
and Your way's notes) and [0114](0114-progress-is-kept-in-the-learners-account.md) (the wait for a new phone's
progress). Found by the design audit of 15 December 2026 (A02 to A06, A08, A09, A11).

**Context.** Someone who closed Google's page without choosing an account saw a red error and a Try again page, and
the code way in was gone until they tapped it. A human check that could not load marked a correct address as wrong,
in red, and the message stayed after the address changed. The line under Continue with Google promised "one tap",
although choosing between a personal and a work account is the real decision. Turned away while sign-ups are paused,
the person read a joke about a "rain check". Your way said "In English you think straight in English", which explains
nothing, and did not say that new cards come on top of the day's reviews. The welcome card explained its expression
without showing it in use. A brand-new account waited up to 15 seconds on "Getting your progress…" when the
connection was slow, although it had no progress to get; anyone else saw the same line for the whole wait with no
word on why. Portuguese called the Home Screen "tela de início" in some steps and "Tela de Início" in others.

**Decision.**

- **A closed Google page is not an error.** The app goes back to Sign in, puts the focus on Continue with Google and
  says "No account chosen. Try again, or use a code instead." quietly, as a status, not an alert. A real failure
  keeps its page and offers both Try again and the email code. Collecting the session between windows (0022) is
  unchanged.
- **The address is marked wrong only when it is.** A bad address marks the field, with its message under it. A
  service that fails (the human check, the network) is said beside the button, keeps the address as typed and leaves
  the field unmarked; the next try clears it.
- **The line under Google says what to choose**: "Choose the account where you want to keep your progress."
- **No joke when sign-ups are paused.** The screen says sign-ups are paused and how someone who already uses Fluent
  signs in. The rest of 0045 stands, including the answer that never tells whether an address has an account.
- **Your way says what each choice costs.** Meanings: "See the meaning in English, and tap Translate when you need
  your language", or, when meanings in English and Translation assistance is off, where to turn it on. New cards:
  each note starts with "On top of today's reviews."
- **The welcome card shows the expression in use.** Its front asks "What does it mean? Tap to see." Its back has a
  short meaning and a sentence from a meeting, in English, the expression marked as on a study card: "She called the
  deadline unrealistic and, in the same breath, asked us to deliver early." The line under the card starts with
  "Recall the meaning".
- **A new account opens at once.** The Worker's answer to a sign-in says whether the account has progress saved. A
  phone with nothing stored waits for it before the first card (0114) only when there is some. While it waits, after
  4 seconds a second line says it is taking longer than usual and that Fluent opens in a few seconds either way. When
  the 15 seconds run out first, the first screen says the progress is still coming in. A returning learner's first
  card still waits for nothing.
- **Portuguese names the destination "Tela de Início"** in every step, as iOS does. Android's own menu item keeps
  its name, "Adicionar à tela inicial", and so does the step after it.

**Not done.** The audit suggested hiding the code screen's Sign in button until the code is complete. It stays:
someone who pastes a code with a typo, or uses a keyboard, needs a visible button to send it again.

**Consequences.** Regressions R149 (a closed Google page), R150 (a failed check beside the button) and R151 (a new
account opens without waiting) keep these. The sign-in answer has one more field, `savedProgress`, read only by the
phone that signed in; it says nothing about the progress itself.
