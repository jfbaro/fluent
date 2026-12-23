# 0584 The privacy policy is a file, not part of the Worker

**Accepted** on 23 December 2026. Amends [0028](0028-google-testing-until-privacy-page.md) and refines
[0536](0536-the-worker-leaves-certificates-out.md).

The Worker carried the whole privacy policy in four languages: 25 KB of text that every new copy of it read before
its first answer, for a page few people open. It was the largest file of our own in there, and the Worker was at the
end of its size budget.

The build now writes one file per language into the Worker's static assets, from the same fixed strings
(`worker/src/privacy-policy.ts`). `/privacy` picks the language as before and answers with that file. The address, the
words and the look are the same. A browser that already has the page asks whether it changed and is answered 304, as for
the other static files; before, it downloaded it every time.

The size budget of the Worker goes down with it, so the room is not filled by accident. Static assets cost nothing on
the Free plan, and the Worker still answers the address itself: one request, as before.
