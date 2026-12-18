# 0224 Fit the longest word before breaking it

Accepted on 18 December 2026. Amends 0159 and 0163.

At double type, “back-of-the-envelope” still broke at the old minimum size.
Use the shared word fitter for headings and reading text in both apps. Keep
the requested size when each word fits on its own line. Only an oversized
word needs a smaller line of text. Fit it to the available width after the
usual wrapping and sizing rules. Never change a stored string or an address.

Measure changed text and changes of type or available width. Ignore motion.
Exercise the same code with every term, meaning, example and translation,
plus the four sets of interface copy. The existing fallback remains for
arbitrary input such as a very long identifier.

This costs about 0.4 KB of compressed script in each app. With the Health
alert, keep launch under 135 KB, all learner scripts under 201.5 KB, learner
styles under 14.25 KB and Admin scripts under 69.5 KB.
