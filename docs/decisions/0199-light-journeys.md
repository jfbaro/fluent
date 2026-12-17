# 0199 Run the core journeys once in each browser

**Accepted.** Keep the 25 smoke journeys on pull requests. Light adds the backup file round trip (R207). Account sync alone cannot prove that a saved file works on a second phone. Use one npm selection for the Mac and GitHub, in a separate manual workflow so it can never count as a Full run (0178).

Remove the retry on CI and the two retries on old release setup. Generation 4 can stall during its initial download (R54). Keep the failure and trace on the first phone. Red is useful here. Replacing the phone until one succeeds would hide the problem. Keep timing samples in Lighthouse, which measure a distribution (0025).
