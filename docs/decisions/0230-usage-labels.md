# 0230 One bar per name in Usage

Accepted on 18 December 2026. Extends 0078.

Different release IDs can appear under the same generation in local history.
Usage used the generation as a row key twice and never finished opening (R245).
Add the counts for each displayed name before calculating its share. Keep the
order of first appearance. The chart no longer distinguishes IDs that share a
name. The original records and the JSON export still do.
