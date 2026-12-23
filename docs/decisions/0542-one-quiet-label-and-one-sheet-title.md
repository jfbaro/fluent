# 0542 One quiet label over a group of rows, and one title for every sheet

Accepted on 23 December 2026, after a first-time review ("would an Apple designer call this consistent and refined?")
and the owner's answer to fix it. Amends [0313](0313-one-type-scale.md) and [0270](0270-one-question-sheet.md).

**What was wrong.** A screen's title in the bar and the heading over a group of rows ("Learning", "This phone") were
both 24 pt and nearly as heavy, so on Settings the headings competed with the title and with the rows under them.
Sheets had three title sizes: 34 pt bold on information sheets, 24 pt semibold on the sheets that ask a question, and
none on the menu.

**Decision.**

- The label over a group of rows (`.group-title`) is 17 pt semibold in the secondary ink, with 28 pt above it and 6 pt
  below. It names the group and steps back; the rows are the content.
- The title of a sheet (`.sheet-title`) is 28 pt bold on every sheet, those that ask a question included (the
  ConfirmSheet now uses it). The headline of a list with nothing in it, such as "No hidden cards" in Library, uses the
  same role.
- Unchanged: the bar's title (24 pt bold), a screen's own large title and a state's title (34 pt and up), rows (20 pt),
  notes (17 pt). Row text stays at 20 pt: Fluent is read at arm's length, in a hurry, by people who read English
  well, and 0313 chose these sizes for that. This decision moves only the things above the rows.
- Downloads and Progress keep their own layout; their titles take the new label. A heading that is really the first
  line of a block of content (the big figure on Progress, the empty states of Listen and Progress) keeps its role.

**Checked.** The shared-type guard (`tools/quality/typography.test.mjs`) allows only sizes and line heights of the
scale, so the roles map to `subhead` and `heading` in `tests/support/typography.ts`. A smaller label and a smaller
sheet title only ever need less room, so no language or text size can overflow where it did not before.

**Cost.** The mockups of Settings, Pronunciation, Offline downloads, Account, Progress and the sheets (07, 11 to 15, 25)
show the larger labels. Where they differ, this decision wins, as 0327 and 0337 did for their screens. New renders are
made on the owner's Mac (0421).

**Amended on 23 December 2026, after the second review.** This decision said notes are 17 pt, but two screens and
two sheets still had them at 20 pt: Account and Passkeys (`.prose`), and the Today's plan and profile picture sheets
(`.sheet-body`), next to Downloads, Appearance, Hide card, Sign out and Support at 17 pt. A note is now 17 pt
everywhere, as a `.caption` on a screen and a `.sheet-body` in a sheet (they share one rule). `.prose` is gone, and
the Support sheet no longer sets its own size. Rows and the reading text of a card stay at 20 pt. The shared-type
guard now protects `.sheet-body` as it does `.caption`, and R591 measures a note on two screens and three sheets.

**Amended again on 23 December 2026 by [0591](0591-one-empty-state-one-button-height-one-gap.md).** The space under a
label is 8 pt (`--label-gap`), not 6. The headline of a list with nothing in it is the bar's 24 pt (`.empty-title`),
not the sheet's 28 pt: it is never larger than the title of its own screen.
