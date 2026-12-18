# 0210 Keep sign-in fields above the keyboard

**Accepted.** Extends 0153 and 0163. The keyboard can cover part of the fixed screen while the sign-in form still has its original height. Its floating toolbar can hide the address even when the phone considers the input visible.

Use the [visible area of the page](https://developer.mozilla.org/en-US/docs/Web/API/VisualViewport) to fit just the email and code forms. Leave a touch target and a little space for the toolbar. Use a compact heading while typing. If needed, scroll to show the field, its label and the submit button together. Prioritise the field when space runs out. Keep the original layout when the keyboard closes. Keep native AutoFill, code suggestions, manual scrolling and zoom. No device detection, fixed keyboard height or delay.
