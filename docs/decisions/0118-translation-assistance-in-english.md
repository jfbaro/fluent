# 0118 Translation assistance in English

**Motion only.** [0501](0501-continuous-screen-changes.md) proposes a change here.
The language choices and layout stay as decided here.

**Status.** Accepted. Recorded on 14 December 2026. Amends [0093](0093-translate-follows-the-browsers-language.md)
(Translate in an English interface) and [0009](0009-meaning-language-and-translation.md) (what Translate does on the
card in English).

**Context.** Since 0093, Translate in an English interface followed the browser's Portuguese, Spanish or French.
Safari gives only the phone's first language, so a Brazilian with an English iPhone lost the blue Translate on the
back of the card, while the same person on Chrome kept it without asking for it. The owner asked to keep English
immersive and make help a choice: a Translation assistance switch, off by default and shown only when the app is in
English; once on, Portuguese or Spanish; the blue Translate of the card's back (文A, on the card since the first
version and in mockup 05); a tap that shows the meaning and the example in that language in place of the English,
and back; the expression always in English; every card starting in English; kept across sessions; and offline, from
the translations Fluent already has.

**Decision.**

- **One setting, as 0093 keeps it.** Translation assistance is `translateToChosen` with its language in
  `translateTo`; there is no new preference. In an English interface (chosen in Settings, or the phone's while the
  choice is Automatic) Translate is off until the learner turns it on, whatever else the browser lists. Portuguese,
  Spanish and French interfaces keep 0093 as it is.
- **Settings › Explanations in English** shows Meaning language, then the Translation assistance switch with one
  line under it, and, while the switch is on, Translate to with Português and Español. A language picked before that
  the list does not offer (Français) is listed too while it is in use, so the pick shows. Turning the switch on picks
  the language used last, else the first of the browser's languages it offers, else Portuguese. Turning it off
  keeps that language for the next time. French stays out of the list for now, as French audio does.
- **The card.** With Translation assistance on, the back of a catalog card shows Translate under the example, with
  the 文A icon in the accent blue, as before. A tap, or the T key, shows the meaning and the example in the chosen
  language in place of the English, and the button reads Hide translation; another tap brings the English back. A
  line already in that language (a Meaning language other than English) stays as it is. The front, with the
  expression, never changes. Every card that arrives, a card that Undo brings back included, starts in English.
- **No layout shift.** Both versions lie in one grid cell, as tall as the longer one, so nothing on the card moves
  when they change places. The play buttons play English: they go with the English and keep their room in the
  translation, so both versions wrap the same way.
- **Motion.** The English lines fade out as they lift 6 px (a quarter of `--face-rise`) in `--dur-fast`, then the
  translation rises 6 px into place and fades in over `--dur`, the way a face's words leave and arrive when the card
  turns (0100). Back to English is the same in reverse. Only opacity and transform change, so the compositor does the
  work. With Reduce Motion the lines change places at once.
- **Gestures.** A tap on Translate never turns, rates or hides the card. As amended by
  [0464](0464-drag-from-card-buttons.md), a drag from Translate moves the card. Returning to the starting
  point before release cancels the swipe and leaves the translation as it was.
- **Offline and missing translations.** The translations are the release's locale files, cached with it. Study loads
  the Meaning language and, in English, the Translate language while the phone is idle after the first card, so
  Translate is ready when the back shows. A card with no translation (a personal expression, or a file that could
  not load) shows no Translate.
- **Your way in English** said, under English meanings: "If you need help, turn on Translation assistance in
  Settings." Since [0538](0538-study-starts-right-after-sign-in.md) there is no Your way: the end of the first round says
  it once instead.
- **The expression's page** in English shows the translation while Translation assistance is on (as mockup 09 does),
  and none while it is off.
- The T key shows and hides the translation in every interface, as the button does.

**Consequences.**

- What changes for learners: in an English interface, Translate no longer appears by itself because the browser
  lists Portuguese, Spanish or French (Chrome, Android); it waits for the switch. A learner who picked a language in
  Settings keeps it, and finds the switch on. On the card, Translate in English now changes the lines in place
  instead of opening the translation under them. Portuguese, Spanish and French interfaces work as before.
- The counter `setting.translateTo` still counts each change of the language Translate shows, the switch included,
  and `study.translate` each translation shown.
- R124: with a Meaning language other than English, the first back after the app opened showed the English meaning
  for a moment, until its translation had loaded. The idle load above fixes it.
- Three new strings in all four languages (`translationAssistance`, `translationAssistanceNote`,
  `meaningsEnglishAssistNote`); the button keeps `translate` and `hideTranslation`.
- **Size.** The switch, its language list, the lines that change places and the idle load add about 1.1 KB gzipped to
  the learner scripts, 0.9 KB of it to the launch scripts. Main was already at 165.5 of 166 KB, so
  `tools/quality/budgets.json` moves the learner scripts from 166 to 168 KB. The launch scripts stay under their
  120 KB.
- No mockup shows the switch; it follows the switch rows of Advanced. The renders show the card's back and the
  expression's page with Translation assistance on in Portuguese, as mockups 05 and 09 show Translate, and two new
  renders show Explanations with the switch on and a translated back.
