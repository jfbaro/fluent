# 0523 One card for Report an issue: a screenshot, the device and a draft that stays

**Accepted** on 22 December 2026, on the owner's choice among three versions of the form. Amends
[0462](0462-private-issue-reports.md) and [0491](0491-issue-reports-in-pages.md).

**Why.** The owner liked how ChatGPT's report form holds the screenshot and the words in one card, with one button and
a short privacy line. Our form was a label, a field, a note and a button, lost the words when the app closed, and
told the administrator nothing about the phone.

**Decision.**

- **One card.** The screen keeps its place in Settings (a sheet fights the iPhone keyboard). One rounded card holds the
  thumbnail of the screenshot, with a ✕ to remove it, the words ("Describe the issue and the steps to reproduce it")
  and the button that adds a screenshot. Under it: Send report and one privacy line.
- **The screenshot is a picture from the phone.** An installed web app cannot capture its own screen, and drawing the
  page into a picture needs a heavy library that often fails on iPhone and would show Settings, not the screen with the
  problem. The learner picks one (the browser asks for the Photos). The phone shrinks it to 1,280 pixels on its
  longest side and saves it again as a JPEG of at most about 300 KB, which also drops location and camera data. Nothing
  leaves the phone before Send report. One screenshot per report (the proposal said two; one is enough to start).
- **Where it lives.** In D1, as base64 text in `issue_report_pictures` (migration 0020), never in R2 (0019: R2 is not
  written outside publishing). Kept 60 days by the daily cleanup, along its own time index; the message stays 13
  months. Deleting the account deletes it. With five reports a day at most per account the worst case is small, and
  60 days bounds it.
- **Who sees it.** `GET /api/v1/admin/issue-reports/:id/picture` answers only a signed-in admin, with the bytes as
  `image/jpeg`, `nosniff`, no store and a sandboxing CSP. The server accepts only base64 that starts and ends like a
  JPEG and is at most 400,000 characters. Admin › Health shows the picture under the message.
- **App and device.** When the learner shares usage statistics, the report also names the release, platform,
  installed or in a tab, browser, system and language, the same fields the tap already carries and never the faults. With
  sharing off nothing is added. The privacy line on the screen says so in both cases and does not promise what it will
  not send.
- **A draft that stays.** The words and the picture wait in this browser (`fluent.reportDraft`) for up to a week, for
  one account only. A sent or discarded report removes them, and so does signing out. Nothing is sent in the
  background when the connection returns: a report that leaves without a tap would break 0462, and the learner may have
  changed their mind.
- **Left out.** Shake to report (it needs a motion permission on iPhone and fires by accident in a pocket) and a
  microphone (the keyboard already dictates).

**Cost.** One migration that only adds (a Worker from before it ignores both new columns), one more table, and a few
KB of learner code. The release's launch budget does not change: the form loads with the Settings screen it belongs to.
The learner styles go from 15.15 to 15.5 KB gzipped: the card, the picture tile and the button row measure 15.4 KB.
