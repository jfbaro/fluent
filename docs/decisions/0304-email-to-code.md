# 0304 Keep the code field still during sign-in

Accepted on 19 December 2026. Refines 0210. Keep AutoFill and paste (0153, 0264).

WebKit scrolled the entire stack 228 points sideways to reach the code
field while its screen was still sliding in. Both forms also changed height
when the email keyboard closed. On a 390 point phone the boxes could drop
by more than 250 points.

Focus the code without scrolling the page. Leave the departing form in
place. When the code opens above a keyboard, keep its compact heading for
that step even if the keyboard closes. Give back the space below immediately.
The native input keeps focus. CSS marks the first empty box, so no focus
handler needs to redraw the row. Keep the existing push, Back and Reduce
Motion. Fit on mount and focus so even the first frame has the right
position. Keep viewport changes together on the next frame (R305, R306).
