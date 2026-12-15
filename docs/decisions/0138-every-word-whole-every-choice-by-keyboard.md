# 0138 Every word whole at 320 pt with larger text, sheets that close as they promise, choices by keyboard

**Status.** Accepted. Recorded on 15 December 2026. Amends [0048](0048-text-fits-instead-of-being-cut.md) (a text
that still does not fit gets a line of its own), [0060](0060-words-stay-whole.md) (no word of the interface breaks
inside), [0084](0084-tabs-at-the-bottom.md) (tab widths), [0024](0024-home-screen-and-reminders.md) (the computer
note is a modal dialog) and [0079](0079-a-welcome-your-way-and-a-guided-first-card.md) (the welcome on a very short
screen). Found by the design audit of 15 December 2026 (A01, A10, S01 to S07).

**Context.** On a 320 pt phone with the browser's zoom at 130%, the title of Add expression shrank to 65% between
Cancelar and Salvar and still showed "Nova e…". The admin's Submissions filter split "Accepted" and "Rejected" over two
lines, and the Pronunciation heading split "automaticamente". In Portuguese the tab names Biblioteca and Progresso
touched. Sheets had a handle that did nothing when dragged, and some (the menus, Support, Listen's options and list)
had no button to leave by. A Portuguese interface marked English meanings as Portuguese in the Library, an
expression's page and the pronunciation preview, so a screen reader could read them with the wrong voice. A top bar
with no title still made an empty main heading. Groups of choices announced radio buttons but did not answer the
arrow keys, and every option was a Tab stop. On a computer, Tab went past the "made for phones" note to the card
behind it. On the welcome at 320 pt with 130% text, the Add to Home Screen foot covered the card's sound and tap hint.

**Decision.**

1. Text that fits itself (0048) never counts a word split over two lines as fitting: while it is measured, words may
   not break. A top bar title that still does not fit between its actions moves under them, on a line of its own at
   full size, lined up with the screen's text; the actions keep their place. A segmented control whose labels still
   do not fit stands its options one under another. Only a word wider than a whole line may still break (0060).
2. Pronunciation's heading is "Áudio automático" and "Audio automático".
3. Tabs share the width equally while every name fits its share; a longer name widens its own tab, 6 px always part
   two names, and only when all of them together are too wide do the names get up to a tenth smaller.
4. A sheet's handle row drags the sheet down: it follows the finger (transform only), and let go past a quarter of
   its height (at most 160 px) or with a flick it closes, otherwise it settles back. With Reduce Motion it stays still
   and a clear pull closes it. Sheets with no button of their own to leave by show a round Close button, 44 pt to
   touch, in their top corner. Escape, Back and a tap on the dim still close every sheet.
5. English text is marked English wherever it shows beside another interface language, from the same resolution as
   the study card (`meaningOf`); the status of a personal expression stays in the interface language.
6. A top bar with no title has no heading.
7. Every group of radio buttons is one Tab stop (the chosen option) and the arrow keys, Home and End move through it,
   choosing as they go, as native radio buttons do (`radioGroup` in `@fluent/shared`). Reminders, whose choice asks the
   browser for permission, only moves the focus; Space or Enter chooses.
8. The computer note is a native modal dialog: the page behind is inert, its button has the focus, and Escape
   continues as the button does.
9. On a screen under 600 px tall (CSS pixels), the welcome's bar is lower, the tap hint sits under the sound, and the
   sentence on why to add Fluent moves from the foot into the reading after the card. The two ways on stay in the
   foot, in sight (R83).

**Consequences.** Learner launch scripts 129.5 to 130.5 KB, learner scripts 189 to 190.5 KB, learner styles 11.9 to
12.3 KB and admin scripts 50 to 51 KB (gzipped). The swipe guide's choices get the arrow keys when its rework (0130)
is in `main`. Regression tests R154 to R160 and R163.
