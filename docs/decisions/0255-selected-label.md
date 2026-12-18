# 0255 Measure the selected label before a tap

Accepted on 18 December 2026. Extends [0048](0048-text-fits-instead-of-being-cut.md)
and [0190](0190-sheet-and-keyboard.md).

At 320 pt, choosing “100 years” cut the label short in Safari. The bolder
text needed 75 px in a 73 px space. WebKit ignored the width of the
hidden bold line when its line height was zero.

Give that line a one pixel line height. Its box still takes no vertical
space. The shared control can choose a size that fits both weights before
a tap. On a narrow screen the labels may start a little smaller. Keep
the same minimum, stacked layout and accessible name.
