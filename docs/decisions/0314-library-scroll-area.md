# 0314 Keep Library filters and results within reach at large text sizes

Accepted on 19 December 2026. Extends 0103, 0181 and 0291. Refines the Library in 0003.

At 320 pt with triple text the fixed search and filters took more
than the whole Library. Even the first result could not be reached.
Keep the controls in place while they use at most half the available
height. Otherwise let the whole surface scroll. Keep the same field,
focus, query and filter. Count the controls above the first row only
when they scroll with it. Tapping Library again returns to the start.

The Library title already says where the learner is searching. Call
the field “Search”. Three lines of placeholder text in French pushed
the last filter below the fold. Keep all three choices visible together.

A fast scroll exposed a second problem in WebKit. Measuring a row
could add another row to measure at the same depth in the same
frame. Record the actual heights and correct the reading position
immediately. Draw any new range of rows on the next frame (0173).
Keep the browser stacking the visible rows as in 0291. There is no
second scrolling area and no layout read on each scroll event.
