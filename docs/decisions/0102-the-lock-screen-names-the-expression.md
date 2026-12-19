# 0102 The lock screen names the expression playing, over the app icon as a full square

**Status.** Accepted. Recorded on 14 December 2026. Amends the lock screen text of
[0051](0051-listen-plays-one-recording.md).

**Context.** Since 0051, Listen gave the lock screen and the phone's media controls neutral words, "Listen" by
"Fluent", and no picture. On 14 December 2026 the owner listened on an iPhone and found two things on the lock screen:
the picture was the app icon with white corners, because with no picture of its own Safari showed the standard icon,
rounded on a see-through square; and the words never changed, so a glance at the phone did not say what was playing.
The owner asked for the expression playing.

**Decision.**

- **The title is the expression playing.** Before the first expression, during the introduction, it is "Listen" in
  the interface language. The second line is Fluent, and the album, which some phones show, is "Listen" in the
  interface language. The title changes as each expression starts, also on the lock screen, and with Previous, Next
  and the list sheet. The meaning is never shown there, so the learner can still try to recall it.
- **The picture is the app icon drawn as a full square**, 1024 pixels, in a few colours (about 12 KB). The phone
  rounds its corners itself, as it does for the Home Screen icon. `npm run icons` draws it
  (`apps/learner/src/assets/icons/listen-artwork-1024.png`), and it is part of every release, so it works offline.
- The words and the picture come from one function, `lib/listen/listen-lock-screen.ts`.

**Consequences.** Someone who sees the learner's locked phone sees the English expression being practised, never its
meaning. The first setup downloads 12 KB more. A browser test checks the title follows the expression and that the
picture is an opaque square (R106); Chrome shows it in the test, and only a real iPhone shows the lock screen itself.
