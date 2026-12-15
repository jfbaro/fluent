# 0135 Listen names where it stopped, says what a change of order did, and waits for the connection

**Status.** Accepted. Recorded on 15 December 2026. Amends [0050](0050-listen-on-the-phone.md) (the locked screen's
wording) and [0099](0099-listen-plays-missed-expressions-then-the-whole-catalog.md) (what Shuffle says, the saved
place). Found by the design audit of 15 December 2026 (O01 to O06).

**Context.** On a 320 pt phone at 130% text, Play my list ran 26 pt past the screen's edge and Previous and Next were
cut at both sides: the foot's one column took the width of the button's words, so they never had to fit, and the
player kept three buttons and two gaps of 36 pt whatever the width. In the player's options sheet, "Mais difíceis
antes" and "Más difíciles antes" ended in an ellipsis: the choices were sized while the sheet was closed and had no
width. "Expressões erradas" and "Expresiones falladas" read as if the English were wrong. Shuffle lit up and said
nothing, although it changes only the missed expressions and only from the next one. A paused pass showed "Paused at
expression 2 of 12" without the expression. With no connection and nothing on the phone yet, the only main button was
Try again, which could only fail again.

**Decision.**

- **Buttons fit the screen.** The foot under a screen's text is one column no wider than the screen, so a button's
  words get smaller and then take two lines (0048, 0058). Previous, Play and Next keep 36 pt gaps where there is room;
  on a narrow screen the gaps close first, then Previous and Next narrow to a finger's width (44 pt), Play staying in
  the middle.
- **A sheet sizes its text when it opens.** Text that fits itself is measured again inside a sheet as it opens.
- **Missed expressions are named for what the learner does with them**: "Para rever", "Para repasar" and "À revoir"
  (English keeps "Missed expressions"). Portuguese says "Mais difíceis". The locked screen starts with the rule:
  "Your list is ready once you choose "Missed it" on 5 different expressions", then what Listen does.
- **Shuffle says what it did.** Its name is "Shuffle missed expressions". Under the expression, until the next one
  starts, a line says "New order from the next expression", or that the order could not change and the current one
  plays on, or, when one missed expression or none is left after the one playing, that there is nothing to shuffle.
- **A paused pass names the expression**: "Paused on "fair and square"", with "Expression 2 of 12" below. While the
  list plays, the player's Back is named "Pause and go back".
- **No connection, no Try again.** When the list cannot get ready because the phone is offline, Listen says that it
  needs the internet and checks again by itself, and that starting the list before leaving downloads what comes next.
  Go to Study is the only button. Back online, Listen gets the list ready on its own and plays nothing until Play.
  Recordings that are not published yet keep their own message (0099).

**Not done.** The audit also suggested a button to Offline downloads from the offline screen. Full library does not
hold Listen's recordings (0051), so it would not help; the screen says what does instead.

**Consequences.** Regressions R147 and R148 keep the sheet's choices whole and Listen inside a 320 pt screen at 130%
text.
