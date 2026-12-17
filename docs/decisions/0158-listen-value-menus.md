# 0158 Listen keeps the choices beside the control

Accepted on 16 December 2026. Amends [0144](0144-listen-shows-its-choices-on-first-use-only.md).

Choosing one of three values should leave the expression in view. Each button opens a small menu just above
it, with the current value checked and focused. There is no animation or dimming. The menu can scroll at large
text sizes. Each row is at least 44 pt high. Arrow keys move between rows. A choice, Close, Escape or a tap
outside returns focus to the control. Replay instructions stays with Time to think.

A speed change takes effect at once. A new wait applies from the next expression, so its reminder stays in the
player after the menu closes. The first screen and Settings keep their full choices.

The native dialog handles focus containment without a new dependency. The menu, keyboard handling and styling
bring compressed learner scripts to 188.6 KB and styles to 12.5 KB. Together with the other Listen
changes this measures 128.9 KB at launch, 189.4 KB for scripts and 12.51 KB for styles. Allow 129,
190 and 12.6 KB respectively.
