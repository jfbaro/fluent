# 0420 One page says how Fluent works as an app, and where it stops

Accepted on 20 December 2026. Applies [rule 65](../commandments.md#12-sustained-performance) and
[rule 66](../commandments.md#12-sustained-performance) to the story of Fluent as a progressive web app.

Jean asked for documentation that tells the project's story, including its limits and above all its PWA
optimisations: caching, offline first, updates, library packs, the install flow and HTTP/3. Each of these already had
a decision, a rule or a register entry, but no page put them side by side, and no page listed what the platform does
not allow.

**Decision.**

- [`docs/architecture/pwa.md`](../architecture/pwa.md) is that page. It has one table per area (install, offline
  first, caching, updates, library downloads, network, feeling native), a table of known limits with where each is
  handled, and the list of what has not yet been seen on a real phone.
- It points to the decision or rule that owns each fact and copies no number from them. Sizes stay in
  `budgets.json`, measurements stay in their decisions.
- The README links it under "How it is built" and lists the main limits in a few lines.
- A change that adds, removes or works around a platform behaviour updates the page in the same pull request, as
  the system diagrams are (rule 58).

**Cost.** One more page to keep current. It holds no numbers of its own, so most changes leave it untouched.
