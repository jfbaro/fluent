# 0240 Keep the code and its place in line together

Accepted on 18 December 2026. Implements 0154 and amends 0107.
[0262](0262-codes-leave-at-once.md) amends who waits, when the answer goes out, and when a code whose email may have arrived works.

The proposed 125 ms buckets allow nine starts in a rolling second. A
fallback send when a queue is unavailable also breaks the limit. Reserve
a D1 permit before each attempt. Keep it until one second after the
response, with a bounded lease for a crash. Split the eight permits between
production (seven) and staging (one) because the sites can share a Resend
team. Keep preflight mail on a separate test team. This gives up some
peak throughput. A free permit sends immediately.

Use D1 as the durable queue. Save the challenge, its encrypted email and
the reservation together. Use AES-GCM with a separate key derived from
the site's OTP secret and bind each envelope to its id. No second service
can refuse an accepted code. One leased consumer takes up to 100 at once.
A minute tick rescues interrupted work. Erase delivered or cancelled mail.
Retry with jitter for up to an hour, then record a failure. Never log
payloads. This costs temporary storage and a completion write. Measure
real provider latency, daily writes and queue depth on staging.

A pending code cannot sign in. Give it ten minutes from acceptance by
Resend. Keep both latest codes until use or expiry. Each guess spends
one attempt on each live code and one success closes both. A repeated
request while waiting keeps its place. Relay and development codes start
immediately. Retain the existing reply fields for older installations.
