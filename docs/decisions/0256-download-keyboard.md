# 0256 Reach completed downloads by keyboard

Accepted on 18 December 2026. Extends 0228.

When the last file arrives, Offline downloads replaces its controls with
a message. On a short screen there is more to read below the fold, but
Tab skips the whole area. Give that area the screen’s translated name and
let Tab reach it once the controls are gone. While a download is in progress,
Tab continues to go straight to the controls.

Listen's list screen does the same once Listen has been used: past the first use its area holds only text (the
paused place included), so it takes the name Your listening list and Tab reaches it (R382).

A text-only sheet (Usage) does the same, and its area shows the focus ring only for a keyboard (R512). A tap on
Usage in Safari on iPhone left nothing focused, so the browser took the sheet's own focus for a keyboard's and rang
the whole text. The sheet now draws the ring when the control that opened it had a keyboard's focus, or once a key is
pressed inside it, and never after a touch. Focus still moves into the sheet either way.
