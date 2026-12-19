# 0121 Sign-in emails for mail apps that find codes

**Status.** Accepted. Recorded on 15 December 2026. Amends [0107](0107-resend-emails-sign-in-codes.md) (the sign-in
email's wording and how its code is written). Amended by [0147](0147-the-code-emails-header-and-tracking.md) (the
`OTP-Token` header is now sent).

**Context.** Two mail features save a learner from copying a code by hand:

- **Gmail's Copy code.** Since September 2026 the Gmail apps for Android (2026.09.07) and iPhone (6.0.260907) show a
  "Copy code" button under the subject of a verification email in the inbox list. Gmail on the web does not. This is
  confirmed by the press that tested it ([9to5Google](https://9to5google.com/2026/09/19/gmail-copy-code/),
  [Android Authority](https://www.androidauthority.com/gmail-copy-2fa-codes-inbox-3713263/)). Google has published
  nothing for senders: what Gmail looks for is not documented, and Resend
  [describes it](https://resend.com/blog/the-future-of-email-verification) as heuristics.
- **AutoFill from Mail.** Since iOS 17 and macOS Sonoma, Safari offers a code that arrived in Apple Mail for a field
  marked `autocomplete="one-time-code"`, as Fluent's code field is. Apple documents a format only for codes sent by
  text message, not by email.

The owner asked to write the email for these features: "verification code" said plainly in the subject and body in
every language, the code's digits kept together in the HTML with CSS spacing them, a plain-text version, and the
`OTP-Token` header only if it is supported and fits. Until now the HTML showed the code as "482 916" with a space,
and the copy said "sign-in code" ("código de acesso", "código de acceso", "code de connexion").

What is confirmed and what is not: both features exist. What triggers them is not published, so the choices below
follow what verification emails that these apps recognise have in common: one code, named as a verification code,
six digits in a row, near the top, in the plain text and the HTML alike. Whether Gmail recognises a code in
Portuguese, Spanish or French copy is not known.

The `OTP-Token` header ([draft-goto-otp-token-01](https://www.ietf.org/archive/id/draft-goto-otp-token-01.html),
September 2026) is an individual Internet-Draft by two authors at Google, adopted by no working group, which expires
in March 2027 unless renewed. It binds the code to the site where it is typed:
`OTP-Token: "482916"; origin="https://fluent.jfbaro.workers.dev"`. As of December 2026 no mail app or browser reads
it (Resend and Postal both say so), its security section is still to be written, and in one published test Resend
sent the name as `Otp-Token` and DKIM did not cover it.

**Decision.**

- **The subject says it**: "482916 is your Fluent verification code" ("é o seu código de verificação do Fluent",
  "es tu código de verificación de Fluent", "est votre code de vérification Fluent"). The code stays first, so a
  notification shows it. Anyone who sees that notification sees the code; it works once, for ten minutes, for that
  address only, as before.
- **So do the heading, the line above the code and the inbox preview**: "Your verification code", "Enter this
  verification code in Fluent to sign in.", and a preview of "Your verification code: 482916. It expires in 10
  minutes and works once."
- **The code is six digits in a row everywhere**, also in the HTML, where `letter-spacing: 0.25em` spaces them out.
  It is the only long number the email shows: the screen-reader label with spaced digits is gone, and Fluent's tick
  is the character ✓, not a numbered entity. The preview repeats the code; nothing else has three digits or more.
- **The plain-text part opens with the code**: "Your verification code: 482916", then what to do, when it expires and
  what to do if you did not ask for it.
- **A new sentence tells the learner never to share the code**, in every language.
- **No `OTP-Token` header for now**: nothing reads it, and the draft may change. (Changed the same day by
  [0147](0147-the-code-emails-header-and-tracking.md): the header is sent, since it harms nothing that ignores it.)
- The look does not change: the same colours, mark, layout and dark setting, nothing to click and no image to fetch.
  Pasting a code keeps accepting spaces and dashes (R111), since other apps still show codes in groups.

**Consequences.** Unit tests in `worker/src/mail/emails.test.ts` keep the wording in all four languages and the single,
unbroken code. Whether Gmail shows Copy code cannot be tested here: the owner checks it on a phone, in the Gmail app,
after a real sign-in email (the inbox list, under the subject). If it does not appear for Portuguese, Spanish or
French emails, the next step is to try the English words beside the code, which is a guess, not documented
behaviour.
