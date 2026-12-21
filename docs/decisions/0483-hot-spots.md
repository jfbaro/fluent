# 0483 Hot spots: moves between screens, taps on named controls, where the app is put away

Accepted on 21 December 2026. Amends [0011](0011-usage-statistics.md) (counter names) and builds on
[0481](0481-fault-reports.md) (the last actions of a fault report). Keeps [0114](0114-progress-is-kept-in-the-learners-account.md):
no card, rating, text or note.

**Context.** The owner asked to see what learners do in the app, the hot spots, and where they give up. Usage
already counted each screen opened (`screen.<route>`) and many actions by name, but not how people move from screen
to screen, which controls they press, or where they leave. Section 11.2 of [scale.md](../operations/scale.md)
proposed counting these in the daily summary instead of sending events.

**Decision.** Three families of counters join the daily usage summary on the phone:

- `path.<from>.<to>`: a move from one screen to the next, by route name. Opening Listen counts as a move to `listen`,
  and leaving it as a move from `listen`; inside Listen nothing else is counted, as before (0064).
- `tap.<screen>.<control>`: a tap on a control that carries `data-usage="<control>"`, on the screen open then. The
  name is fixed in the code, never the control's text or the card it belongs to. The first set: the tabs, a sheet's
  close button, Play, Study's plan, More actions, turn, the four rating buttons, the end-of-plan buttons and the card
  menu, and Library's add, clear search and expression rows, and the expression's More actions, hide, edit and delete.
- `exit.<screen>`: the app put away (another app, the Home Screen, the phone locked) while this screen was open.

A day keeps at most 64 different hot spots (`HOT_SPOTS_PER_DAY`); more of one already kept only add to its count.
`addCount` and `sanitizeDay` both apply it, so a phone never builds a day the Worker would refuse, and the Worker
keeps the first 64 of a day sent by anything else. The most distinct counters a day may hold goes from 256 to 320 so
the defined counters, every screen and 64 hot spots always fit.

Admin › Usage shows a Hot spots panel: the 10 most counted moves, the 10 most counted taps and the 8 screens where
the app was put away most, for the period chosen, from the same daily totals as every other counter (0236, 0237).
Because these are counters, fault reports list them among the last 20 actions (0481) with no further change.

**Cost.** No new request, table, migration or index: the names ride in the daily summary uploaded once a day (0480).
A phone adds about 15 to 40 names a day, at most 64, about 1 to 2 KB uncompressed in its day row. Daily totals and
admin counts sum them like the others; at 1 million daily learners the names in a day's totals stay bounded by the
screens and controls of the app, not by learners.

**Not chosen.** Tap positions (x and y): they differ with every phone size, take more room, and can tell what was
on the screen. Sending every action as it happens: one request per action instead of one a day, for numbers that
are read a day at a time. Counting every button by its label: labels change with the language and could carry the
learner's words.

**Budgets.** The hot spot names and the 64 cap sit in the shared usage module, which the service worker also
loads to check its stored days; it stays within its 12.15 KB. Learner scripts go from 213.25 to 213.5 KB and admin
scripts, with the panel, the family notes and labels in four languages, stay within their 77 KB (about 72.8 KB used).
Launch stays within its 123 KB.

**Consequences.** A control that should appear among the taps gets a `data-usage` name in kebab case, unique on its
screen. The privacy page says which screens are opened, in what order, and which buttons are tapped.
