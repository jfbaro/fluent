# Study on a short iPhone screen

WebKit at 393 by 663 points, with the space for Safari’s bars excluded.
The left image in each pair is `94d1c7ac`. The right is the change in this
pull request. Both use the same local plan and work offline.

## Pull down

With all words and Play visible, nine points of empty space used to
scroll. Now the card moves and offers Hide card. The type and Play keep
their original positions at rest. R412 checks the same expression.

![Day, pulling down before and after](light-down.png)
![Night, pulling down before and after](dark-down.png)

## Release

The same slide is paused at 55% of its duration after the local write.
The next expression is already visible under the departing one. R411
checks that only one set of controls reaches the accessibility tree.

![Day, release before and after](light-release.png)
![Night, release before and after](dark-release.png)

## Timing

`npm run test:perf`, 20 December 2026. Playwright 1.66.0 on macOS 15.7.3,
390 by 844 points. Three mouse drags per engine, measured from release to
the next card at rest. The same runner measured [before](before) and
[after](after). The JSON files include every interaction.

| Engine | Before (ms) | After (ms) | Longest callback gap during the three drags and releases |
| --- | --- | --- | --- |
| Chromium 160.0.8195.19, CPU slowed 4× | 446, 442, 436 | 278, 263, 262 | 33.3 to 16.8 ms |
| WebKit 27.2 | 424, 412, 415 | 264, 247, 246 | 26 to 21 ms |

Keeping the edge in its own stacking context removed one layout at the
start of each drag. The final drag counts match the baseline (0, 1, 1).
The overlap costs two more layouts per release in Chromium (5 to 7).
The median wait fell about 40% in each engine.

These are main-thread intervals on a Mac. The phone still has to show
the result. Check an installed iPhone and Android, then their browser tabs.
Try a slow drag, a quick reversal, a long answer, Undo and Reduce Motion.
Repeat with VoiceOver or TalkBack. Use a presentation trace or high-speed
video to measure actual frames at the active refresh rate.
