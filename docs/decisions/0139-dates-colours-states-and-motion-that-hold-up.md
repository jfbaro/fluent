# 0139 Charts that name their days, states that stay, a page for no connection with a way back, motion by opacity

**Status.** Accepted. Recorded on 15 December 2026. Amends [0104](0104-progress-charts-line-up.md) (the activity
chart names its days; Coming up has its own colour), [0112](0112-reminders-only-when-asked.md) (what Reminders says
when they cannot be on) and [0082](0082-new-cards-at-the-learners-level.md) (topic names and what a topic changes).
Found by the design audit of 15 December 2026 (P03, P04, J02, J06, C07, S09).

**Context.** The 30-day chart labelled its weeks 17, 24, 1, 8 and 15, so the month had to be worked out by counting
back, and the table for screen readers wrote its dates in the browser's language, with a time of day, whatever the
learner chose. The bars of the days to come were the chart colour at 45%: about 2:1 against the card in Day and 2.2:1
in Night, too faint to see a busy day at a glance outdoors. On Topics the last topic on looked greyed out and stuck,
with no word why; "General executive" named no situation, "Contracts & legal" mixed two kinds of thing, and the note
did not say that topics also choose Listen's list and never remove cards. On Reminders, a refused permission or a
failed save was a message that left after four seconds while the same choices stayed, and a screen with nothing to
choose (Fluent not yet on the iPhone's Home Screen, or no Web Push) was one grey line with no way on. The page the
service worker shows with no copy of Fluent and no connection (R85) was a light page, even on a dark phone, with one
sentence and nothing to tap, and an installed app has no address bar to reload from. Two animations broke the rule of
transform and opacity only (commandments): the plan ring animated its stroke, and switches animated their
background colour.

**Decision.**

1. Under "Reviews by day" Progress shows the days the chart covers, in the interface language ("Nov 16 – Dec 15",
   "16 – 22 de dez."), for 7 and 30 days; the weekly labels and the alignment of 0104 stay. The table for screen
   readers names days, or hours on Today, in the interface language, and its caption carries the same range.
2. Bars of the days to come have their own colour token, `--chart-ahead`: #7f8ada in Day (3.2:1 on the card) and
   #5b66a8 in Night (3.3:1). The heading and the line under it still say they are to come. The short mark of a day
   with nothing stays a quiet baseline: the table holds the zero.
3. Topics are "Business communication", "Supply chain & operations" and "Contracts and legal matters" (Comunicação
   empresarial, Contratos e questões jurídicas; Comunicación empresarial; Communication professionnelle, Contrats et
   questions juridiques). The last topic on says under its name "Turn on another topic before turning this one off."
   The note says that new cards and the rest of Listen's list after the missed expressions come from the topics on,
   and that turning one off removes no card already studied.
4. Reminders says what stops them and keeps saying it until a choice takes: notifications refused by the phone (also
   on a later visit, before any tap) or a choice that could not be saved, under the choices, in a live region. When
   there is nothing to choose, the screen shows one state with a bell: add Fluent to the Home Screen (with Show me) on
   an iPhone in the browser, this browser without reminders, or, in the installed app, this phone without them; and
   Go to Study. Reminders are still asked for only after the learner picks one (0112), and no path into the phone's
   settings is named, since it cannot be confirmed for every phone.
5. The page for no connection before the first setup has the app's Day and Night colours by the phone's look, stays
   clear of the notch and the Home indicator, says "Connect to the internet so Fluent can finish preparing your
   library." in the phone's language, and offers Try again, a link at least 44 pt high to the same address. It has no
   file to load and no script. The worker still shows it only when there is no copy to open, so a ready copy never
   waits on the network.
6. The plan ring draws a new value at once. What both values share stays solid; only the change fades, in as the
   ring grows, out as it shrinks (Undo), so Listen's countdown ring never blinks. A switch fades an accent layer over
   its track by opacity while the knob moves by transform. With Reduce Motion both change at once.

**Consequences.** The Progress, Topics and Reminders renders change. Regression tests R164 (contrast of the days to
come in Day and Night), R165 (a refused permission stays said, also on the next visit), R166 (the page for no
connection in Night, its 44 pt Try again opening Fluent once back online) and R167 (the range and the table in the
interface language). The R85 test reads the new sentences. A pull request that touches the service worker runs every
journey (0061). The refused case still needs a look on a real iPhone.
