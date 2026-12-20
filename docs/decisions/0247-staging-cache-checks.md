# 0247 Check the cache policy in the same staging sample

**Current scope.** [0431](0431-weekly-security.md) requires evidence in both Full and Weekly security.

Accepted on 18 December 2026. Extends 0246.

Use Nuclei's file protocol on the authenticated API response headers from
the five labelled reads. Require each account response to forbid storage.
Keep a local control without that protection and prove that each file was
read. A missing protection is High. A tool error or incomplete result also
stops Full.

This avoids giving another tool account credentials, sending more requests
or loading a changing set of third-party templates. It checks one named
policy. It cannot measure what a remote cache actually kept.
