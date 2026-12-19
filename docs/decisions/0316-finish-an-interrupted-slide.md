# 0316 Clear the old screen if the browser interrupts a slide

Accepted on 19 December 2026. Extends 0084 and 0295.

In a local sign-in run the first card appeared but the previous screen
remained in the stack. Cancelling its exit reproduces this independently.
We do not know what interrupted the original run.

The browser can cancel an animation without sending its finish event.
Svelte waits for that event to remove the old screen. Listen once on the
outgoing layer's own slide. If cancelled while that screen is still inert,
finish the slide so Svelte can remove the layer. Leave an abandoned
transition, a returning screen and child animations alone.

Both layers use one calculation for the distance left after a drag.
Removing duplicate calculations makes room for the check without adding
a dependency. There is no timer, retry or work on every frame. The normal timing,
interactive Back and Reduce Motion stay the same.
