# 0093 Translate follows the browser's language

**Status.** Accepted. Recorded on 14 December 2026. Amends [0009](0009-meaning-language-and-translation.md) (the
default of Translate to) and [0079](0079-a-welcome-your-way-and-a-guided-first-card.md) (Your way). Amended by
[0118](0118-translation-assistance-in-english.md): in an English interface Translate waits for Translation
assistance.

**Context.** Translate to took the browser's Portuguese, Spanish or French, and Portuguese when the browser had none
of them. So an English, German or Japanese browser was offered Portuguese, and Your way told it "Translate shows
Portuguese when you need it." The owner asked for copy that says "your language" without naming the three, a
translation in the browser's language, and no translation when the browser speaks English or another language
Fluent has no translation for.

**Decision.**

- **Your language** is the browser's Portuguese, Spanish or French, the first of them in its list of languages,
  whatever the region (pt-PT reads Brazilian Portuguese, es-MX Spanish, fr-CA French). An interface language chosen
  in Settings counts first when it is one of the three. A list such as Chrome's, with English first and Portuguese
  after it, still has Portuguese. Safari gives only the phone's first language.
- **Translate** shows your language. Without one, the study card has no Translate and the expression's page shows no
  translation.
- **Settings › Explanations › Translate to** lists Português, Español, Français and Don't translate, with the one in
  use ticked. It follows your language until the learner picks one; from then on the pick holds (`translateTo`,
  `translateToChosen`). A Brazilian whose iPhone is in English, which Safari reports as English only, turns it on here.
- **Your way** says "When you need it, Translate shows the meaning in your language" and "In your language you
  understand at once". The button of the choice keeps the language's name, so the learner sees what they get. Without
  your language it asks only for new cards a day ("One quick choice.").
- **Saved settings.** A Translate to saved before this change is what the browser gave then, or one the learner
  picked. One that equals what this browser gives (its language, else Portuguese) was not picked: it now follows your
  language, so Portuguese on an English phone goes. Any other stays as picked.
- The Meaning language, Listen and the counter `setting.translateTo` (counted when the language Translate shows
  changes) are unchanged.

**Consequences.**

- A learner whose browser speaks none of the three sees no translation unless they turn it on in Settings.
- The browser tests run on an English phone that also lists Portuguese (`speaks` in `tests/support/fluent.ts`), as
  they were written for, and the renders do too, so they still match the mockups. Tests with `languages: ['en-US']`
  cover a phone that speaks only English.
- Two new strings (`yourWayLeadOne`, `dontTranslate`) and the two notes of Your way reworded, in all four languages.
  Mockup 29 still shows the old note under the meaning choice; this record decides that copy
  ([0003](0003-mockups-are-the-visual-authority.md)), and its layout is unchanged.
