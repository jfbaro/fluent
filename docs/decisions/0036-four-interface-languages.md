# 0036 Four interface languages

**Status.** Accepted. Recorded on 13 December 2026; the choice predates the decision records.

**Context.** Most learners speak Portuguese, Spanish or French. The expressions themselves are English.

**Decision.** All interface copy exists in English, Brazilian Portuguese, Spanish and French, in
`apps/learner/src/lib/i18n/strings.ts`. The app follows the phone's language unless the learner picks one. Headwords
and examples stay in English; meanings can be shown in another language ([0009](0009-meaning-language-and-translation.md)).

**Consequences.** No screen ships with copy in only one language. The admin and the privacy page are in English.
