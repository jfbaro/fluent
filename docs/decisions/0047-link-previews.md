# 0047 A shared link shows a close-up of a study card

**Current scope.** The single English preview is superseded by [0211](0211-share-fluent.md). The preview still
uses separate images outside the offline release.

**Status.** Accepted. Recorded on 13 December 2026. The image moved to the card's front with
[0059](0059-card-turns-both-ways.md), which leaves the expression to the front.

**Context.** When someone pastes Fluent's address into WhatsApp, LinkedIn or any other app, that app reads the page
to build a preview: a title, a line of text and an image. Fluent's page had no preview tags and its `robots.txt`
turned every robot away, so a shared link showed a bare address. The owner wants the preview to say at a glance that
Fluent is for people whose English is already good, with an image taken from the app itself. It must work in every
app that builds previews, and the image must be tiny so it always loads.

**Decision.**

- **Tags.** The learner page carries the full Open Graph set (title, description, type, site name, locale, address,
  and the image with its type, size and description), X's `summary_large_image` card, and a plain description.
  Those are what WhatsApp, LinkedIn, Facebook, iMessage, Telegram, Slack, Discord, Signal, X and the rest read.
  They are written once, in `tools/release/link-preview.mjs`; the install manifest uses the same description.
- **Copy.** English only, because preview services read it and the app never shows it. Title "Fluent: for English
  that's already good". The description names what is inside: 2,700 idioms and expressions, each with its
  meaning, a real example and audio, and spaced repetition.
- **Image.** A close-up of the study card for "in the same breath", front face (the expression, its player, and
  Missed it and Knew it), drawn by the app and placed on the app's accent colour, 1200 by 630.
  `npm run render:link-preview` renders it from the running app, so it follows the card's look; run it again when
  that look changes. It is a 16-colour PNG of about 11 KB, kept under a 60 KB
  budget by `npm run check:size`. PNG, not WebP, because some preview services do not read WebP, and PNG keeps text
  edges clean where JPEG blurs them.
- **Addresses.** Previews need absolute addresses, and a release does not know where it will be served. The tags
  carry `__FLUENT_ORIGIN__`, and the Worker writes the origin of the request in its place. The image is
  content-addressed like every published file, so a new image gets a new address and previews never show a stale
  one. Phones never download it: it is published with the release but left out of the inventory.
- **Robots.** Any service may read the learner page and the preview image, including preview services nobody
  listed. The page says `noindex`, so search engines can read it but do not list it, which keeps Fluent out of
  search results as before. Crawlers stay out of the API, the admin, `/privacy` and the R2 objects, which would cost
  reads ([0019](0019-cost-ceiling.md)).

**Consequences.** Every published release carries one more object of about 11 KB in R2. Preview services cache what
they read, often for days, so a changed title or image shows in new shares only after their cache expires or after
the address is checked again in their own tools (LinkedIn Post Inspector, Facebook Sharing Debugger). Showing Fluent
in search results later means removing the `noindex` tag; nothing else changes. Share Fluent
([0044](0044-share-fluent.md)) shares the same address, so what it sends shows this preview.
