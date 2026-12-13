# 0062 The admin looks like Fluent: one type scale, panels, rows and tables that line up

**Status.** Accepted. Gives the admin the learner's tokens and type ([0003](0003-mockups-are-the-visual-authority.md)
has no admin mockup); keeps everything the admin does from [0008](0008-sign-in-code-delivery.md),
[0011](0011-usage-statistics.md), [0014](0014-open-sign-up-and-abuse-protection.md),
[0039](0039-immutable-releases.md) and [0045](0045-sign-up-red-button.md).

**Context.** The owner opened the published admin and found it careless: labels, numbers and buttons on different
lines, sizes picked one by one, tables that ran off a phone, raw codes such as `pt-BR` and `browser tab` on screen.
It had grown as an 800 line screen file and a 400 line style sheet with their own sizes and buttons, while the learner app already had a
type scale, spacing, tokens and components that fit text without cutting it.

**Decision.**

- The admin uses the learner's tokens and type, one step denser for a desk: body text at the subhead size, a page
  title at the title size, panel titles at the row size, notes and table headings at the footnote and caption
  sizes. Day and Night come from the same tokens.
- One layout. A computer gets the sections in a column on the left with the signed-in address and Sign out at its
  foot; a phone gets a bar across the top whose sections scroll sideways, keep the open one in view, and fade at
  the edge. Each section is a page title, a one-line lead, then panels.
- Inside a panel, everything shares one left edge: rows and tables run to the panel's margins with hairlines
  between them. A fact has its label on the left and its value on the right; the label keeps at least half the
  row. Numbers in columns are right aligned in tabular figures. A table that is too wide for a phone scrolls inside
  its panel with the first column fixed, or moves its extra columns and its buttons under the first one.
- Buttons have one height (the tap size), one radius and one width per column, so a button lines up with the same
  button in the row above. The red Pause sign-ups button keeps its size from 0045.
- Facts on one line are joined by a middle dot that never starts a line, and a number keeps its unit on the same
  line. Language codes, reported values and timings are written in words ("Brazilian Portuguese", "Browser tab",
  "≤ 250 ms").
- Code both apps use lives once, in `packages/shared`: the base styles (`base.css`), text fitting (`fit-text.ts`),
  typographic punctuation and `joinMeta` (`typeset.ts`), language names (`languages.ts`), and the `Segmented` and
  `EmailAddress` components. `Segmented` gains a small size for a desk, which keeps 44 pt targets on touch screens.
- Every section fits a 320 pt phone with no label cut (a browser test checks each one). For that, Submissions filters
  by Waiting, Accepted and Rejected; the All filter is gone, since a withdrawn submission needs nothing from the
  editor.
- The admin is split by screen (`screens/`), shared parts (`components/`) and logic with tests (`lib/`), like the
  learner.

**Why.** Text that lines up and sizes that come from one scale are what make the learner feel made with care; the
admin should feel the same to the person who runs Fluent every day. Sharing the code means a fix to text fitting or
punctuation reaches both apps.

**Costs.** Moving shared code changes import paths in the learner, so pull requests open at the same time need a
merge. The admin downloads more: its styles go from 3.3 to 6.1 KB gzipped and its scripts from 35.4 to 39.4 KB, so
their budgets rise from 5 to 7 KB and from 40 to 44 KB. The admin is online only and never on a learner's path, and
the learner's own sizes do not change. A screen with no mockup is judged by the before and after screenshots in its
pull request.
