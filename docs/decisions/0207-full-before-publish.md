# 0207 One complete Full run before either site changes

**Accepted.** Tightens 0178 and 0081. Check the jobs of one fresh manual CI run on the exact main commit, as well as the checks on the commit. A rerun, Light, missing budgets or a mix of green parts cannot qualify. Require the Full summary in the staging panel. A promotion also checks the current rule from main before older code can run.

The old direct publish command could send a previously built folder to a remote site without checking the commit. Reserve that command for a local Worker, with a local token. Only the checked setup and deploy paths can send a new build to a site. Production still takes the release staging passed with. Emergency rollback to objects already on a site remains separate.
