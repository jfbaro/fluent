# 0264 The code field stays painted so iPhone can show Paste

Accepted on 18 December 2026. Amends 0153.

On staging generation 28, a long press on the email-code screen showed no Paste
menu on an iPhone. Only typing worked. The one number input that sits under the six
boxes (0153) was hidden with `opacity: 0`. iOS Safari does not offer its Paste
callout for an input it does not paint.

- Keep the input painted and selectable. Hide its digits, caret and selection with
  a transparent colour, `caret-color` and `::selection`, not with opacity. It still
  has no background, no border and no outline, so the boxes look the same.
- It stays the topmost element over the boxes, so a tap or a long press always lands on it.
- Nothing else about the field changes: numeric keyboard, one-time-code AutoFill,
  no `maxlength`, and a code with spaces or dashes still signs in (0121, 0147).
- A browser test checks that the field is painted, selectable and on top. It cannot
  open iOS's callout, so the real check is a long press on an iPhone.
