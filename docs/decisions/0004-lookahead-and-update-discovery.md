# 0004 Two-card lookahead and background update discovery

**Amended by** [0055](0055-updates-reach-an-app-left-open.md): the app also looks when it comes back to the front or
online, and opens a ready release when the learner comes back to study after five minutes away.

**Decision.** The learner prefetches audio for the current card and the next two likely cards (Cache spec 9.3).
The service worker checks the public entry point in the background after launch and when the app resumes,
stages a new release, downloads only missing objects, and switches at the next launch. Advanced settings
has a manual "Check for updates".

**Replaces.** The earlier product guide's three-card lookahead and its twelve-hour eligibility window for updates.

**Why.** The Cache spec is the newer owner document and says not to change the two-card window silently.
A time gate adds delay without protecting anything once updates are staged and switched atomically.
