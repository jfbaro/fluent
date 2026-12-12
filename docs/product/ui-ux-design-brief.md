# Fluent — UI/UX Design & Motion Brief

**Purpose:** Handoff to a senior product designer or design AI to create high-fidelity mockups and, where supported, an interactive motion prototype. Start from a blank canvas. Do not iterate on the previous mockups.

## 1. Product vision

Fluent is a mobile-first English-learning application for adults who want to master useful expressions, phrasal verbs and professional vocabulary through spaced repetition. It includes business English, supply-chain terminology and everyday expressions, with pronunciation audio and multilingual explanations.

The experience should feel like a premium, thoughtfully designed native iOS application, even though it is a PWA running on iOS and Android. It should be calm, elegant, exceptionally intuitive, fast and enjoyable to use repeatedly. The design should serve the content rather than draw attention to itself.

**Design priorities, in order:** clarity, ease of use, content legibility, responsiveness, visual refinement, and restrained delight. Do not make the product look like a children's learning game, a generic SaaS dashboard, or a showcase of visual effects.

## 2. Non-negotiable product scope

| Surface | Supported layouts |
| --- | --- |
| Learner PWA | **Mobile only.** Designed for phones, iOS and Android. Do not create a desktop learner interface. |
| Admin application | **Responsive:** mobile and desktop, with layouts appropriate to each form factor. |

The learner PWA must support installed, standalone/full-screen presentation, safe areas, touch input, system font scaling, and light/dark appearance. Prioritize portrait phone layouts. Desktop treatment for the learner PWA, if needed, should be a simple message directing the user to their phone, not a second full application. The admin is a separate surface and may use desktop navigation, tables and split views.

## 3. Visual direction — start over

Aim for the restraint and attention to detail associated with well-designed Apple software: deliberate spacing, beautiful typography, clean hierarchy, native-feeling controls and coherent interaction states. Do not copy Apple branding or assume that Apple-like means glass effects everywhere.

- Establish a predominantly neutral palette with a single restrained accent. The designer may propose a palette, but it must be justified and applied consistently. No specific brand colors are approved yet.
- Provide a coherent light and dark theme; support system appearance. Dark mode should use genuinely dark surfaces, not a bright white card floating over a dramatic colored backdrop.
- Use system-native typography where appropriate (e.g., the system font stack on the web); avoid unnecessary custom fonts and excessive type styles.
- Use generous but intentional spacing; preserve space for actual learning content. Avoid oversized headers, excessive rounded containers, heavy drop shadows, decorative card stacks, neon, gradients, glowing borders, multicolored halos, glassmorphism as decoration, and gratuitous badges.
- Use subtle separation and tonal contrast instead of boxing every element. Color is a functional signal, not the primary way to communicate an action.
- Avoid childish illustrations, flame/streak badges competing with the card, unnecessary subtitles, redundant labels, and permanent instructional text.
- Do not spend screen space on an oversized logo or welcome banner during study.
- The visual system should feel consistent across study, progress, settings, dialogs, audio controls and the admin, without forcing mobile components into desktop layouts.

**Critical rejection criterion:** If the normal study screen looks like a dashboard, tutorial, advertising poster, or four-direction controller surrounding a small flashcard, the design has failed.

## 4. Core learner experience

### 4.1 Study is the primary destination

After onboarding or authentication, open directly into the study experience whenever a study session is available. Do not force users through a home dashboard before they can learn.

The current flashcard is the hero. Give it as much of the usable phone viewport as possible, including space for long expressions, examples, definitions and explanations. Keep a compact session-progress indicator and unobtrusive access to secondary functions. The remaining chrome should be minimal.

Use progressive disclosure: pronunciation settings, metadata, reports, offline storage management and other secondary information should not permanently compete with the expression being studied.

### 4.2 Flashcard content and recall

Design for expressions of different lengths, not just a short example. Use realistic content in the mockups. Illustrative example:

- Expression: **tried and true**
- Meaning: Proven to be reliable and effective over time.
- Example: “It's a tried and true method that still works today.”
- Portuguese translation, when requested: comprovado e confiável.
- Pronunciation: US; UK when the pronunciation differs meaningfully.

