/**
 * The public privacy policy at /privacy, linked from Google's sign-in screen (decision 0022). It is served by
 * the Worker, not by the learner app, so it opens without signing in and without the app. Keep it in step with
 * decisions 0002 (learning history stays on the device), 0011 (usage statistics), 0013 (Ko-fi), 0014 (sign-up
 * protection), 0022 (Google sign-in) and 0107 (Resend emails codes).
 */

const HEAD = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Privacy · Fluent</title><style>`;

const BODY = `</style></head><body>
<h1>Fluent privacy policy</h1>
<p class="muted">Last updated 2026-12-14</p>

<p>Fluent is a small app for learning advanced English expressions. It is built to keep as little about you as
possible. This page says what reaches Fluent's server and why.</p>

<h2>What stays on your phone</h2>
<p>Your learning history never leaves your phone: which cards you studied, how you rated them, when they are due,
your progress, your private expressions and notes. Fluent's server has no way to receive them. A backup you make
is a file you keep yourself.</p>

<h2>What the server keeps</h2>
<ul>
  <li><strong>Your account:</strong> your email address, whether you are a learner or an administrator, whether the
    account is active or blocked, when it was created and last used, and the country Cloudflare reported when you
    signed up (a two-letter code).</li>
  <li><strong>Sign-in:</strong> while you sign in, a short-lived record of the code or Google sign-in (removed
    within a day), and for each device you sign in on, a session that lasts up to 180 days. Codes and session
    keys are stored only as one-way fingerprints.</li>
  <li><strong>Usage statistics</strong>, unless you turn them off in Settings › Advanced: one summary per phone per
    day with counts and timings (for example how many cards were rated and how fast the app opened), the phone's
    general settings, its browser and system with their main version numbers (for example Safari 26 on iOS 26), and
    the faults that happened: the kind of error, its one-word name and the place in Fluent's own code where it
    happened, never its message. Never which card, card text, your notes or anything you type.</li>
  <li><strong>Expressions you choose to share</strong> with the editor: the expression and meaning you sent, and
    whether the editor accepted it.</li>
  <li><strong>Tips through Ko-fi</strong>, if you leave one: the amount, the name you gave Ko-fi and your
    message if you made it public. Fluent does not keep the email address Ko-fi sends.</li>
  <li><strong>Protection against abuse:</strong> daily counts of sign-in events with nothing about who caused them,
    and short-lived limits keyed by fingerprints of addresses and networks.</li>
</ul>

<h2>Sign in with Google</h2>
<p>If you continue with Google, Fluent asks Google only for your email address and whether Google has confirmed
it. Fluent does not receive or keep your name, picture, contacts or anything else from your Google account, and
uses the address only to sign you in to your Fluent account.</p>

<h2>Who else is involved</h2>
<p>Fluent runs on Cloudflare, which carries every request and keeps its own technical logs; its human check
(Turnstile) may run on the sign-in screen. When Fluent emails you a sign-in code, Resend delivers that email: it
receives your address and the code, and keeps its own delivery logs. Google handles Sign in with Google. Ko-fi handles
tips. Fluent shows no
ads, sells nothing about you and shares nothing with anyone else.</p>

<h2>Your choices</h2>
<ul>
  <li>Turn usage statistics off in Settings › Advanced: nothing more is sent, not even the days recorded but not
    sent yet. They stay on your phone.</li>
  <li>Sign out in Settings › Account. Your study data stays on the phone for when you sign in again.</li>
  <li>To have your account and everything the server keeps about it deleted, write to the support address shown
    on Google's sign-in screen for Fluent, or ask the person who invited you. It is done within 30 days.</li>
</ul>

<p><a href="/">Open Fluent</a></p>
`;

const STYLE = `
:root { color-scheme: light dark; }
body { margin: 0 auto; max-width: 42rem; padding: 32px 20px 64px; font: 17px/1.55 system-ui, -apple-system, sans-serif; }
h1 { font-size: 2rem; line-height: 1.15; margin: 0 0 4px; }
h2 { font-size: 1.2rem; margin: 2em 0 0.4em; }
.muted { color: GrayText; margin-top: 0; }
li { margin: 0.4em 0; }
`;

export function privacyPage(): Response {
  // Joined from constants only: nothing from the request reaches this page
  return new Response([HEAD, STYLE, BODY, '</body></html>'].join(''), {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=3600' }
  });
}
