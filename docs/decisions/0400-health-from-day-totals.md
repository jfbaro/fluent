# 0400 Admin › Health reads one group a day, and the usage export comes in pages

Accepted on 20 December 2026. Amends [0116](0116-faults-reach-admin-health.md) (how Health counts phones) and
[0237](0237-admin-analytics.md) (Health joins the counts kept as reports change). Keeps 0011, 0069 and 0236.
Amended by [0570](0570-usage-in-the-learners-store.md): the learner's store works out what a report changes, no longer a trigger in
D1, and the export goes by pages of 50 people.

**Context.** The owner asked whether the admin still works with a million active learners. Overview and Usage already
read small groups of totals (0237). Health did not. Each time it opened, it read every phone report of the period and
added them up in the Worker. Measured in Node, that costs 14 to 37 µs per stored report. The free plan allows 10 ms
of CPU per request, so a 30-day Health page would fail with about 20 learners a day who share statistics, and a 7-day
page with about 90. The usage export did the same, and returned every report in one answer.

**Decision.**

- Migration 0016 keeps one `health` group a day in `admin_counts`, changed as reports arrive, with the same signed
  change rules as 0014: a revised report removes what it added before, an account's removal takes its open days with
  it, and a day closed by cleanup keeps its group. Each group holds, by release and by browser and system: reports,
  launches, launch-time bins, frames, late frames and faults by kind (with what the older counters counted beyond
  them, as before); and for each fault: how often, on which releases and browsers.
- Each phone's latest report also names its release generation, browser and system, and its storage. These ride with
  the labels 0237 already keeps for a phone's latest day, so Health counts each phone once.
- Health reads at most 90 groups, the last 30 days of phone labels and the fault counts of days closed before 0016.
  It never reads a phone report.
- **Phones, counted once.** A release or a browser shows the phones whose latest day in the period ran it. Before,
  a phone that updated during the period counted for both releases. A fault shows **phone-days**: a phone counts once
  for each day it met the fault. Counting distinct phones per fault over any period would need a row per phone and
  fault, which grows with learners; phone-days do not.
- A 90-day page now shows launches, frames and faults by browser for all 90 days, not only the last 30, for days closed
  after 0016. Days closed before keep only fault counts by release, as before.
- The usage export answers a page of at most 1,000 reports, oldest day first, through the day index, and copies each
  report's stored JSON without parsing it. `next` names the following page. The admin's Export JSON button reads every
  page and saves the same file as before, under the same name.

**Consequences.** Opening Health costs the same for a dozen learners or a million: 10 D1 rows on the
1,000-account fixture, up from 8. With 7 and 30 days, every figure but the phone counts equals the old page, checked
on a month of varied reports with revisions, deletions and closed days (`tools/quality/admin-health.test.mjs`).

Keeping the group costs each report written. Measured on local D1 with a fault in the report: a new report reads
323 rows and writes 26, up from 139 and 23; a revision reads 599 and writes 13, up from 189 and 9. D1 counts the rows of
the small lists the trigger builds. On the free plan the 100,000 rows written a day stay the first D1 limit (about
3,800 new reports a day instead of 4,300). On the paid plan, at a million reports a day, the extra reads stay inside
the 25 billion a month it includes, and the 3 extra writes a report cost about US$90 a month (US$1 per million rows),
beside about US$640 for the 23 rows a report already writes. The action budget for the first sign-in rises from 240 to 390 rows read and from 53 to 57 written.
Measured on main 8077c1b and on this change in the same container: 203 to 352 rows read, 53 to 57 written. GitHub's
runner read 34 rows more than the container on main, so the budget expects about 386 there; the next Full run confirms
it. Admin › People reads 53 rows instead of 1,001 (decision 0401).

Exporting a month for a million daily learners still means about 30,000 pages: the export stays a tool for small
samples.