Show a clear question/recall state and a revealed-answer state so the learner has a chance to remember before seeing the answer. The exact reveal mechanism (tap, dedicated compact control, or another accessible native-feeling interaction) is a proposed design decision for the designer to resolve. Do not expose translations or definitions prematurely. Audio must be available through an unobtrusive, accessible control. Support playback speeds 1.0×, 0.75× and 0.5×, without showing every setting permanently.

Long content must remain readable at increased text sizes. Never clip essential information or shrink it to unreadable type just to keep a fixed card height. If scrolling is required inside a long card, resolve scroll versus swipe interactions explicitly so they do not conflict.

## 5. Swipe-based review — exact direction mapping

The primary study interaction is a Tinder-like, four-direction swipe on the card. The mappings are deliberate; **do not reverse left and right or invent another mapping**.

| Direction | User-facing action | Learning behavior |
| --- | --- | --- |
| Left | **Effortless** | I remembered it easily; schedule accordingly using the SRS engine. |
| Right | **Recalled** | I remembered it, but it required some effort; schedule accordingly. |
| Up | **Really hard** | I struggled to remember it and need more practice; schedule it for more frequent review. |
| Down | **Hide card** | I do not want this card in my study rotation. Confirm unless the user has opted out of the confirmation. |

The first three actions are review outcomes; hiding is a separate reversible exclusion, not an SRS rating or deletion. Exact repetition intervals belong to the learning engine, not the mockup design.

### 5.1 No permanent arrows or gesture instructions

**Absolutely no visible directional arrows, target zones, colored action bubbles, or gesture labels surrounding the card during normal study.** Do not reserve empty space for them. The card should occupy the space they would otherwise waste.

Do not replace those arrows with four large permanent colored rating buttons. Provide an accessible alternative to swiping, such as a compact review-actions menu or unobtrusive control that exposes the same actions when requested. The exact placement is open to design exploration. All actions must be available to screen-reader and other non-gesture users.

### 5.2 One-time gesture tutorial

On first use only, present a lightweight overlay over the real study UI that explains the four gestures. It may use temporary arrows, short labels, a demonstration animation or a guided practice card. Make it obvious and easy to dismiss; a brief demonstration is preferable to a long tutorial.

Once completed or dismissed, the tutorial must **never appear automatically again** for that user/profile. Persist completion across sessions and application updates. Users may voluntarily reopen a gesture guide from Settings/Help if needed. Do not permanently alter the layout to accommodate the tutorial.

### 5.3 Downward swipe confirmation

Use a native-feeling, compact confirmation dialog or bottom sheet:

> **Hide this card?**  
> It will no longer appear in your study sessions. You can restore it later.  
> ☐ Don't ask me again  
> **Hide card** · Cancel

“Don't ask me again” refers to future confirmation dialogs, **not** to deleting the card or disabling all study cards. Save that preference only when the user confirms the action. Cancel returns the card to its previous state without hiding it or changing the preference.

Once opted out, a downward swipe hides the selected card immediately. Show a brief, non-blocking “Card hidden” message with Undo (recommended safety measure). Provide a Settings option to re-enable the confirmation and a way to restore hidden cards. Preserve their content and learning history. Hiding must work offline.

## 6. Motion and interaction quality

### 6.1 Performance target

**The user explicitly wants beautiful, fluid, high-performance animations above 60 FPS wherever the device and browser can deliver them.** Design for the device's native refresh rate rather than hard-coding 60 FPS. Target 120 FPS on capable 120 Hz devices when the PWA/browser exposes that refresh rate; maintain a stable 60 FPS experience on 60 Hz devices. A web application cannot guarantee more frames than the display and browser support.

| Refresh rate | Approximate frame budget |
| --- | --- |
| 60 Hz | 16.67 ms |
| 90 Hz | 11.11 ms |
| 120 Hz | 8.33 ms |

Motion should feel attached to the finger, without input lag, jitter, flashes, stutter or abrupt layout shifts. Frame pacing and perceived responsiveness matter more than an impressive animation library or nominal FPS number. Static mockups cannot demonstrate actual performance; validate on physical devices.

### 6.2 Swipe animation sequence

