# 0487 Explain failed staging reads without exposing the response

**Accepted.** Extends [0246](0246-staging-response-checks.md).

The [learner](https://github.com/jfbaro/fluent/actions/runs/50831674148/job/156880586323)
and [Admin](https://github.com/jfbaro/fluent/actions/runs/50833472956/job/156886494803)
checks failed at different times. Neither log distinguished a refused
session from an unavailable service.

Keep the role and fixed path. Add only the numeric HTTP status or a fixed
description of a missing or invalid response. Never log response text,
headers, exceptions or credentials. Stop at the first failed read.
