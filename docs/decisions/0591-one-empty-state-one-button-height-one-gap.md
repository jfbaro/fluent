# 0591 One empty state, one button height, one space under a label, one disclosure in Admin

Accepted on 23 December 2026, after the second design review of staging generation 40 (the first review's
follow-up). Amends [0542](0542-one-quiet-label-and-one-sheet-title.md) and [0543](0543-one-way-to-close-a-sheet.md).

**What was wrong.** Four things a careful eye sees on a phone, none of them a bug on its own:

- "Nothing here yet" was six designs: Progress, Listen, Reminders, Library (Mine), Library (no search result) and
  Invitations each had their own spacing, their own headline size (34 pt, 28 pt, none) and their own place for the
  action. On Progress and Listen the headline was larger than the screen's own title in the bar (24 pt).
- Buttons that sit one above the other were two heights: the filled one 60 pt and the quiet one 56 pt, with a 10 pt
  gap between icon and words on one and 12 pt on the other.
- The space under a label was 6 pt on a group of rows, 14 pt on a Study label, and between 16 and 22 pt on the
  paragraphs of Account and Downloads.
- In Admin, the browser's own triangle showed on the sections that open and close (Health's "Last cleanup"), next
  to the learner's chevron everywhere else.

**Decision.**

- One empty state (`.empty-state`): the round mark, a headline (`.empty-title`, 24 pt bold, the size of the bar's
  title and never larger), one note in 17 pt, and the action. The action is a link under the note when it stays on the
  same screen (Clear search, Add an expression) and a button at the foot when it goes to another tab (Go to Study).
  A screen with nothing to name, such as Reminders or Invitations, shows the mark and the note and no headline. Each
  screen keeps what it said and the action it offered; only the design is shared. The end of a round ("All done")
  and "Thank you" after a report keep their 34 pt: they are an arrival, not an empty list.
- One height for a button: `--button-height`, 60 pt, for the filled and the quiet kind, with a 10 pt gap between icon
  and words. The sheet's plain Cancel has the same height.
- One space under a label: `--label-gap`, 8 pt. It is under the group label, under a Study label and between a
  heading and its paragraph on Account and Downloads. This changes the 6 pt of 0542.
- In Admin every section that opens and closes shows the learner's chevron (0543) and never the browser's
  triangle. The Admin phone still opens on Invitations, as the owner decided on 16 December; the table's edge
  that fades is the sign that it scrolls, and stays.

**Why 8 and not 6.** The Settings screens already put 8 pt under every label (a rule from before 0542); the 6 pt of
0542 was only in its text and on the group label of the other screens. Eight keeps the label with its rows and is the
number most of the app already used, so the fewest screens move.

**Checked.** R592 to R595 measure each rule on the real screens (`tests/browser/typography.spec.ts`,
`tests/browser/admin-phone.spec.ts`, `tests/browser/home-screen.spec.ts`). The shared-type guard knows
`.empty-title` as a role of the bar's size and forbids a screen from setting its own. Admin's styles stay inside their
9,000 byte limit (8,991 bytes): the chevron is one drawn border, and the dead rules it made unnecessary are gone.
