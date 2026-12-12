## Study gestures · Owner amendment

The owner requested direct four-way card swipes. They later clarified that **“Don’t ask again” turns off the confirmation for future down swipes**. It has no effect on the permanence of a particular expression or on unrelated warnings. This amendment takes priority over earlier study input rules where they conflict.

| Swipe | Learner intent | Result |
| --- | --- | --- |
| ← Left | Effortless | Use the existing Effortless action, FSRS grade 4. |
| → Right | Recalled with some effort | Use Recalled, grade 3. |
| ↑ Up | That was difficult. I need to practice it again. | Show “Practice again” and use the existing Missed / Again action, grade 1. |
| ↓ Down | I don’t want to study this expression again. | Stop reviewing the current card until the learner explicitly resumes it. No grade, lapse or review event. |

### The confirmation

Ask by default. Name the expression, explain that it stays in Library and offer **Cancel** and **Stop reviewing**. Include an initially unchecked **Don’t ask again when I swipe down** checkbox. Save that preference only when Stop reviewing succeeds. Cancelling, pressing Back or Escape, and failed writes leave both the preference and the card unchanged.

With confirmations off, a deliberate down swipe immediately removes the expression from scheduled study and advances to the next eligible card. Do not interrupt the learner with another prompt or repeated explanation. Keep Undo available for the last action. Library can resume a paused expression later. Undo restores the card and its previous face. The warning preference stays as the learner selected it. **Settings → Learning → Ask before stopping reviews with a down swipe** restores confirmations. Keep the preference local to the active profile, including across offline restarts. Older profiles default to asking.

### Interaction and motion

- Preserve explicit reveal before the three recall actions. Down is available on either face. Keep the original rating buttons, keyboard shortcuts and an accessible tap alternative for every gesture.
- Follow the finger or mouse during a drag, with slight rotation for horizontal throws. Keep the header, controls and navigation still. Show the intended action and indicate when release will commit. A short, ambiguous, reversed or interrupted gesture returns to rest without taking action. A completed swipe advances with one short, smooth departure. Respect reduced motion.
- Keep native vertical scrolling on long answers. Offer a reachable swipe area above the buttons for all four directions, including while the answer is scrolled. Tap that area to discover the mapping. Avoid capturing the platform's edge gestures, pinch zoom, audio controls or disclosures.
- Bind a swipe to the visible account, card, revision and face. One gesture can cause at most one action. Use the existing atomic review, undo, scheduling and privacy paths. Never count a pause as an answer. Translate the gesture guide, feedback, warning and setting into English, Brazilian Portuguese, Spanish and French.
- Verify the mapping, release threshold, scroll behavior, accidental-input guards, cancellation and consent persistence in the installed app. Test account changes, a failed local write, fast repeated cards, a missing connection, text enlargement and reduced motion. Reconfirm behavior with physical touch, VoiceOver and TalkBack before release.
