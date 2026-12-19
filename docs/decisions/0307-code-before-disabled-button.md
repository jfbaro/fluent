# 0307 Keep the code in place when the button is disabled

Proposed on 19 December 2026. Refines 0210 and 0304.

On short phones the six digits already fit above the keyboard. The form
scrolled them up to show the disabled button, then dropped them back when
the keyboard closed. At 320 points the row moved by as much as 109 points.

Fit the field and an enabled submit button. While the code is incomplete
only the field needs room. Entering the last digit submits automatically.
The button may sit below the keyboard until it can be used. Keep the same
scrolling for the email button, retry, large text and very little space.