1. **Touch down:** The card responds immediately, with no artificial hold delay.
2. **Drag:** Track the finger continuously in two dimensions. A slight, restrained rotation can communicate physical movement for horizontal swipes. Vertical movement should remain natural and legible.
3. **Intent:** Resolve the likely direction using dominant-axis detection and directional hysteresis to avoid jitter between actions on diagonal swipes. Show only the currently intended action as transient, compact feedback when useful; never display all four actions at once in ordinary study.
4. **Commit threshold:** Preview whether the action will commit. Use displacement and, if useful, velocity to distinguish a deliberate flick from accidental movement. Thresholds should scale with the viewport and be tuned on real phones. A small deliberate haptic cue may be used where supported, but must not be required.
5. **Cancel:** If the user releases before commitment or reverses the gesture, spring the card naturally back to its original position; do not record a rating.
6. **Commit:** On valid release, animate the card off-screen along the chosen direction. The next card should already be prepared, transition into place smoothly and immediately accept interaction when safe.
7. **Downward confirmation:** When confirmation is enabled, defer the actual hide until confirmation. Cancellation restores the same card. Do not advance the SRS queue as though the card had already been hidden.

Use subtle spring motion with controlled damping; avoid dramatic bounce, confetti, glow trails and unnecessarily long transitions. Suggested starting motion durations: 120–200 ms for small feedback, 180–280 ms for a committed card transition, and roughly 200–300 ms for a cancel spring. These are **prototype tuning suggestions**, not fixed approved timings. Gesture tracking itself should be direct, not an eased animation trying to catch up with the finger.

### 6.3 Engineering implications for a credible design

- Drive finger-following updates through the browser's animation frame mechanism; use timestamps rather than a fixed timestep tied to 60 Hz. Prefer compositable transform/opacity updates, and avoid layout reads/writes and framework-wide rendering on every pointer event.
- Use Pointer Events, appropriate pointer capture and carefully scoped touch-action behavior. Avoid suppressing scrolling/zoom throughout the entire application or interfering with OS edge gestures.
- Avoid animated heavy blur, complex shadows, large filters, and unnecessary layers. Treat GPU promotion as an optimization to measure, not something to apply indiscriminately.
- Prepare the upcoming card's local content and rendering before the current card is dismissed. No network request, audio download, synchronization, or cache write should block gesture feedback or the UI thread.
- Prevent duplicate commits from double touches, rapid swipes or interrupted animations. The SRS rating should be recorded once, reliably, in local durable state and synchronized later.
- Honor prefers-reduced-motion and provide a simpler transition without rotation or large travel when requested. Motion and haptics must never be the only way an action is communicated.
- On iOS, haptic APIs and high-refresh rendering are browser/platform dependent. Provide graceful fallbacks rather than promising native-only features.

### 6.4 Motion prototype deliverables

Provide a short interactive prototype or motion storyboard illustrating a resting card, finger-following drag, transient action feedback, canceled swipe, committed swipe/next-card transition, downward confirmation, and reduced-motion alternative. Static images should show representative states, not pretend to prove 120 FPS. If a prototype tool cannot simulate real touch interactions or performance, disclose that limitation.

## 7. Offline-first experience

Fluent must feel fast and remain useful offline. Offline-first refers to its architecture, not a requirement to download the entire library during onboarding.

### 7.1 Two download behaviors

**Smart download (default):** Start studying quickly. As the learner progresses, Fluent automatically prepares the next two or three scheduled cards in the background while the app is active and connected, including their required audio/content when missing from the persistent local cache. Keep previously downloaded content for reuse. The lookahead may adapt conservatively to observed network performance and study speed. The SRS queue, not sequential card IDs, determines what is next.

Suggested user-facing wording: “Fluent keeps upcoming cards ready as you study. Downloaded content stays available offline.”

**Download for offline use (optional):** Let the learner explicitly download the entire available library and pronunciations in advance, for example before travel or when reliable Wi-Fi is available. Show the actual remaining download size and progress, with a simple pause/resume or cancellation path. Do not download resources already cached.

Suggested wording: “Download all learning content and audio to study without an internet connection.”

Both modes share the same cache. Full download is optional and must not block the first study session. Do not imply that a browser will continue downloading indefinitely after the app is closed or the device is locked.

