# 0013 Support the creator, through Ko-fi

**Decision.** A single quiet line, "Made by Jean · Support Fluent", sits at the very bottom of Settings in caption
ink. It opens a sheet with one short note and a "Leave a tip on Ko-fi" button; a Pix key with a Copy button can be
added. Nothing appears during study, in notifications or after a session.

- **In the app.** The button opens `https://ko-fi.com/<page>` in the browser. No Ko-fi script or frame runs inside
  Fluent, so the Content Security Policy and offline behaviour are unchanged. The page name and the optional Pix key
  are set in `apps/learner/src/lib/support.ts`; while both are empty the line is hidden. Opening the sheet,
  opening Ko-fi and copying the Pix key are counted in usage statistics (0011).
- **In the admin.** Ko-fi's webhook posts each payment to `POST /api/v1/webhooks/ko-fi`. The Worker checks the
  verification token (secret `KOFI_VERIFICATION_TOKEN`; the route is off without it), stores the payment once per
  Ko-fi `message_id` in D1 `support_payments` and answers 200, which stops Ko-fi's retries. Overview shows totals
  per currency, the last 30 days and the latest 20 supporters. Kept: name, amount, currency, type, tier and the
  message only when the supporter made it public. Never kept: email or shipping details.

**Why.** The owner wants a subtle way for learners to tip, far from the daily experience, and chose Ko-fi. Ko-fi
takes cards and PayPal worldwide and tells the server about each tip, so the owner sees them next to usage.

**Confirmed (13 Dec 2026).** The owner opened the Ko-fi page `ko-fi.com/jfbaro`, so the line now shows. Pix came
with it, with a QR code: see [0080](0080-pix-in-support-fluent.md). Tips reach Ko-fi either way; the admin lists them once Ko-fi's webhook points at production and its token is
set on both sites (0077, steps in `docs/operations/deploy.md`).
