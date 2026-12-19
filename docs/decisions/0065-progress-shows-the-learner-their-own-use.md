# 0065 Progress shows the learner their own use: target, time, days, a new-cards suggestion, what comes up, the hardest five

**Status.** Accepted, 13 December 2026. Amends [0023](0023-learner-profile-on-the-phone.md). Amended by
[0104](0104-progress-charts-line-up.md): Coming up starts the day after today, bars show their numbers, and Hardest for
you shows meanings instead of a count per row.

**Context.** [0023](0023-learner-profile-on-the-phone.md) built a learner profile on the phone and left showing it for
later, once a mockup existed. The owner asked whether a learner looking at their own use could help them too. A
mockup of the whole Progress screen (`docs/design/mockups/day/25-progress-whole.png`) was approved without the row
for the usual study hour and its reminder offer.

**Decision.** Progress gains five things, all computed on the phone from the review log, the card states and the
stored usage days. None of it is uploaded.

- **Your target.** Under Scheduled recall, the retention target from Advanced, so recall can be read against it.
- **Time studied and Days studied** in Activity. Time is the time from one rating to the next, at most two minutes
  per card; after a break of five minutes or more (a new session) a card counts only its own answer time. Days
  studied is shown for 7 and 30 days, not for Today.
- **A new-cards suggestion.** When the profile suggests a different number of new cards per day, a card says why
  in one sentence (the plan is finished nearly every day and recall is on target, the plan is finished on fewer than
  half the days, or recall is clearly below the target) and offers **Try N a day** and **Not now**. Try changes the
  setting and rebuilds today's plan at once. Not now keeps that suggestion away for 14 days; a different suggestion
  can still come. The rules are 0023's, except that a suggestion is always one of the choices Settings offers (0, 5,
  10, 15, 20, 30), never below 5. Three counters with no number in them say whether it helps: `suggestion.shown`,
  `suggestion.accepted` and `suggestion.dismissed`.
- **Coming up.** Reviews due on each of the next 7 days, today first and drawn lighter than past activity. A card
  already overdue counts today. New and hidden cards are left out.
- **Hardest for you.** The five expressions missed most lately, by the same measure Listen uses to choose its list
  (the first rating of each of a card's last five rated days). Each row says how often it was missed and opens the
  card in Library. The measure now lives in one module, `apps/learner/src/lib/study/difficulty.ts`, used by both.

**Not chosen.** The usual study hour and a reminder offered at that hour: the owner left reminders as they are. A
streak: it punishes a missed day and adds nothing to recall. A comparison with other learners: it would need their
data on the server. A recall chart over time: Estimated recall and its 30-day change already answer it.

**Amends.** [0023](0023-learner-profile-on-the-phone.md): its Next is done for recall against the target and the
suggested daily limit; the usual hour stays in the profile, unused.

**Consequences.** The profile's suggestion now carries its reason. Settings' new-card choices are one list in
`packages/shared/src/fsrs-settings.ts`, read by Settings and by the suggestion, and both change the number through
one call (`study.setNewPerDay`) that also rebuilds today's plan.

**Size.** The meaning of each usage counter, text only the admin shows, moves out of the learner's scripts into
`packages/shared/src/usage-notes.ts`, which saves 2.4 KB gzipped on every launch. With that, Progress and the
statistics of 0064 add about 2 KB gzipped to the launch scripts and 4 KB to all scripts. The learner's scripts are
115.2 KB at launch and 131.4 KB in all, within the budgets of 118 and 136 KB.