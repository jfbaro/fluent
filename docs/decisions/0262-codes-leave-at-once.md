# 0262 A code leaves at once, proven on Cloudflare's runtime

Accepted on 18 December 2026. Amends 0240 and restores the rule of 0154.

On staging generation 27 no code was emailed. The call to Resend asked for
`redirect: 'error'`. At the sites' compatibility date Cloudflare's runtime
throws on that value before sending anything. The mail module took it for a lost
reply and kept retrying. Study reminders, owner alerts and Admin totals used
the same option. The tests replaced `fetch`, so none of them could notice.

- Use `redirect: 'manual'` in the Worker. A redirect comes back as an answer
  that is not ok, so a key or a code never follows it. This needs no
  compatibility flag and no new difference between the two sites.
- Run each outside call in Cloudflare's own runtime in the unit tests, with the
  compatibility date of `worker/wrangler.jsonc`.
- A retry that is not due yet no longer sends other people to the queue. Only
  mail that is ready to go now is ahead of a new code.
- Answer as soon as Resend accepts the code. Record the delivery after the
  answer. If that record is lost, the minute tick repeats the same key, which
  Resend delivers once, and the code starts its ten minutes.
- Log the kind of each failed attempt, such as `TypeError` or
  `429 rate_limit_exceeded`. Never log a message, an address or a payload.

On a normal day the reservation shares the write that saves the code, and
nothing else comes before the email or after Resend's answer. The queue is for
more than one code a second on staging and more than seven in production.

Amended on 18 December 2026 (R273 and R274), after the crowd test (0263).

- Resend keeps one key per request, and a batch is one request. Mail that
  may have reached Resend (no answer, a server error, or the same key still
  being handled) therefore goes again together, under the same key and with
  the same content, until Resend answers. New mail never joins it. It stays
  whole even when some of its codes were used meanwhile, and goes only when
  nobody in it still needs a code.
- Mail Resend refused (any other answer that is not ok) sent nothing, so it
  is free to go in any batch. After a refused header, each email goes alone
  without it, under a key of its own.
- The person may hold such a code before Resend answers. It signs in, and
  its ten minutes start then if they had not. This amends "a pending code
  cannot sign in" in 0240: a code that is still waiting in line, or that
  Resend refused, still cannot.
