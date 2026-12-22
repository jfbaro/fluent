# 0225 Help people move without cutting off an installed phone

**Status.** Superseded by [0500](0500-each-site-has-one-address.md): the old addresses go off and the notice is
removed. The original decision follows.

Accepted on 18 December 2026. Amends point 4 of 0123 now that account saving
works. A redirect would break old service workers and leave progress behind.

Only the two old Workers with the right public address mark their HTML.
After the first screen, offer the matching new address on an online launch.
Keep the old copy usable. Let the learner save or back up and check their
progress in the new copy before removing anything. Never forward a link,
cookie, code or private data. Count notice displays under the usual sharing
choice. This is a lower bound on displays, not a count of people.

Keep both Workers, callbacks, storage and update paths. To withdraw the
notice, publish a newer generation without the marker. Keep the current
data readers. Rehearse on staging at the release step.

With the alert and word fitter, launch measures 135 KB and all learner
scripts 201.9 KB compressed. Allow 135.25 and 202.25 KB. The sheet travels
with sign-in and costs a signed-in learner no extra request on the new site.
