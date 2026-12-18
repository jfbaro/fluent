# 0145 Settings groups its rows by subject, with one screen for each

**Current scope.** The fixed row count is superseded by the conditional invitation and sharing controls in
[0214](0214-member-invitations.md). Initials stay on this phone ([0152](0152-private-initials.md)).

**Status.** Accepted, 15 December 2026. The owner asked for a full rethink of Settings in the way iOS Settings is
built, and approved the drawings the same day. Changes the lists of [0003](0003-mockups-are-the-visual-authority.md)'s
Settings mockup and the places named in [0011](0011-usage-statistics.md), [0044](0044-share-fluent.md),
[0082](0082-new-cards-at-the-learners-level.md) and [0114](0114-progress-is-kept-in-the-learners-account.md)
(Settings › Advanced and Settings › Account & backup). Listen's part is [0144](0144-listen-shows-its-choices-on-first-use-only.md).

**Context.** Settings had 17 rows and two switches in one list, in groups that did not match their contents. The
Study group held new cards, topics, two switches, the swipe guide, Listen and Advanced. Advanced mixed four subjects:
the review schedule, downloads on mobile data, usage statistics and the version. Appearance and the interface
language were two screens for one idea. The owner wants a quiet, Apple-like structure for advanced learners who are
executives: few rows, one pattern, the detail one tap away.

**Decision.**

- **An account card first.** It shows the signed-in address and one line: progress saved to the account, not saved
  yet, automatic saving off, or could not be saved. It opens Account & data.
- **Three groups, eleven rows, no switch.** **Learning**: Study, Explanations, Pronunciation, Listen. **This
  phone**: Appearance & language, Reminders, Offline downloads, Add to Home Screen (in a browser tab only). **About**:
  Report an issue, Share Fluent, About Fluent. Every row opens a screen; the quiet footer (Support Fluent, open
  source) stays. A row shows what is chosen where that is short.
- **Study** holds three parts: Each day (new cards per day, Topics), Swiping (confirm before hiding, show what each
  swipe did, Swipe guide) and Review schedule (desired retention, maximum interval, as the segmented controls they
  were in Advanced). It is the one place that shapes how the learner studies.
- **Appearance & language** is one screen of two lists (appearance; interface language). Both old paths
  (`/settings/appearance`, `/settings/interface`) open it.
- **Account & data** holds everything that leaves the phone: progress saved to the account, the backup file, usage
  statistics (moved from Advanced) and sign out. Offline downloads gains "Download on mobile data" (moved from
  Advanced). **About Fluent** holds the version, Check for updates and storage protection. Advanced is gone.
- **Nothing else changes.** No setting is renamed in storage, none is removed, and no data moves. Only the screens
  and their names change. `/settings/advanced` no longer exists.

**Where the build differs from the drawing.** Appearance is a list of three rows with a tick, like the languages
below it, so the existing screen's code is reused, not a new segmented control. The review schedule's two controls
sit on the Study screen under their own names, not behind a row. About Fluent has no "Source code" row: the footer
already links to it.

**Consequences.** The Settings mockup (36) is redrawn. Tests that opened Advanced or looked for a switch on
Settings now go to the screen of its subject. Account & backup is now Account & data in all four languages.
A setting added later goes into the screen of its subject, not into the top list.

**Size.** About and Study load when opened, like Topics, so the launch scripts stay at 126.6 KB. All learner scripts
rise to 185.1 KB and styles to 11.8 KB, so those two budgets go to 185.5 KB and 11.9 KB (with main's Listen and swipe changes in).
