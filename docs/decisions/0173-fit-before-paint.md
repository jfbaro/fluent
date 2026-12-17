# 0173 Fit text before the next paint

**Accepted.** Extends 0163. A change to the page's type scale could leave the old
fit on a larger label for a frame. When the root style changes, fit all labels
together as soon as the browser reports the change. Keep ordinary resize work
on the next frame to avoid a resize loop. Swipes do not change the root style.

Check the first fit before paint. For the screen survey, wait for fonts and
transitions to finish so a slowing phone does not look like a clipped title.
