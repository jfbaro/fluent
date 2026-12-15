# 0133 The admin asks before what it cannot take back, and says what it knows

**Status.** Accepted. Recorded on 15 December 2026. Amends [0062](0062-the-admin-looks-like-fluent.md) and
[0078](0078-the-admin-lines-up-and-says-failures-in-words.md). Found by the design audit of 15 December 2026 (D01 to
D10).

**Context.** The audit walked the admin on a phone and a computer. Several actions with lasting effects took one tap:
Make admin handed over every account, sign-in codes and releases; Accept and Reject sat side by side and could not be
undone; an empty daily cap field was saved as 0, which stops every code to a new address. A request the server never
answered was reported as "You are offline" even with the browser online, so an admin could repeat a change that had
already been made. Back left the admin instead of going to the section before. On a phone each day of the usage chart
was a 7 px button, thirty keyboard stops in a month. Health put a release's problems after columns of counts.

**Decision.**

- **Asks first.** Make admin, Make learner and inviting someone as an administrator ask with the full address, the
  role now and what an administrator can do. Accept and Reject ask with the expression and what follows; Accept says
  the card joins the catalog only through a release. Both buttons are off while a decision is on its way.
- **The daily cap needs a number.** An empty field says "Enter a daily cap." and sends nothing. A cap of 0 asks first.
- **No answer is not "offline".** When no answer comes back, a read says the server did not answer (or that the
  device is offline, when it is) and the screen offers Reload. A change says "We could not confirm the change. Reload
  to check it before trying again." Requests that are safe to repeat, such as asking for a sign-in code, are marked so
  in `api()` and read as plain no answer. A refusal in words (4xx) needs no Reload button.
- **Each section has its place in history.** A tab press adds a history entry, Back and Forward open the section they
  name, the browser tab says the section ("People · Fluent Admin") and focus moves to the section's title.
- **The daily chart is one control.** The plot is one slider: a pointer or finger anywhere picks the nearest day,
  arrows, Page Up/Down, Home and End move between days, and the table stays the way to read every number.
- **Smaller fixes.** Health shows crashes, unfinished launches, errors and saves before phones, launches and timing.
  A catalog search that leaves out the open card closes it. Republish is named with its generation. People says that
  admins cannot see learners' study history or private notes.

**Consequences.** Granting access and deciding on submissions take one more tap. Filters such as Usage's period are
not kept when a section is left and opened again; that can come later if it is missed. Regressions R141 to R144 keep
the empty cap, the role question, the closing search and the unanswered request so.
