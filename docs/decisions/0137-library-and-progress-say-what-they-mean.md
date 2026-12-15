# 0137 Library and Progress say what they mean, and a personal expression can be changed

**Status.** Accepted. Recorded on 15 December 2026. Amends [0082](0082-new-cards-at-the-learners-level.md) (no floor
of basic cards), [0013](0013-support-the-creator.md) (the Support note's words) and
[0117](0117-keep-private-starts-off.md) (a saved expression can be changed). Found by the design audit of 15
December 2026 (B01, B02, B05, B07, C06, J03, J08, P01, P02, P05). The owner chose the end of the basic floor and the
shorter Support note.

**Context.** Mine, empty, ended in a sentence with no way to add one. Typing "off the" in Add expression said
"Already in Fluent" over three different expressions, and said the same when the expression was really there, with
no word on what Save would then do. An expression saved without a meaning could not get one: its page asked for a
meaning and its menu offered only Hide and Delete. Every learner got at least 3% basic cards, such as "pallet",
although Fluent is for advanced speakers. Progress called the difficulty of new cards "Your level" and answered
"Very difficult", which reads as a verdict on the learner. Its first number looked like an exact count and stayed the
same when the period changed, with nothing to say that the period was about the activity below. A sliders icon at
its top opened Settings, which is a tab already. All done after a session ended said that signing in brings new
versions of Fluent, which come without a session since 0113. The Translation assistance note promised Translate on
"every card", and personal ones have none. The Support note took most of a small screen.

**Decision.**

- **Mine, empty, offers Add an expression**, the same way as the plus at the top.
- **Similar is not the same.** While a term is being typed, or is another one, Add expression lists "Similar
  expressions". Only a catalog card with the same words is "Already in Fluent", with its card and a line saying Save
  still keeps the learner's own version.
- **A personal expression can be changed.** Its page, when it has no meaning, has Add a meaning; its menu has Edit
  expression. Both open the same form with the words, meaning and private note as saved. Saving changes the record
  on the phone and queues it like any change, so the latest change wins on every phone (0115); a meaning added puts
  it in the plan, first, like a new one. Where it went does not change: a private one stays private; one still
  waiting to go to the editor goes with the new words; one already sent stays with the editor as it was sent, and
  the form says so.
- **Basic cards come new only to a learner whose level is basic.** The bell of 0082 stays, without its floor;
  above basic, basic is neither drawn nor used when another band runs out. The Library still lists every basic card,
  and cards already studied keep their reviews. Listen is unchanged.
- **Progress names what it shows.** "Estimated recall today", with the number, and a line under it: how many of the
  studied cards the learner would probably recall right now. Today, 7 days and 30 days sit under a heading,
  "Activity in the period", which the estimate is not part of. The row about new cards is "New card difficulty",
  "Adjusted by your first answer to each new card". Progress has no shortcut to Settings.
- **Signing in again is for the account and recordings**: "Sign in again to save it to your account and to download
  new recordings." New versions need no sign-in (0113).
- **Translation assistance says where it works**: on catalog cards, Translate switches languages and back. In
  Portuguese, Spanish and French, Your way says the translation shows under the example.
- **The Support note is short**: "I'm Jean, the creator of Fluent. Thanks for helping keep it free." Ko-fi, Pix and
  the open source line stay as they were.

**Consequences.** Regressions R152 (a half-typed term called already in Fluent) and R153 (a meaning that could not be
added later). A new usage counter, `expression.edited`. `NEW_CARD_RULES.basicFloor` is gone.
