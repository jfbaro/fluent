# 0147 The code email: its header, tracking, no copy button, and the number keyboard

**Status.** Accepted. Recorded on 15 December 2026. Amends [0121](0121-sign-in-emails-for-mail-apps-that-find-codes.md)
(which left the `OTP-Token` header out) and [0107](0107-resend-emails-sign-in-codes.md) (tracking on the sending domain).

## Amendment on 18 December 2026

Keep the verification label in the subject and make it the first visible line in both
parts. Put six consecutive digits on a line of their own, with the same heading above
in plain text and HTML. Remove the hidden duplicate and spell out ten minutes.
Only CSS spaces the digits. Keep the one-time header, no links or images and no
tracking. This replaces the preview and first-line guidance below and in 0121.

The message must work on its own. Only a delivered message can show whether Gmail
offers Copy code. Check both parts and authentication in Show original, then the card
in the app. See the [email checklist](../operations/deploy.md#email-codes-through-resend-decision-0107).

## Original decision

**Context.** The owner sent a research note on what to put in an email so that Gmail shows "Copy code" and other
mail apps can fill the code in, and asked which of its points make sense and are not done yet. Point by point:

- **Already so** ([0107](0107-resend-emails-sign-in-codes.md), [0121](0121-sign-in-emails-for-mail-apps-that-find-codes.md),
  [0124](0124-open-the-mailbox-from-the-code-screen.md)): one code of six digits in a row, spaced only by CSS; a
  plain-text part with the same code on its first line, beside the HTML; "verification code" said before the code in
  every language; no other long number, no link and no image; the code field has `autocomplete="one-time-code"` and
  `inputmode="numeric"`; a steady sender (`auth@fluent.barolab.dev`) on a domain verified in Resend, with its SPF and
  DKIM records, and a DMARC record kept in Cloudflare.
- **Tracking.** Resend can add a 1 pixel image to an email (open tracking) and rewrite its links (click tracking). Both
  are off unless a tracking subdomain is set up and verified on the sending domain. Checked on 15 December 2026 in the
  Resend dashboard: `fluent.barolab.dev` shows "Enable tracking metrics" with a Configure button, which means none is
  set. The email has no link, and an image would break its promise that nothing is fetched when it is opened.
- **The `OTP-Token` header** ([draft-goto-otp-token-01](https://www.ietf.org/archive/id/draft-goto-otp-token-01.html))
  is still an individual draft that no mail app or browser reads (Resend and Postal say so; Gmail's button works from
  the text of the email, by guesswork). Resend sends custom headers through the `headers` field of its API and has
  shown this header as an example, so sending it is possible and harmless to anything that ignores it.
- **A last line such as `@fluent.barolab.dev #482916`** is the format for codes sent by text message: Apple documents
  it only for SMS ("Enabling AutoFill for domain-bound SMS codes") and so does the WICG's draft. Nothing says that Mail
  or Gmail read it from an email. It would also bind the code to the wrong address in the owner's note: the address that
  counts is where the code is typed (`fluent.barolab.dev`, or `fluent.jfbaro.workers.dev` for a phone installed from the
  old address, [0123](0123-fluent-has-its-own-address-and-the-old-one-stays.md)), never the sending domain's.
- **A "Copy code" button in the email** cannot work. Copying needs JavaScript, and mail apps do not run it: a button
  in the email can look like one but copies nothing. The one thing that would work is a link to a page that copies when
  opened, which needs the code in the address (kept in browser history and server logs), gives the email a link to a
  sign-in page (the thing 0107 keeps out, so the email cannot be mistaken for a fake one) and sends the learner to a
  browser to copy what is already on screen. CSS that selects the whole code with one tap (`user-select: all`) is
  listed as unsupported in Gmail, Outlook and Yahoo and only partly in Apple Mail, where `all` does nothing on iOS
  ([Can I email](https://www.caniemail.com/features/css-user-select/), tested in February 2024), so it cannot be relied
  on. What does work: the code is one run of digits,
  so a double tap or a long press selects all of it; Gmail's own "Copy code" button in its Android and iPhone apps;
  and the code suggested above the iPhone keyboard when Mail holds the email.
- **A button only for Gmail does not help.** No mail app runs JavaScript, Gmail included: its "Copy code" is added by
  the Gmail app itself, not by anything in the email. And an address does not say which app opens the email: a Gmail
  address can be read in Apple Mail or Outlook, and a company address can be on Gmail
  ([0124](0124-open-the-mailbox-from-the-code-screen.md) says the same of custom domains).
- **The code field** already asked for the number keyboard (`inputmode="numeric"`, `autocomplete="one-time-code"` for
  the code suggested above the keyboard, text of 16px so iOS does not zoom in) and keeps only digits, wherever they
  come from: a dash or dot key on an Android keyboard, a letter from a hardware keyboard, a pasted line of the email
  (R111). It has no `maxlength`, which would cut a pasted "482 916" before the space is dropped. New: the keyboard's
  action key reads "done" (`enterkeyhint="done"`).
- **The code stays in the subject.** The research notes that a subject shows on a lock screen. That is why it is there:
  a learner can read the code from the notification without opening the email. It works once, for ten minutes, for
  one address.

**Decision.**

- **Each sign-in email carries `OTP-Token: "482916"; origin="https://fluent.barolab.dev"`**, with the address the
  learner asked for the code at (the Worker's own address for that request, so a phone on the old address gets its own),
  once per email as the draft requires. It is sent only when that address is exactly an https origin (lowercase, no
  path, no default port) and the code is only digits; otherwise the email goes without it. The code stays in the
  subject, the text and the HTML, for every app that does not read the header.
- **The header can never keep a code from arriving.** If Resend refuses an email that has headers with a 422, the one
  retry sends it without them, under a second idempotency key (the same key with another body is refused).
- **`npm run email:test` takes `--origin`**, so the header can be seen in the email's original source (Gmail: three
  dots, Show original). Resend may deliver the name as `Otp-Token`; header names do not depend on case.
- **No "Copy code" button, and no link, in the email.** If a mail app ever documents a way to offer one, it is
  decided then.
- **The code field gets `enterkeyhint="done"`**, and a browser test keeps its keyboard, its 16px text and its digits only.
- **No tracking on the sending domain, ever.** The deploy guide says so; turning it on is a decision first.
- **No `@domain #code` line.** If a mail app is ever documented to read it from an email, it is added then, with the
  address where the code is typed.

**Consequences.** Nothing changes for a learner today: the header is read by no one. It is there for the day Gmail,
Apple Mail or a browser reads it, which then binds the code to the address it was asked for. That the Gmail apps show
"Copy code" for these emails cannot be proved from here; the owner sees it on a phone, in the inbox list under the
subject. Where it does not appear, the cause is Gmail's own guesswork, which nothing in the email can force.
