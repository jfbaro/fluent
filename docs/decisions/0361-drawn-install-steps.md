# 0361 A drawing shows the install steps

Accepted on 20 December 2026. Adds to [0360](0360-android-steps-say-where.md),
[0296](0296-phone-install-menus.md) and [0119](0119-harden-add-to-home-screen.md). Keeps
[0074](0074-home-screen-steps-point-at-the-button.md) and [0294](0294-keep-install-steps.md) on libraries.

**Context.** The owner asked for install steps that are clear and, ideally, show with an image or a video how
to do it. A filmed video would show one phone, one language and one look, would be out of date at the next
browser update, and would cost hundreds of kilobytes on a phone that may be offline. Fluent knows which
browser it runs in, so it can show that browser's buttons.

**Decision.** The install sheet plays a small drawing of the learner's own browser, made of shapes and the
app's own words, for the browsers whose buttons we know: Safari 27 (≡ at the left of the address bar), Safari 26
(⋯ then Share), the older Safari toolbar, Chrome on Android (both menu names), Samsung Internet and Firefox on
Android.

- The drawing taps each button in turn with a ring, opens the menu, shows the item and the confirmation, then
  ends on the Home Screen with Fluent's icon. Each frame lasts 2.4 seconds and the cycle repeats. A tap on the
  drawing skips ahead.
- The steps become a row of their symbols, with the one being drawn lit; under it, the current step in words.
  The full words stay in the list for screen readers, and the drawing is hidden from them.
- Every label in the drawing comes from the same strings as the steps, so it speaks the four languages. Colours
  come from the tokens, so it follows Day and Night. It moves only `opacity` and `transform`.
- The drawing is its own small script, loaded when the sheet opens. The release lists it like every other file,
  so it works offline. If it cannot load, the plain list shows. Offline before the first setup the release is not
  on the phone yet, so the sheet shows the plain list at once and does not ask for the drawing (R381).
- Reduce Motion, a screen under 620 points tall, Edge, Opera, other browsers and in-app browsers keep the plain
  list. With the drawing, Safari's line about pages opened from other apps moves under "Can't find the button?",
  to leave room.

**Consequences.** The drawing is 3 KB of script (gzip), loaded only with the sheet, and 0.4 KB of styles. With
the Android wording of 0360 the learner budgets rise: launch scripts to 138.25 KB and all scripts to 211 KB (both
also hold the round summary of 0370), styles 14.25 to 14.5 KB and the offline release 5,205 to 5,215 KB (main was at
136.7, 206.4, 14 and 5,200 before both). A browser that moves a button needs the
drawing changed with the words; the platform register lists both for the release check. Not yet seen on a real
phone.
