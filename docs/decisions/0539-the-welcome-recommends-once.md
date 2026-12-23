# 0539 The welcome recommends the Home Screen once

Accepted on 23 December 2026, after a first-time review of the app on an iPhone. Supersedes
[0101](0101-continue-in-safari-warns-first.md). Amends [0079](0079-a-welcome-your-way-and-a-guided-first-card.md).

In Safari on an iPhone, someone new met the Home Screen twice before the first card. The welcome made Add to Home Screen
the big blue button, and trying the app a small gray link. That link then opened a warning sheet that asked again
(0101). After it came Sign in, an email, a code from the Mail app, and back. The review found this the longest way to a
first card of any screen in the app, and Apple's guidance for first launch is to let people try before asking for
setup.

**Decision.**

- The welcome keeps its one recommendation: Add to Home Screen first, with the note on what it gives, and Continue in
  Safari (Continue in the browser elsewhere) under it as a quieter text button.
- Continue in Safari goes straight to Sign in. The warning sheet and its three strings (in four languages) are gone.
- Nothing else about the welcome changes.

**What the warning said, and where that is now.** It said Safari cannot send study reminders, and that progress studied in
a tab stays in the browser. Reminders: Settings, Reminders still says so in a Safari tab, with a Show me button that opens
the steps (`remindersInstallFirst`). Progress: a signed-in learner saves progress to the account by default, and the
Home Screen app gets it back after signing in, so a learner who tried Fluent in the tab loses nothing they cannot sign
back in to. What is lost is only the reading of those two facts before signing in. We judged a second sheet on the way
in a larger cost than that, for people who are the audience of this app: busy, advanced, and quick to leave a step that
repeats itself.

**Not done.** Letting someone study a first round before signing in would shorten the way most. It needs a decision on
accounts that live only on the phone, and on the rule that progress is the learner's alone, so it is left to the owner.

**Tests.** The Safari journeys in `first-open.spec.ts` now go from the welcome to Sign in in one tap; the 320 pt check of
the warning, its accessibility check and its render (38) went with it. `toSignIn` in `tests/support/fluent.ts` taps once.