### 7.2 Offline states and storage

- Use a small, unobtrusive offline indicator only when it is useful. Do not occupy the study screen with permanent technical status badges.
- Put detailed download progress, size and management in Settings or a dedicated offline-content view accessible from Settings.
- Proposed full offline storage budget: approximately 500 MB, with engineering capacity up to 1 GB. These are design targets, not guaranteed browser allocations. Detect real failures and actual availability.
- If there is insufficient storage, explain clearly what remains available offline and what needs a connection. Continue studying cached cards rather than forcing the user online unnecessarily. Text-only or partial offline learning is preferable to total loss of functionality where possible.
- Clearly distinguish “download complete” from “some content available offline.” Only claim full offline readiness after required resources are actually present and validated.
- Study progress is recorded locally and synchronized when a connection is available. A brief status message may be useful on failure; successful sync should generally be invisible.

### 7.3 Architecture constraints relevant to UX

These are existing Fluent design constraints, not an invitation to redesign the infrastructure in the mockups:

- Immutable, content-versioned asset URLs; the mutable HTML entry point is the authoritative reference to the current application release.
- Cache-first retrieval of immutable assets; no unnecessary network calls for existing assets.
- Atomic, incremental release updates that download only missing/changed assets and preserve a functioning release until the new one is ready.
- Offline-first application shell; shared caching and download coordination across smart and full-download modes.
- Cloudflare Workers and D1 backend; local study state and an eventual synchronization mechanism.
- Browser storage can be evicted; recovery and graceful degradation are necessary. Do not promise permanent offline availability regardless of OS/browser behavior.

## 8. Secondary learner features

Keep these features accessible, but out of the way during study:

- **Progress:** Daily, weekly and monthly reports. Useful review activity, recall outcomes and progress over time. Light gamification is acceptable if subdued; avoid gamification dominating the experience.
- **Library:** Browse/search/filter expressions where appropriate, and manage hidden cards. Do not turn the primary study interaction into a mandatory library-navigation flow.
- **Settings:** Appearance (system/light/dark; optional restrained accent customization), interface/explanation language, pronunciation/accent and playback preferences, offline downloads, hide-confirmation preference, gesture help and account settings.
- **Languages:** English, Brazilian Portuguese, Spanish and French. Default from browser preferences with manual override; English fallback for missing translations. Ensure longer localized strings and accessible text sizes fit.
- **Authentication:** Email + one-time code, long-lived sign-in where appropriate, simple low-friction onboarding. Subsequent sessions should not require an internet-dependent login just to reach content already available locally, subject to the actual authentication/security implementation.
- **Content capture:** A low-friction way to capture a new expression for later review, if included in the current scope. Do not interrupt the main study flow.

## 9. Responsive admin application

The admin is separate from the learner experience. It should share the refined visual language but prioritize efficient content operations, not replicate the learner's swipe interaction.

Design for:

- Finding, searching and filtering cards, including their language, category, approval status and audio availability.
- Reviewing and editing expressions, examples, multilingual explanations/translations, tags and difficulty metadata.
- Previewing the actual learner card and listening to its audio.
- Approving/rejecting content; local/unapproved content remains unpublished until approved.
- Generating and validating US/UK audio, identifying missing audio, exporting missing-audio lists, and batch operations.
- Clear publication and processing statuses; make error recovery and destructive actions safe.

**Desktop:** Use a clean, efficient table/list, practical filters and optionally a split-pane card editor/preview. Avoid a dashboard full of decorative metrics unless a metric supports an actual task.

**Mobile:** Reflow content into a review queue and dedicated detail/editor views with accessible controls. Avoid horizontally scrolling desktop tables as the default mobile experience. Prioritize reviewing and approving individual cards; adapt batch management sensibly.

## 10. Mockup deliverables

Create a coherent high-fidelity set, preferably as individual screen artboards without oversized physical phone frames, perspective distortion or distracting backgrounds. Use realistic content, consistent typography, spacing, navigation and component states. Show the resting study experience first — that is the most important screen.

