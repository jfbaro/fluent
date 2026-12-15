# 0144 Listen shows its choices on first use only

**Status.** Accepted, 15 December 2026. The owner asked for this and approved the drawings on the same day. Changes
the screen of [0050](0050-listen-on-the-phone.md), [0071](0071-listen-plays-one-long-playlist.md) and
[0099](0099-listen-plays-missed-expressions-then-the-whole-catalog.md): its four choices (time to think, playback
speed, guidance, order of missed expressions) no longer stay on Listen's first screen.

**Context.** Listen's first screen showed the four choices every time. For someone who comes back to a pass in
progress, which is most visits, the choices are noise: what they want is to continue. The owner found the screen
unconvincing for a returning learner, and asked that the choices show the first time, and afterwards that the
learner see only Continue, Start from the beginning and a way to the listening settings, which would live in
Settings.

**Decision.**

- **First use.** Until a pass has played (the `listenStarted` setting, which Listen already sets when sound starts),
  the screen is as before: the summary, one line on what it plays, the four choices and Play my list. A line under
  the note says the choices can be changed later in Settings › Listen.
- **After that.** The screen shows the summary (number of expressions, length, how many missed expressions play
  first), where the pass stopped with a slim bar, and Continue and Start from the beginning. The four choices and the
  line on what the pass plays are gone. A slider icon at the right of the top bar, named Listening settings, opens
  Settings › Listen.
- **One home for the choices.** They live in Settings › Listen and in the player's options, which are unchanged.
  Settings › Listen now tells a pass in progress about a change at once, as the player's options do (a new speed
  applies in the middle of an expression, R104).
- **Not changed.** What a pass plays, its order, its saved place and its recordings. No data moves; the setting
  `listenStarted` is the same.

**Why an icon and not a row of text.** A text row under the buttons was drawn first. On a 320 pt phone it fell
below the fold and the learner had to scroll to find it. The top bar is always on screen and costs no space.

**Consequences.** A learner who had Listen before this change has `listenStarted` on, so they see the short screen
at once. The browser tests that changed a choice on the returning screen now do it in Settings › Listen.

**Amended the same day: the player's buttons.** In the player, Speed and Time to think each opened one sheet with every
Listen choice. On a phone that sheet filled the screen, left no backdrop to tap and had no button, so the owner could
not close it (R169). Each of the two buttons now opens only its own choice, with a Close button; Replay instructions
sits with Time to think. Guidance and the order of the missed expressions are changed in Settings › Listen only.

**Size.** With main's changes the learner scripts reach 182.5 KB gzipped, so that budget goes from 182.5 to 183 KB.
