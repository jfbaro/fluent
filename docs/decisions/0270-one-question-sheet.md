# 0270 One sheet for every question

**Accepted, 18 December 2026.** Jean saw the Hide card question on his iPhone and found it far from the rest of the
app. He was right. Eight sheets asked a question before acting (Hide card, Share with the editor, Discard, Delete,
Sign out, Restore, Cancel invitation and the browser warning), and each had its own markup and CSS: titles of 24 and
34 pt, a web checkbox among the app's switches, Discard and Delete as loose words at the left, buttons of different
heights, a Cancel that floated in empty space.

They now use one component, `ConfirmSheet`, on top of the shared `Sheet`:

- The title is a question, so it uses the section-heading size, balanced so a long expression name wraps evenly. The
  explanation under it uses the description size and the secondary ink. Both read from the left, like the other sheets.
- "Don't ask me again" is a switch row, like every other on-or-off choice (it replaces the checkbox of 0070 and 0184).
- The answers are full-width buttons in one column, with the same gap. The safe answer is the filled button. When the
  action destroys something (Discard, Delete, Cancel invitation) the safe answer is filled and first, and the
  destructive one follows in red on the quiet button. A sheet may offer one more way on (Keep private) and Cancel.
- Callers pass labels and handlers and write no CSS. A new question uses `ConfirmSheet`; a sheet that only informs, or
  lists choices, keeps `Sheet`.

The dialog's accessible name is now its title (for example "Delete “ballpark figure”?"), which says more to a screen
reader than the old button name. The Hide card sheet keeps its answer buttons, so every key and swipe still works.
Strings are unchanged in all four languages. Regression test R280 reads the title and text size, the switch and the
button widths of five of these sheets.
