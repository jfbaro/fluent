# 0291 Let visible Library rows follow one another

Accepted on 18 December 2026. Refines [0103](0103-library-rows-show-whole-names-and-meanings.md).

In [Full on 503a201d](https://github.com/jfbaro/fluent/actions/runs/50405167075/job/155518186959),
Safari drew the second title over the end of the first meaning. Before the
first measurements, the list placed every row 140 pt after the previous
one. At 320 pt the first row needed about 27 more points in our local test.
The same problem can occur when text grows or a font arrives.

Keep drawing only the nearby rows. Reserve the estimated space above them
once, at the start of the list. Let the browser stack the visible rows by
their actual height. Keep the height cache, scroll position and total list
height for navigation. R291 measures the first layout before the observer
can update the estimates. R105 still checks scrolling and returning.
