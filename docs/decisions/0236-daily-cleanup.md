# 0236 Close each usage day once

**Accepted.** Implements 0140 and amends 0011, 0066 and 0150. Amended by [0481](0481-fault-reports.md): fault
reports go after 7 days, and Clean up now in Admin › Health runs the cleanup at once. Amended by
[0570](0570-usage-in-the-learners-store.md): reports live in each learner's store and a day is no longer closed, so the
rules below about closing and return dates are history; the 31 days and 13 months stay. Amended by
[0573](0573-long-lists-in-slices.md): small rows go 5,000 at a time. The phone and
Worker accept usage up to 30 UTC days old. Keep the extra day in section 12 to
let the last upload finish. Exports and identifiable views stop at 30 days.
Delete raw rows older than 31 days only after writing the anonymous total.
Keep totals 13 calendar months. A closed day is immutable. Replacing it after
a partial delete would count just the remaining phones. Close it and record
return dates in the same transaction. Keep the last study date and day count
for the stopped list. The phone still has its own local profile.

Expire issue attempts after three calendar months, clamping to the month's
last day. A GitHub submission stays with GitHub. Start after reminders at
06:00 UTC. Bound the work, lease each run, and count each slice's changes
in its transaction. Keep 90 days of runs. Health warns after 48 hours.
A missed run catches up from dates. The one-hour invitation network hash
still clears throughout the day. Progress cleanup stays in its own account
transaction (0233 and 0234). No central process reads learners' answers.

The first build measured 70.7 KB of compressed Admin scripts, above 70.25 KB.
The four sets of labels, the warning and a breakdown by data type are confined
to Admin. The final build measured 70.9 KB. Allow 71.25 KB there and leave all phone budgets unchanged.
