# 0142 The admin is set for a desk, not a phone

**Status.** Accepted. Recorded on 15 December 2026. Builds on [0062](0062-the-admin-looks-like-fluent.md) and
[0078](0078-the-admin-lines-up-and-says-failures-in-words.md).

**Context.** The owner found the admin on a computer "misaligned, unrefined and poor", especially the type and the
menu. Measured, the cause was one thing: the admin used the learner's phone sizes at every width. A computer showed
17 px body text, 20 px row text, 34 px titles, 44 px controls, 28 px corners and a 56 px red button. Each screen was
tidy, but the whole looked like a phone app stretched over a desk.

**Decision.**

- A phone and a tablet (under 1024 px, where the sections are tabs across the top) keep the learner's sizes and
  44 pt targets. Nothing changes there.
- From 1024 px, where the sections sit in a column on the left, `apps/admin/src/styles/admin.css` sets the same
  tokens one step down, as a Mac app does: body 14 px, row and panel titles 16 px, notes 13 px, smallest text 12 px,
  page title 28 px, controls 36 px, panel corners 16 px, control and field corners 10 px, rows 44 px, the one big
  button 40 px.
- Nothing else needs a desk variant. Every role in `admin.css` and every shared component (`Segmented`) reads those
  tokens. `Segmented` gained `--seg-radius` and `--seg-thumb-radius`, with its old values as the defaults, so the
  learner looks as before.
- The row height, big button height and badge height are tokens too (`--row-height`, `--button-big`,
  `--badge-height`), not numbers inside rules.
- The admin styles budget goes from 7 KB to 7.5 KB gzipped for the desk block.

**Why not a new type scale.** The learner's tokens are measured from its mockups and the admin has always shared
them ([0062](0062-the-admin-looks-like-fluent.md)). Changing the values at one breakpoint keeps one scale, one set of roles and
the letter spacing rule (spacing comes from a role's token), where a second scale would have been a second set
of names to keep in step.

**Not covered.** The admin stays in English ([0036](0036-four-interface-languages.md)) and Google-only. Tables, the
privilege-grant confirmation and the daily-limit input belong to the design audit and are not touched here.
