# 0248 Keep the current contract separate from its history

Accepted on 18 December 2026. Clarifies 0040 and 0156.

An earlier design can explain a choice long after its instructions stop working.
Keep the original decision and date. Mark a replacement at the old record and
in the numbered index. Say which part survives when only one rule changes.

Describe the code on main in the specifications, operating guide and AS-IS.
Keep proposals in TARGET and label old measurements with their scope. A binding
in the code does not prove that a site has it. Record live verification separately.

This costs a short status check when a decision changes. It preserves the reasons
behind a choice without asking an operator to reconstruct today's steps from Git.
