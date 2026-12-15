# 0060 Words stay whole

**Status.** Accepted. Recorded on 13 December 2026. Extends [0048](0048-text-fits-instead-of-being-cut.md). Amended by
[0138](0138-every-word-whole-every-choice-by-keyboard.md): a word of the interface no longer breaks inside even when it is wider than its place; the text moves to a
line of its own.

**Context.** On an iPhone the owner saw the study card split expressions with added hyphens: "give some- / one a
heads-up", "you're com- / ing from", "I beg to dif- / fer", "to play dev- / il's advocate". Decision 0048 had already
stopped this on an expression's own page and in the pronunciation preview, but the study card and Listen still set
the expression with `hyphens: auto`. The owner's rule: never break inside a word. A word that does not fit moves
whole to the next line. Only a word that is alone on its line and still does not fit may break, and text should get
smaller before that.

**Decision.**

- One rule for all text, in the learner and the admin, in every language (`packages/shared/src/line-breaks.css`):
  lines break between words or after a hyphen the text already has, and no hyphen is ever added. Only a word wider
  than a whole line breaks inside, so it never runs off the screen (`overflow-wrap: break-word`).
- No text sets `hyphens: auto`. No text sets `overflow-wrap: anywhere` either: it lets a box in a row or grid shrink
  until its words split.
- An expression set large (study card, Listen, its own page) is one component, `ExpressionTitle.svelte`. A word too
  long for the line makes the whole expression smaller, down to 65%, and only past that does the word break.
- A real hyphen in the text is still a place to break ("stress- / test").

**Consequences.** A long word such as "unprecedented" can make an expression on the card a little smaller on a small
phone. Browser tests check every screen at 320 pt and with 130% text in all four languages, and fail on a word
broken although it fits on a line, or on text allowed to add hyphens; R61 checks the study card with the
expressions the owner saw split.
