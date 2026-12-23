# 0586 A change to the frame or a shared style runs every journey

**Accepted** on 23 December 2026. Amends [0511](0511-journeys-of-the-area.md).

**Context.** The new look ([0544](0544-the-tab-bar-floats.md)) changed the tab bar and the shared styles. Its pull
request ran 24 of the 30 files of journeys, and not the ones of Progress and Listen, whose screens stand on that same
bar. Full then failed on a Progress test in Safari that depended on the bar's height, and the version waited for a
correction and a second Full. A change to `base.css` alone would have run only 4 files.

**Decision.** `areas.json` has an area named `frame`, with every journey. It holds what every screen stands on: the
page itself (`index.html`, `App.svelte`), the tab bar, the top bar, the sheets, the short messages (`Toast.svelte`), the
learner's styles, and the shared tokens, base styles, line breaks and fonts. The update rehearsal stays out: none of
these change how a phone updates.

**What it costs.** Since 19 December, 42 of 156 changes to `main` touched one of these files. The look's pull request
took 18 minutes of journeys side by side. By the minutes in `areas.json`, every journey would have taken about 22. A
change to one shared style waits longest: about 22 minutes instead of about 10. A failed Full costs more than an hour. A part that only some
screens use, such as a chart or the audio row, still runs only the journeys of those screens, and Full still runs
once for each batch.

A unit test names each of these files, so none of them can go back to a smaller set by accident.
