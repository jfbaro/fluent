# 0522 A field the browser filled keeps its look

Accepted on 22 December 2026. Amends [0264](0264-code-field-paste-menu.md).

On staging generation 36, on an iPhone in Chrome, in Night, the address a browser filled into Sign in with email
showed black text on a pale blue rectangle inside the dark field. Empty, the field was fine.

**Cause.** Chrome on iPhone runs on WebKit but fills fields with its own script. When it fills one, it adds this rule
to the page once and sets the attribute `chrome-autofilled` on the field, until the person types
(`autofill_controller.js` in Chromium, read on 22 December 2026):

```css
[chrome-autofilled] { background-color: #E8F0FE !important; background-image: none !important; color: #000000 !important; }
```

The colour in the screenshot is exactly #E8F0FE. Safari's own `:-webkit-autofill` never matches there. The other
browsers tint a filled field in their own style sheet, also with `!important`: Chrome pale blue (translucent blue in
Night), Safari pale yellow (#FAFFBD). So no field of Fluent ever set its own look for this, in any browser.

**Decision.** One rule in `packages/shared/src/base.css`, which the learner and the admin share, for every `input`,
`textarea` and `select`. No field has a patch of its own, and a new field gets it with no work.

1. The text keeps the colour of the look, and so does the caret (`-webkit-text-fill-color` and `caret-color`).
2. A browser's own tint cannot be replaced, so it is painted over: an inset shadow as big as the field, in the field's
   colour (`--field`). The tint's own background is cut back to the content box, so it never shows at a rounded corner,
   and a border takes the field's colour.
3. Chrome on iPhone's page rule is beaten by a more specific one, also `!important`, that gives the field its colour.
4. A field that sits over something else sets `--autofill-fill` and `--autofill-ink` itself. The sign-in code field
   is the one: its input lies over the six boxes, so both are `transparent`, and a tint that starts there is given
   600,000 seconds to arrive.

The rule is written for `:autofill` and `:-webkit-autofill` together. The build writes `:autofill`, which Chrome 110 and
Safari 15 know, below the floors in the [requirements](../product/requirements.md) (iOS 16.4, Chrome 111). It looks at no
browser name, so it stays outside `lib/platform/`.

**Proof.** R512 in `tests/browser/accessibility.spec.ts` fills the sign-in email and code, the Library search, Add
expression, Report an issue and the admin's fields, in Day and Night, and compares a picture of each field before and
after the browser has filled it. It fills them as Chrome on iPhone does (the same rule and attribute, in Chrome and
Safari) and with Chrome's own tint, which Chrome can be told to show through DevTools (`CSS.forcePseudoState`). Both
change no pixel. It failed on every field before the rule.

**Not proven here.** The cloud has no WebKit and no phone, so Safari's own pale yellow and Chrome on a real iPhone are
checked by hand: the iPhone script (step 9) says how. Chrome before 110 and Safari before 15 keep their tint.

**Cost.** Admin styles go from 8.85 to 9 KB gzipped (they used 8.8 and now use 8.96), the shared rule being 0.16 KB. The
learner styles go from 14.9 to 15.15 KB gzipped: with the report screen (0520) and Listen's time bar (0521) they
measure 15.13 KB, and the same rule adds its 0.16 KB there.

**Retired when** a browser lets a page set the tint (`::autofill`), or Chrome on iPhone stops adding its rule. Listed
in the [platform register](../quality/platform-optimisations.md).