| Deliverable | Required representative states |
| --- | --- |
| Learner study | Resting question state; revealed answer state; both without permanent arrows or large rating controls. |
| Gesture onboarding | One-time overlay above the actual study UI; no persistent tutorial decorations. |
| Gesture motion | Left, right, up and down intent/commit examples; canceled gesture; next-card transition. |
| Hide flow | Confirmation with Don't ask me again; optional undo feedback; restored/hidden-card management. |
| Long card | A realistic longer expression/example and localized content, demonstrating readable layout. |
| Offline settings | Smart download, optional full download, progress/completion and insufficient-storage states. |
| Progress | A restrained daily/weekly/monthly report. |
| Settings & authentication | Compact settings, pronunciation options, theme/language, email/OTP. |
| Admin desktop | Content management/review with card preview and audio validation. |
| Admin mobile | Review list and card editor/approval flow. |
| Theme variants | At minimum, light and dark variants of the main study screen; demonstrate a coherent theme system. |

For the first design review, prioritize study resting/revealed states, first-use tutorial, one swipe transition, hide confirmation and the light/dark theme. Establish the core visual direction before spending effort on every secondary screen.

Suggested phone test artboards: a compact 360 CSS px-wide viewport, a typical 390–393 px-wide phone, and a larger 430 px-wide phone. These are proposed test sizes, not specific device requirements. Use responsive sizing within the mobile form factor and honor device safe-area insets; do not design only for a large iPhone.

If delivering editable mockups, include components/tokens and state variants, not only flattened images. If delivering images, ensure the UI itself is legible at actual phone scale. Do not claim that a rendered image validates performance or functionality.

## 11. Design review and acceptance criteria

A successful design should pass these checks:

- [ ] The app opens directly to study after initial setup; the primary learning task is immediately apparent.
- [ ] The card dominates the usable screen area; no permanent swipe arrows, target zones or four-button control panel surround it.
- [ ] The four exact gesture mappings are respected; the interface is discoverable on first use without becoming a permanent tutorial.
- [ ] Tutorial completion/dismissal persists; the overlay does not reappear automatically.
- [ ] Gesture feedback is immediate, subtle, reversible before commitment, and consistent. Downward confirmation and opt-out behavior are unambiguous.
- [ ] A non-gesture accessible review path exists. Tap targets are comfortably sized (aim for at least 44 CSS px on key controls), contrast is sufficient, screen-reader labels are meaningful and reduced motion is supported.
- [ ] The UI accommodates longer content, localized labels, safe areas and increased font sizes without clipping or accidental swipe/scroll conflicts.
- [ ] Light/dark modes are restrained, coherent and readable; there are no ornamental gradients, glow effects or uncontrolled accent colors.
- [ ] Smart download and full offline download are easy to understand without explaining technical cache internals.
- [ ] Airplane-mode study, rapid swiping and next-card transitions can be tested without network dependencies.
- [ ] Motion is validated on actual iOS and Android phones at supported refresh rates: stable 60 FPS at minimum where hardware permits, higher native refresh rates targeted where supported. Measure frame pacing, dropped frames and responsiveness rather than asserting an unmeasured number.
- [ ] Learner screens remain phone-only; admin adapts properly to both mobile and desktop.

## 12. Designer freedom and boundaries

**Explicit user requirements:** premium, clean, beautiful, intuitive, Apple-like design; mobile-only learner PWA; responsive admin; large card; no permanent directional arrows; one-time onboarding overlay; exact swipe mappings; optional suppression of hide confirmation; fluid animations above 60 FPS where possible; optional full offline download with smart lookahead caching as the alternative.

**Proposed decisions to explore, not silently treat as approved:** specific neutral/accent palette, exact visual identity/logo, front/reveal mechanics, placement of accessible alternative actions, progress-indicator style, motion thresholds/timing, admin navigation layout, Undo presentation and detailed offline-status wording. The 500 MB budget, 1 GB engineering capacity and motion timing suggestions are starting engineering targets, not measured or guaranteed capabilities.

**Instruction to the designer/AI:** Do not reuse the previous colorful mockups. Start from the core learning interaction, create a genuinely minimal resting screen, and use motion and progressive disclosure to reveal complexity only when needed. Make every visual element earn its place. If an element can disappear without reducing usability, remove it.
