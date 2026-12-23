# 0544 The tab bar is a pill that floats above the home indicator

Accepted on 23 December 2026, with 0542 and 0543. Amends [0084](0084-tabs-at-the-bottom.md).

**What was wrong.** The tab bar was a flat strip of the page colour docked to the bottom edge, which is how iOS 15
looked. Next to the rounded white surfaces it had no shape of its own, and the current tab was told apart by colour and
a filled icon only.

**Decision.**

- The bar is a pill as wide as the screens' surfaces (8 pt from each side), 52 pt high, in the surface colour with the
  surfaces' shadow in Day and none in Night, floating `--tabbar-lift` above the bottom edge. The lift is the home
  indicator's safe area less 18 pt (16 pt on an iPhone with a home indicator). Without one it is 8 pt on a screen
  720 pt tall or more and shrinks with the height down to none at 560 pt (4 pt on a 640 pt Android, 5 pt on an iPhone
  in a Safari tab), because on a short screen the card needs the room: at 320 x 568 with the page zoomed to 130%, the
  8 pt left only one line of the meaning in sight (R145).
- The current tab sits in a soft pill (the accent's pale colour) as well as in the accent colour and the filled icon.
  The icons, names, 44 pt targets, the fit of long names and the tap on the current tab (back to its first screen,
  then to the top) are unchanged.
- The band the screens leave for the bar is `--tabbar + --tabbar-lift` (`--below`, in the layers of `App.svelte`): 60 pt
  on a tall phone without a home indicator (8 pt more than before) and 66 pt on an iPhone with a home indicator (20 pt less than the 86 pt it
  took). Nothing scrolls under the bar, so no card or row is ever hidden by it (R349).

**Not done.** Liquid Glass's blur. The bar has nothing behind it to blur, because the screens end above it, and a
backdrop filter costs a frame on every scroll for no visible gain. If the screens ever run under the bar, this is the
place to add it.

**Cost.** Mockups 32 to 36 show the old bar. This decision wins where they differ; new renders are made on the
owner's Mac (0421).
