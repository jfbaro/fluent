# 0080 Pix in Support Fluent: the key, Copy key and a QR code drawn once

**Status.** Accepted. Recorded on 13 December 2026. Extends [0013](0013-support-the-creator.md).

**Context.** Decision 0013 put a quiet "Made by Jean · Support Fluent" line at the end of Settings, opening a short
note with Ko-fi and room for a Pix key. On 13 December the owner opened the Ko-fi page `ko-fi.com/jfbaro`, gave his
Pix random key and asked for a Pix QR code and a "Copy key" button as well. Most of Fluent's first learners are in
Brazil, where Pix is how people send money.

**Decision.**

- **A coffee.** The owner wants a gift to read as buying a coffee, as on the Ko-fi page. The note speaks in the owner's voice, warm and
  without pressure: a coffee if Fluent helps, any amount helps the owner keep doing what they love, and nothing
  changes in the app either way. The Ko-fi button says "Buy a coffee on Ko-fi" in all four languages; the line and
  the title stay "Support Fluent".
- **The note offers both.** Ko-fi first, as a button that leaves the app. Below it, a Pix card: the key and a Copy
  key button first, where a phone shows them without scrolling, then the QR code. Copying is counted as
  `support.pix` (0011). Nothing else changes: the line stays at the end of Settings and never appears while studying.
- **A static BR Code, no amount.** The QR code holds the Banco Central's static Pix payload: the key, a name and a
  city, reais, Brazil, no transaction id, and the CRC. The payer's bank looks the key up and shows the owner's
  registered name; the payer types the amount. Name and city in the code are "Jean Baro" and "SAO PAULO" (the owner's
  choice, without its accent, as the BR Code takes plain letters); banks show the registered name.
- **Drawn once, in the repository.** `npm run render:pix-qr` (`tools/design/pix-qr.mjs`) writes
  `apps/learner/src/assets/pix-qr.svg`, about 9 KB, which ships with the release and works offline. The app loads no
  QR library and calls no outside service; the CSP is unchanged. The code is black on white in Day and Night, because
  bank apps read a dark code on a light ground.
- **Two development-only libraries.** `uqr` 0.1.3 (MIT, no dependencies) draws the code, and `jsqr` 1.4.0 (Apache
  2.0, no dependencies) reads it back in a unit test. Neither reaches a phone.
- **Checked by tests.** A unit test builds the Banco Central manual's own example payload, fails when the SVG no
  longer matches the key in `apps/learner/src/lib/support.ts`, and reads the SVG back as a camera would, expecting
  the payload for that key. The browser test opens the note, follows the Ko-fi button and copies the key.

**Why.** Copy key is what a learner uses on the phone that runs Fluent: paste it in the bank app. The QR code serves
a second phone, or a screenshot opened in a bank app that reads images. Drawing it once keeps the app's scripts
within their budget and keeps every byte the learner downloads checked and content-addressed.

**Cost.** A new key means running `npm run render:pix-qr` and committing the SVG; the unit test fails until then.
