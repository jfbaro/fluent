# 0260 Optional own photo on this phone

**Accepted, 18 December 2026.** Amends 0152. The same pencil on the Settings circle now opens a sheet
with Choose photo, Change photo and Remove photo above the initials field. The photo is the only
thing that changes: the initials stay as the fallback, and the address and status still open Account.
Nothing asks for a photo anywhere else.

The photo is kept on this phone only. The learner picks a picture, the app cuts the middle square,
shrinks it to 256 pixels and saves it as a JPEG of about 20 KB in the local database, under its own
key next to the initials. That needs no new store and no database version, so every phone that
already has Fluent keeps its data and keeps updating. The photo is not part of settings, backup,
progress sync or usage reports (0044, 0114, 0115, 0116), never reaches the server, and no Admin
screen can show it. Another phone gets the initials. Clearing local data removes it.

Changes in the sheet apply when the learner taps Save. A picture the browser cannot read leaves
the current avatar as it was and shows a short message. The picture is read and shrunk in the
browser, so choosing a photo works offline. Settings reads the key only when it opens.

The code and the four translations add 0.8 KB to the launch scripts, 0.1 KB to the styles and 3 KB to the offline release.
Budgets rise to 136.5 KB for launch scripts, 205.5 KB for all scripts, 14.25 KB for styles and 5,205 KB for the offline release.
