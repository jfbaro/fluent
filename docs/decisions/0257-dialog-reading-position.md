# 0257 Hold the reading position in an open dialog

Accepted on 18 December 2026. Extends 0227.

An ordinary paragraph can lose a line while Fluent checks how a word fits.
Without help from the browser, that brief change moves Copy ID out of view
even when the final line breaks stay the same. Hold the height of each
paragraph and heading in an open dialog during measurement. Release the
heights together. Keep the existing narrower rule elsewhere so long lists
cost no extra layout work. Leave the reader’s scroll position alone.
