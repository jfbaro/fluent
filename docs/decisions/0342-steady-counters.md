# 0342 Keep the next swipe smooth as the count settles

Accepted on 20 December 2026. Extends 0295. Keeps 0111 and 0149.

A learner can already be dragging the next card when the previous
answer reaches its count. Chromium traced a second layout to the
count losing its own stacking context at the end of its animation.
The first layout was the actual change of number.

Give each count a stable stacking context like the card and its label.
Use the default centre for scaling. The dot, timing, colour and number
stay the same. This asks for no permanent graphics layer and adds no
script. Undo and Reduce Motion still work as before.

In three consecutive drags on a 390 point viewport with Chromium at
four times CPU slowdown, the Day trace went from four layouts to two.
The Night trace also lost the layout caused by the animation ending.
Counts vary with when the previous answer lands. Guard the cause in
both engines (R376). Check frame delivery separately on real phones.

[Compare the count as the answer arrives in Day and Night.](../design/reviews/0342)
