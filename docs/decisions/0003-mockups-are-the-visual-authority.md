# 0003 The mockups are the visual and copy authority

**Decision.** The 15 Day screens in `docs/design/mockups/` decide layout, hierarchy and wording. Night is the
same design with the token mapping measured from the three paired study screens:

| Token | Day | Night |
| --- | --- | --- |
| Page | `#EEF0F5` | `#0B0B10` |
| Surface | `#FFFFFF` | `#171921` |
| Text | `#141622` | `#FFFFFF` |
| Secondary text | `#535A6C` | `#BEBEC6` |
| Divider | `#E6E8EE` | `#34353C` |
| Accent | `#4858CA` | `#A5B3FC` |
| Text on accent | `#FFFFFF` | `#10131F` |
| Secondary button | `#E8EAF0` | `#303136` |

The tokens live in `packages/shared/src/tokens.css`. The rendered Night set is in `docs/design/rendered/night/`.

**Type.** Apple devices use the system font (SF Pro), which the mockups resemble. Other phones get the bundled
Inter Variable instead of whatever their default is, so the hierarchy holds everywhere. Sizes and tracking are
tokens measured from the mockups (see `docs/design/README.md`, Typography).

**Wording settled by the mockups.** "Really hard" for the up swipe, the All / Mine / Hidden filter, "Restore to
study", the compact "Review ···" control (its sheet is the non-gesture equivalent of every swipe),
"Translate" as a link, playback speeds 0.5×, 0.75× and 1×, Smart download and Full library.

**Built without a mockup**, in the same visual language: the gesture guide overlay and Settings › Swipe guide
([0012](0012-gestures.md)), the Share usage statistics switch ([0011](0011-usage-statistics.md)) and the Support
Fluent line ([0013](0013-support-the-creator.md)).

**Assumptions to confirm.** Appearance offers Automatic, Day and Night (the five palettes of the earlier v7 design are dropped).
Controls the Night screens never show (keyboard, toggle, segmented control, checkbox, search field, chart and
download bars, sheet backdrop) follow the same mapping. The phone is the only learner target; there is no
desktop learner layout.
