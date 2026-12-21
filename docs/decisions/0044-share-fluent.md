# 0044 Share Fluent with friends, and report an issue

**Current scope.** [0462](0462-private-issue-reports.md) replaces the GitHub form with a private
editor in Fluent and retains the separate tap under [0150](0150-issue-attempts.md). Sharing follows
[0211](0211-share-fluent.md) and the invitation rules in [0214](0214-member-invitations.md).

**Status.** Accepted. Recorded on 13 December 2026.

**Context.** Fluent runs full screen from the Home Screen, so the browser's own share button is out of reach. The
owner asked for an easy way to send Fluent to one or several friends: always findable in Settings, and offered in
the learner's face only once, at a happy moment such as a heavy day with most cards right. He pointed to the group
at the end of Chrome's menu (Report an Issue, Help, Share Chrome: rows with an icon on the right) as the pattern.

**Decision.**

- **Settings › About.** A group at the end of Settings with two rows, each with its icon on the right: Report an
  issue and Share Fluent. Help is left out until there is help to show; the swipe guide already has its own row.
- **Report an issue** opens a new issue on the public GitHub repository, from the bug form, with its device field
  filled in: kind of phone, Home Screen app or browser tab, the release shown in Advanced, and the browser's user
  agent. Never cards, progress, notes or the account. The owner chose GitHub over a form inside Fluent or an email
  address: nothing to build on the server and no address made public, at the cost of needing a GitHub account.
- **Share Fluent, two places.** The Settings row, and an invitation on the All done card, "Enjoying Fluent?", with
  Share Fluent and Not now. Both call `shareFluent` in `apps/learner/src/lib/share.ts`.
- **The phone's share sheet.** `navigator.share` gets the title Fluent, one line in the interface language written
  as the learner talking to a friend ("I've been using Fluent to polish my English. I think you'd like it."), and
  the address Fluent was opened from with a trailing slash: https://fluent.jfbaro.workers.dev/ in production, the
  same address the link preview tags use. The learner picks WhatsApp, Messages or any other app, and one or more
  people there. Where there is no share sheet (Firefox on a computer, some in-app browsers), the address is copied
  and a toast says "Link copied". If copying fails too, the toast shows the address.
- **When it invites.** Right after the learner finishes the day's plan during a visit, not on opening Fluent onto
  a plan already done, and only after a strong day: at least 30 ratings today, at least 10 of them on cards seen
  before, at least 4 in 5 of those not missed, and ratings on at least 3 different days. A first sighting of a
  card is neither right nor wrong. The numbers are constants in `share-invitation.ts`.
- **Once per phone.** The invitation is marked as shown the moment it appears (`shareInvited` in the
  `fluent.prompts` localStorage entry, with the other once-per-phone prompts of
  [0024](0024-home-screen-and-reminders.md)). Whatever the learner does next, it never comes back on that phone.
  Settings keeps the row.
- **Never stacked.** All done makes at most one offer per visit. The reminder offer (0024) comes first; the
  invitation waits for a later strong day. It never shows while the Add to Home Screen note is on screen, and
  never during study.
- **What is kept.** Daily counts in usage statistics ([0011](0011-usage-statistics.md)): `share.settings`,
  `share.invitation`, `share.offered`, `share.notNow`, `share.sent`, `share.cancelled`, `share.copied`,
  `share.failed`, and `report.opened`. Nothing else leaves the phone: no referral code, no tracking parameter in the link, no record of
  who was invited.

**Why.** A learner who keeps coming back and just had a good day is the one most likely to be glad to recommend
Fluent, and least likely to be annoyed by the question. The phone's share sheet already knows the learner's apps
and contacts, so sharing with several friends takes a few taps and Fluent needs no new screen or permission.

**Not a social feature.** [0037](0037-what-fluent-does-not-do.md) still holds. Fluent hands a link to the phone; it
has no friends list, no in-app invitations and learns nothing about who received the link.

**Consequences.** One more prompt in the app's life, shown at most once per phone. Whether the thresholds are right
shows in usage statistics (`share.offered` against `share.sent`); changing them needs no new record.
