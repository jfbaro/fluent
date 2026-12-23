# Decisions

Each record states one decision, what it replaces and why. A decision here overrides any conflicting
text in the specifications. Records are numbered and never renumbered; a changed decision gets a new
record that names the one it supersedes.

Read the status column first. A partial replacement leaves the rest of the
decision in force. A date, measurement, quota or example in an older record
belongs to that decision. Use the [system diagrams](../architecture/system-diagrams.md)
for what runs on main, the [budgets](../../tools/quality/budgets.json) for current
size limits and the [operating guide](../operations/deploy.md) for release steps.
Keep existing numbers, including the gaps. See [0248](0248-current-documentation.md).

| No. | Decision | Status |
| --- | --- | --- |
| [0001](0001-one-worker-at-one-address.md) | One Worker per site for the learner, Admin and the API | Amended by 0123, 0234, 0235, 0238, 0239 and 0306 |
| [0002](0002-learning-history-stays-on-the-device.md) | Learning history stays on the device | Superseded by 0114 (amended by 0011) |
| [0003](0003-mockups-are-the-visual-authority.md) | The mockups decide visuals and copy; Night is derived from the paired study screens | Accepted, amended by 0012, 0052, 0059, 0095, 0100, 0111, 0127 and 0130 |
| [0004](0004-lookahead-and-update-discovery.md) | Background release discovery and audio lookahead | Discovery amended by 0055. Lookahead superseded by 0148 and 0226 |
| [0005](0005-audio-scope-and-format.md) | US audio for expression, meaning and example; content-addressed 64 kbps MP3 | Amended by 0046, 0092 and 0105 |
| [0006](0006-device-voice-until-recordings-exist.md) | The device voice plays until a recorded clip exists | Accepted, amended by 0092 and clarified by 0457 |
| [0007](0007-catalog-v8-1-0-is-the-published-source.md) | `candidates-v8.1.0.csv` is the published catalog | Superseded by 0085 |
| [0008](0008-sign-in-code-delivery.md) | Email codes in the learner's language, with admin relay until a sending domain exists | Accepted, amended by 0014, 0076 and 0107 |
| [0009](0009-meaning-language-and-translation.md) | Meaning language and Translate language are separate settings | Accepted, amended by 0093 and 0118 |
| [0010](0010-parked-items.md) | Parked work and items since resolved | Open in part. Domain and mail unparked by 0107 and 0123 |
| [0011](0011-usage-statistics.md) | Separate daily usage statistics from private account progress | Amended by 0015, 0023, 0064, 0066, 0069, 0116, 0150, 0236, 0237, 0480, 0483 and 0570 |
| [0012](0012-gestures.md) | Gesture guide overlay, swipe layout, edge swipe back and haptics | Accepted, amended by 0020; ratings and swipes superseded by 0030, guide removed by 0052. See 0130 |
| [0013](0013-support-the-creator.md) | Support Fluent through Ko-fi: a quiet line in Settings, tips listed in the admin | Accepted, built; Ko-fi page `jfbaro`, extended by 0080 |
| [0014](0014-open-sign-up-and-abuse-protection.md) | Sign-up controls, blocking and abuse protection | Amended by 0022, 0045, 0107, 0157, 0212, 0235, 0240 to 0243 and 0401 |
| [0015](0015-server-time-is-utc.md) | Server time is UTC. Only the learner app shows local time. | Accepted. See 0114 for account storage |
| [0016](0016-repository-ci-and-no-regressions.md) | Pull request checks and one test for every fixed bug | Repository visibility superseded by 0054. Checks amended by 0061, 0178 and 0198 |
| [0017](0017-metrics-and-alerts.md) | Phone diagnostics, service metrics and owner alerts | Amended by 0116. Alert plan superseded by 0155 and 0242 |
| [0018](0018-staged-rollout.md) | Staged rollout: a candidate release for a share of installs, promoted after weeks | Accepted for later, after 1,000 weekly active installs |
| [0019](0019-cost-ceiling.md) | Keep R2 private and serve a file with at most two reads | Amended by 0073, 0238 and 0239. See 0484 |
| [0020](0020-swipe-result.md) | What each swipe did rises from its side in the action's tone and fades; on by default, a Settings switch | Accepted, timing to confirm on phones; amended by 0052; fly into the counter by 0111. See 0149 and 0165 |
| [0021](0021-card-turns-over.md) | Show meaning turns the card over to its answer face | Accepted, extended by 0059 (a tap turns it back); motion replaced by 0100, restored by 0127 |
| [0022](0022-sign-in-with-google.md) | Sign in with Google next to email codes, collected by the app that started it | Amended by 0028, 0029, 0076, 0114, 0235, 0534 and 0535 |
| [0023](0023-learner-profile-on-the-phone.md) | Collection never stops; a learner profile stays on the phone; more study statistics uploaded | Amended by 0065, 0114, 0150 and 0236 |
| [0024](0024-home-screen-and-reminders.md) | Home Screen help, opt-in reminders and phone window guidance | Accepted, amended by 0074, 0075, 0079, 0088 and 0119; reminders amended by 0112 and 0572. See 0164 |
| [0025](0025-quality-and-security-checks.md) | Lighthouse, installability, security headers, size budgets and free security scans in CI | Amended by 0054, 0178, 0198, 0205, 0246, 0247, 0454 and 0560 |
| [0026](0026-free-tiers-only.md) | Free tiers only: no paid service while Fluent grows | Accepted, amended by 0046; one paid run of recordings in 0092; email codes through Resend from a paid domain in 0107 |
| [0027](0027-workers-dev-address.md) | Fluent lives at fluent.jfbaro.workers.dev, no custom domain for now | Superseded by 0123 |
| [0028](0028-google-testing-until-privacy-page.md) | Google sign-in stays in Testing until the privacy page at `/privacy` is live | Policy amended by 0114, 0150 and 0236; served from files by 0584 |
| [0029](0029-sign-in-methods.md) | Learners sign in with Google or an email code; the admin with Google only | Accepted, built, extended by 0534 and 0535 |
| [0030](0030-two-grade-study-card.md) | Study card: two grades (Knew it, Missed it), flip to reveal, Hide as a button, visible buttons | Accepted, built in 0052; front rules superseded by 0059; hints replaced by 0079. See 0130 |
| [0031](0031-typescript-7-waits.md) | TypeScript 7 waits until svelte-check supports it | Accepted |
| [0032](0032-how-pull-requests-land.md) | How pull requests land: green on the latest commit, squash, numbers given at merge | Amended by 0061, 0178 and 0198 |
| [0033](0033-phone-only-pwa.md) | A web app for phones, not an app store app | Accepted |
| [0034](0034-technology.md) | Svelte 5, TypeScript and Cloudflare Workers, D1 and R2 | Extended by 0234 and 0237 |
| [0035](0035-fsrs-on-the-phone.md) | FSRS-6 for reviews on the phone | Amended by 0057, 0070, 0082, 0114, 0148 and 0189 |
| [0036](0036-four-interface-languages.md) | Interface in English, Brazilian Portuguese, Spanish and French | Accepted; copy split by language in 0083 |
| [0037](0037-what-fluent-does-not-do.md) | Exclude social features, streaks, advertising and runtime AI | Device-only restriction superseded by 0114 |
| [0038](0038-backup-file-not-sync.md) | Keep file backups and 180-day sessions | No-sync rule superseded by 0114. Sessions amended by 0106 and 0235 |
| [0039](0039-immutable-releases.md) | Releases are immutable and switch at launch, with automatic rollback | Accepted, amended by 0055 and 0063 |
| [0040](0040-engineering-commandments.md) | Engineering commandments: one short list of rules every change follows, for people and every agent | Accepted, amended by 0052, 0059, 0156, 0271, 0308, 0510 and 0515 |
| [0041](0041-trunk-based-development.md) | Trunk-based development: small branches that live for hours and merge when green; unfinished work behind a flag | Amended by 0054, 0061, 0178 and 0510 |
| [0042](0042-common-idioms-are-covered.md) | The catalog covers the common English idioms; a test keeps the audit list covered | Accepted, amended by 0085 and 0440 |
| [0043](0043-scale-measure-before-changing.md) | Scale: measure now, change when a trigger is reached; the numbers live in `operations/scale.md` | Amended by 0234 and 0237. Local load test in 0244 |
| [0044](0044-share-fluent.md) | Report an issue and share Fluent from Settings and All done | Amended by 0150, 0211, 0214 and 0462 |
| [0045](0045-sign-up-red-button.md) | A red button pauses sign-ups; the person turned away is told kindly, in their language | Amended by 0076, 0157, 0212 and 0243 |
| [0046](0046-recorded-voice.md) | Recorded audio from Google Chirp 3 HD on its free tier, one voice in four languages, every clip checked | Accepted, amended by 0053 and 0086 |
| [0047](0047-link-previews.md) | Show a study card in shared link previews | English-only preview superseded by 0211 |
| [0048](0048-text-fits-instead-of-being-cut.md) | Text fits the screen instead of being cut: titles and labels get smaller, expressions are never hyphenated | Accepted, extended by 0060, Library exception ended by 0103. See 0163 and 0224 |
| [0049](0049-source-code-link.md) | A link to Fluent's source code at the end of Settings | Accepted, amended by 0122 |
| [0050](0050-listen-on-the-phone.md) | Hands-free Listen after five recent misses | Selection superseded by 0071 and 0099. See 0064, 0084, 0144 and 0160 |
| [0051](0051-listen-plays-one-recording.md) | Listen plays one recording assembled on the phone, narrated in short recorded lines; its code loads on demand | Accepted, amended by 0071, 0099 and 0102 |
| [0052](0052-two-grade-card-as-built.md) | The two-grade study card as built: buttons and hints on the card, no Review sheet or gesture guide | Accepted, amended by 0057, front rules superseded by 0059, study menu amended by 0084. See 0130 and 0223 |
| [0053](0053-a-person-decides-a-doubtful-clip.md) | A person who listens decides a doubtful recording: kept if it sounds right, recorded again if not | Accepted |
| [0054](0054-the-repository-is-public.md) | The repository is public: free runner minutes, and GitHub can enforce the checks once the owner turns it on | Accepted |
| [0055](0055-updates-reach-an-app-left-open.md) | Updates reach an app left open: it looks when it comes back, opens a ready release on the study card after five minutes away, and retries a release it could not stage | Amended by 0106 and 0113 |
| [0057](0057-studying-never-stops-to-wait.md) | Study without waiting for a missed card | Amended by 0070 and 0110. Manual rounds restored by 0148 |
| [0058](0058-text-fits-small-phones-in-every-language.md) | Listen's words and wide buttons fit small phones in every language: one line where it fits, a fade and an edge where a screen goes on | Accepted |
| [0059](0059-card-turns-both-ways.md) | The card turns both ways and rates from either face: up is Know it by heart, Coin animations and Play automatically switches | Accepted, amended by 0070, 0072 and 0129; its front-turn amendment superseded by 0096; Coin animations switch taken away by 0100; the coin turn kept by 0127. See 0130 |
| [0060](0060-words-stay-whole.md) | Words stay whole: a word that does not fit moves to the next line, no hyphen is ever added, and an expression gets smaller before a word breaks | Extended by 0159, 0163 and 0224 |
| [0061](0061-quick-pull-requests-full-tests-before-a-release.md) | Quick pull request checks and smoke journeys in both browsers | Automatic runs and gates superseded by 0178, 0198 and 0207. Journeys of a pull request extended by 0511 |
| [0062](0062-the-admin-looks-like-fluent.md) | The admin looks like Fluent: the learner's type and tokens, panels, rows and tables that line up, shared code in `packages/shared` | Accepted. See 0142 and 0229 |
| [0063](0063-staging-before-production.md) | Staging first, then copy its verified learner release to production | Amended by 0077, 0081, 0143, 0178 and 0207 |
| [0064](0064-more-usage-statistics-and-listen-counts.md) | More usage statistics: choices changed, how far the day's plan got, tap response, and Listen's own counts | Amended by 0071, 0128, 0150 and 0236 |
| [0065](0065-progress-shows-the-learner-their-own-use.md) | Progress shows the learner their own use: recall against the target, time and days studied, a new-cards suggestion, what comes up, the hardest five | Accepted, first day amended by 0090, Coming up and Hardest for you by 0104 |
| [0066](0066-admin-shows-who-comes-back.md) | The admin shows who comes back by sign-up week, who stopped, how far plans get, Listen, choices changed and tap response | Amended by 0150, 0230, 0236 and 0237 |
| [0067](0067-the-app-icon.md) | The app icon is three stacked cards with a check, on the Home Screen, the browser tab, Sign in and the admin alike | Accepted |
| [0068](0068-engineering-priorities-and-performance.md) | Ordered engineering priorities, sustained performance and dated platform-dependent optimisations | Accepted |
| [0069](0069-error-counts.md) | Count errors without sharing exception text | Accepted, amended by 0116 and 0481 |
| [0070](0070-a-round-then-the-missed-cards.md) | A round first, then the missed cards (spaced, at most 3 a day); every answer counts; a shuffled catalog with hard cards early; Hide on swipe down | Accepted, hard-early rule superseded by 0082, front-turn rule by 0096; the count at the top amended by 0110 and 0111 |
| [0071](0071-listen-plays-one-long-playlist.md) | Listen plays every recently missed expression, hardest first, as one long playlist that keeps its place and starts again by itself, in blocks made while it plays | Accepted, amended by 0099 and 0128 |
| [0072](0072-swipes-slide-away.md) | Swipes slide the card away with the finger and the next card rises in; only a turn between the faces is a coin | Accepted, its front-turn rule superseded by 0096; its coin turn replaced by 0100 and restored by 0127 |
| [0073](0073-getting-the-most-from-http3.md) | Getting the most from HTTP/3 on `workers.dev`: 304s that work behind Cloudflare, one R2 read per file, six downloads at once with background ones at low priority | Accepted. See 0238 and 0239 |
| [0074](0074-home-screen-steps-point-at-the-button.md) | The iPhone Home Screen steps say where to tap and point an arrow at Safari's ⋯ or Share; Android keeps one-tap Install | Accepted, amended by 0075, 0088 and 0119 |
| [0075](0075-first-open-like-a-finished-app.md) | The first open feels like a finished app, in four stages: lazy sign-in screens, honest first steps with Add to Home Screen on All done, a welcome, a bottom tab bar, then finishing touches | Accepted; stage 3 built in 0084, the iPhone launch image in 0087, the last touches in 0088 to 0091; Add to Home Screen hardened in 0119 |
| [0076](0076-sign-in-says-where-the-code-comes-from.md) | Sign in leads with Continue with Google; the code way in has its own screen and, where codes are relayed, asks for an invitation code from the person who invited you | Accepted |
| [0077](0077-staging-runs-like-production.md) | Match site configuration with explicit per-site exceptions | Amended by 0081, 0212, 0237 and 0240 to 0243 |
| [0078](0078-the-admin-lines-up-and-says-failures-in-words.md) | The admin starts on one edge, fits its tables in their panels, names things instead of showing codes, and says every failure in a sentence | Accepted. See 0229 to 0232 |
| [0079](0079-a-welcome-your-way-and-a-guided-first-card.md) | Someone new opens on a welcome with a card to try, Add to Home Screen first on an iPhone; Your way after the first sign-in; three tips on the first card | Accepted, amended by 0092, 0093, 0100, 0127, 0101 and 0539; tips replaced by 0290; Your way ended by 0538. See 0213 |
| [0080](0080-pix-in-support-fluent.md) | Pix in Support Fluent: the key, Copy key and a static Pix QR code drawn once in the repository, no library in the app | Accepted |
| [0081](0081-publish-to-production-from-staging.md) | Start the production workflow from staging after the release checks | Amended by 0207, 0222 and 0261 |
| [0082](0082-new-cards-at-the-learners-level.md) | Place learners by first answers and choose new cards by level and topic | Topic fallback amended by 0148; General always on since 0451. Basic floor superseded by 0189 |
| [0083](0083-only-the-interface-language-at-launch.md) | Fluent loads only the interface language's copy: English in the main script, each other language in a script of its own | Accepted |
| [0084](0084-tabs-at-the-bottom.md) | Five bottom tabs with Study at the base of the history | Accepted. See 0166 |
| [0085](0085-catalog-v10-is-the-published-source.md) | Catalog v10, with 125 common idioms brought back, is the published catalog: `content/catalog/catalog.csv`, 3,232 cards graded in four bands | Accepted, amended by 0440 |
| [0086](0086-a-clip-says-what-its-card-says.md) | A published clip says exactly what its card says: clips with old words and those of retired cards leave the manifests, and are recorded again first, within the free tier | Accepted, amended by 0092 |
| [0087](0087-an-iphone-launch-image.md) | An iPhone launch image: the icon in the middle of the page colour, one picture per screen size in Day and Night, never downloaded by the app; the installed splash keeps the same icon in place | Accepted |
| [0088](0088-home-screen-steps-on-android-and-copy-link.md) | Home Screen steps from Settings for an Android browser without the install prompt, a browser first inside apps on Android, and Copy link inside other apps | Accepted, amended by 0119 |
| [0089](0089-a-backup-reminder-on-all-done.md) | A backup reminder on All done after 14 study days without one, at most once a month, saved in one tap | Accepted, amended by 0114 |
| [0090](0090-progress-on-the-first-day.md) | Before the first rating, Progress says what it will show and leads to Study, instead of empty charts | Accepted |
| [0091](0091-install-screenshots-and-pwa-check.md) | Four screenshots and the education category in the install manifest; pwa-check pinned in CI with its understood warnings listed | Accepted |
| [0092](0092-one-paid-run-for-english.md) | One paid run completes the English recordings of catalog v10, and the front of a card, the welcome's too, is never read by the phone's voice | Accepted |
| [0093](0093-translate-follows-the-browsers-language.md) | Translate shows the browser's Portuguese, Spanish or French and is off without one; the copy says "your language"; Settings can still pick a language or turn it off | Accepted, amended by 0118 (English interface) |
| [0095](0095-hide-card-reads-like-the-other-gestures.md) | Hide card shows its down arrow on its button, drag label and result, in the type of Know it by heart, under it in every language | Accepted, buttons amended by 0130 |
| [0096](0096-missed-it-rates-from-the-front.md) | Missed it rates from the front by swipe, button or key, as the other ratings do; a swipe never turns the card | Accepted |
| [0097](0097-the-play-triangle-centres-by-its-weight.md) | The play triangle is drawn with its weight on the middle of its box, so it looks centred in any circle; no button nudges it | Accepted |
| [0099](0099-listen-plays-missed-expressions-then-the-whole-catalog.md) | Listen plays missed expressions, then the catalog | Accepted, amended by 0521 |
| [0100](0100-the-face-flies-up.md) | A turn flies the words of the face left up and fades them while the other face rises in; the card and its buttons stay still; no Coin animations switch | Superseded by 0127 for the turn motion; the switch stays gone |
| [0101](0101-continue-in-safari-warns-first.md) | Continue in Safari is a step quieter on the welcome, and opens a short warning (no reminders, progress stays in the browser) with Add to Home Screen first | Superseded by 0539 |
| [0102](0102-the-lock-screen-names-the-expression.md) | While Listen plays, the lock screen names the expression playing, by Fluent, over the app icon drawn as a full square | Accepted |
| [0103](0103-library-rows-show-whole-names-and-meanings.md) | Library rows show the whole expression and the whole meaning; each row is as tall as its text and the list still draws only the rows near the screen | Accepted |
| [0104](0104-progress-charts-line-up.md) | Progress: Coming up starts the day after today so both charts show the same days, bars show their numbers, Hardest for you shows meanings and says why once | Accepted |
| [0105](0105-no-accent-choice-before-uk-recordings.md) | Pronunciation offers no accent choice until UK recordings are published | Accepted |
| [0106](0106-no-phone-stays-behind-in-silence.md) | Renew sessions in use and explain update delays | Release access superseded by 0113. Renewal amended by 0235 |
| [0107](0107-resend-emails-sign-in-codes.md) | Email codes go through Resend from a domain verified there; a code for an address on an example or test domain is relayed, never emailed | Amended by 0121, 0147, 0240 and 0241 |
| [0108](0108-every-release-is-rehearsed-on-old-phones.md) | Rehearse updates and rollback from known production generations | Timing and retries superseded by 0178, 0198 and 0207 |
| [0109](0109-the-way-out-of-a-bad-release.md) | The way out of a bad release: rollback and Republish for a bad page, a fixed /sw.js the browser installs on its own for a bad worker; never deletes learner data | Accepted |
| [0110](0110-new-cards-go-on-while-the-next-days-have-room.md) | Finish the daily plan and limit automatic rounds by the next seven days | Manual round limit superseded by 0148 |
| [0111](0111-a-counter-for-each-gesture.md) | The plan's ring turns into a check, beside four counts of today's answers by gesture; what a swipe did flies into its count | Accepted. See 0149 and 0165 |
| [0112](0112-reminders-only-when-asked.md) | Reminders only when the learner turns them on: after a day without studying, or every week; never offered on All done | Accepted |
| [0113](0113-releases-need-no-session.md) | Releases need no session: release manifests and catalog text are public like the code, so a phone whose session ended still updates; the first setup waits for the signed-in app | Accepted |
| [0114](0114-progress-is-kept-in-the-learners-account.md) | Keep a switchable private account copy for recovery on another phone | Amended by 0162, 0188, 0233, 0234, 0241, 0381 and 0574 |
| [0115](0115-one-rule-for-progress-conflicts.md) | One rule for progress conflicts: an answer is kept once and never changed, everything else the most recent change wins | Accepted, amended by 0233 |
| [0116](0116-faults-reach-admin-health.md) | Faults from phones (the error's one-word name, its place in Fluent's own code, the release, the browser and system; never its message) ride in the usage statistics to a new Admin › Health, with crashes and failed launches seen at the next launch, a remote switch, and Worker errors left in Workers Logs | Accepted, amended by 0571. See 0150, 0236, 0242, 0400, 0481 and 0484 |
| [0117](0117-keep-private-starts-off.md) | Keep private starts off on Add expression; the line under it says the editor may add it to the official list, and once a release does, the expression's page points to the official card | Accepted. See 0114 and 0189 |
| [0118](0118-translation-assistance-in-english.md) | In English, Translate waits for a Translation assistance switch (off by default; Portuguese or Spanish) and shows the meaning and example in place of the English, without moving anything; every card starts in English | Accepted, see proposal 0501; where it is said amended by 0538 |
| [0119](0119-harden-add-to-home-screen.md) | Add to Home Screen, hardened: Safari 27's Page Menu, a prompt that fails or is closed, nothing on a computer or once installed, no arrow on wide screens; the Web Install API checked and not adopted | Accepted |
| [0120](0120-who-fluent-is-for.md) | Who Fluent is for: advanced, non-native English speakers, usually executives with little time; every feature and line of copy is judged by whether they would want it | Accepted |
| [0121](0121-sign-in-emails-for-mail-apps-that-find-codes.md) | Make one six-digit verification code easy to find in mail | Preview and header rules superseded by 0147 |
| [0122](0122-fluent-is-open-source.md) | Fluent's code is open source under the MIT license (not the catalog, audio, name or icon); Support Fluent and the end of Settings say so, with the GitHub link | Accepted |
| [0123](0123-fluent-has-its-own-address-and-the-old-one-stays.md) | Serve each site at its own address in the owner's domain | Points 2 to 4 superseded by 0500, staging analytics amended by 0456 |
| [0124](0124-open-the-mailbox-from-the-code-screen.md) | Open the mailbox from the code screen | Superseded by 0221 |
| [0126](0126-appearance-follows-the-phone.md) | Automatic appearance follows the phone's Light or Dark setting (never the clock); the browser bar has one colour per look and Day or Night chosen in Settings wins; the Appearance screen says so | Accepted |
| [0127](0127-the-card-turns-like-a-coin-again.md) | The card turns like a coin again on a tap only (study card and welcome card), swipes keep sliding, Reduce Motion cross-fades, no Coin animations switch; replaces the fly-up of 0100 | Accepted |
| [0128](0128-listen-starts-sooner-and-says-how-long-it-took.md) | Listen's first sound comes sooner (first block's narration fetched with its recordings, later downloads after the first sound) and the app times it (`listenStartMs`) | Accepted |
| [0129](0129-the-first-tap-anywhere-lets-the-phone-play-by-itself.md) | With Play automatically on, the first tap anywhere in the app (not only on the card) lets the phone play sound by itself | Accepted |
| [0130](0130-the-four-swipes-are-the-learners-to-assign.md) | Each of the four swipes (left, right, up, down) carries one of Missed it, Knew it, Mastered (was Know it by heart) and Hide card, each action once; choosing swaps; the actions sit where their swipes go (up above, two buttons, down below); defaults stay; per phone; the rule that up and down scroll long text stays with the direction | Accepted |
| [0140](0140-data-kept-for-a-set-time-and-cleaned-every-night.md) | Retention and repeatable cleanup | Accepted, implemented by 0233 to 0236 |
| [0142](0142-the-admin-is-set-for-a-desk.md) | Use more compact controls on a wide Admin screen | Accepted. See 0229 and 0231 |
| [0143](0143-the-deploy-check-starts-its-test-learner-afresh-and-proves-the-save.md) | Reset the staging test learner and verify a real account save | Amended by 0234 |
| [0144](0144-listen-shows-its-choices-on-first-use-only.md) | Listen's four choices show on its first screen until a pass has played; afterwards the screen shows where it stopped, Continue and Start from the beginning, and a top-bar icon opens Settings › Listen | Amended by 0158 and 0209; its first screen replaced by 0533 |
| [0145](0145-settings-groups-by-subject.md) | Group Settings by subject and remove Advanced | Amended by 0152 and 0214 |
| [0146](0146-recordings-are-server-data.md) | The recordings are server data: never in Git (a test guards it), kept on the Mac, archived in Google Drive with `npm run audio:archive` and back with `npm run audio:restore`, served from R2; a new voice later is the usual run with another `--voice` | Accepted |
| [0147](0147-the-code-emails-header-and-tracking.md) | Send a labelled code on its own line with the OTP-Token header and no tracking | Accepted |
| [0148](0148-extra-rounds.md) | Learn 10 more whenever new cards remain, with audio ahead | Accepted. See 0226 |
| [0149](0149-tally-on-arrival.md) | Count a swipe when its result arrives | Accepted |
| [0150](0150-issue-attempts.md) | Show attempts to report an issue in Admin Health | Accepted, amended by 0236 and 0462 |
| [0151](0151-google-button.md) | A familiar Google sign-in button in Day and Night | Accepted |
| [0152](0152-private-initials.md) | Optional initials in Settings stay on this phone | Accepted |
| [0153](0153-email-and-code.md) | Full tap targets, six visible digits and a manual retry after losing the connection | Accepted. See 0210, 0264 |
| [0154](0154-a-spike-never-slows-a-normal-day.md) | Protect normal use during a spike and pace email | Accepted, implemented by 0238 to 0241 and 0243 |
| [0155](0155-alerts-reach-the-owner-off-email.md) | Alert the owner by Web Push and Telegram | Implemented by 0242 |
| [0156](0156-architecture-diagrams-stay-current.md) | Keep AS-IS and TARGET current with each pull request | Accepted, amends 0040 |
| [0157](0157-fluent-can-be-by-invitation.md) | Members can invite someone and admins can offer seats | Amended by 0212 and implemented through 0215 |
| [0158](0158-listen-value-menus.md) | Speed and Time to think open small menus beside their controls | Accepted. See 0209 |
| [0159](0159-whole-compounds.md) | Hyphenated compounds stay together, even at larger text sizes | Accepted. See 0163 and 0224 |
| [0160](0160-english-audio-for-a-visit.md) | When French audio is missing, offer English audio just for this visit | Accepted |
| [0161](0161-listen-preparation-and-restart.md) | Listen shows preparation and keeps the saved place until the restart plays | Accepted, see proposal 0501 |
| [0162](0162-confirmed-saves.md) | Tell phone storage, account updates and exports apart | Accepted |
| [0163](0163-system-text.md) | Let text grow and scroll the whole card when space runs out | Accepted. See 0173, 0174 and 0224 |
| [0164](0164-phone-window.md) | Keep one notice for windows outside the portrait phone range | Accepted |
| [0165](0165-one-swipe-result.md) | Say the result once and keep Undo in reach | Accepted |
| [0166](0166-return-to-settings.md) | Keep the place in Settings | Accepted. See 0228 |
| [0167](0167-study-choices.md) | Show what a study choice does | Accepted |
| [0168](0168-recoverable-settings.md) | Keep the next action beside the problem | Accepted |
| [0169](0169-sound-in-settings.md) | Distinguish pronunciations from Listen | Accepted |
| [0170](0170-complete-controls.md) | Let controls keep their contents together | Accepted |
| [0171](0171-download-timing.md) | Measure completion at 100% | Accepted |
| [0172](0172-one-status.md) | Keep one status for all notices | Accepted |
| [0173](0173-fit-before-paint.md) | Fit text before the next paint | Accepted |
| [0174](0174-space-for-large-words.md) | Keep large words clear of their neighbours | Accepted |
| [0175](0175-one-meaning.md) | Write the meaning once | Accepted |
| [0176](0176-available-swipe-hints.md) | Show only swipes that work | Accepted; tip wording replaced by 0290 |
| [0177](0177-support-sheet.md) | One column for supporting Fluent | Accepted |
| [0178](0178-release-on-demand.md) | One full run for the release commit | Amended by 0198, 0206, 0207 and 0511 |
| [0179](0179-restored-plan.md) | Count restored answers in today’s plan | Accepted |
| [0180](0180-safari-install-help.md) | Keep Safari’s alternative steps nearby | Accepted |
| [0181](0181-library-return.md) | Protect drafts and return to the start of Library | Accepted |
| [0182](0182-progress-return.md) | Keep Progress in context | Accepted |
| [0183](0183-admin-details.md) | Keep the active record and action clear | Accepted. See 0227 and 0231 |
| [0184](0184-privacy-on-restore.md) | Keep sharing choices on this phone | Accepted |
| [0185](0185-admin-decisions.md) | Confirm consequential admin changes | Accepted. See 0232 and 0460 |
| [0186](0186-intentional-taps.md) | Count a deliberate second tap | Accepted |
| [0187](0187-listen-feedback.md) | Say what changed in Listen | Accepted, amended by 0521 |
| [0188](0188-sign-in-recovery.md) | Separate sign-in choices from errors | Accepted |
| [0189](0189-library-meaning.md) | Edit personal expressions and reserve basic cards for the right level | Editor packaging amended by 0455 |
| [0190](0190-sheet-and-keyboard.md) | Give sheets and choices predictable controls | Accepted |
| [0191](0191-status-and-recovery.md) | Keep dates, settings and recovery clear | Accepted |
| [0192](0192-compact-release.md) | Keep the combined release small | Accepted |
| [0193](0193-count-complete-downloads.md) | Count the whole update | Accepted |
| [0194](0194-match-displayed-labels.md) | Check the labels people see and hear | Accepted |
| [0195](0195-study-journey-inputs.md) | Check which cards a study round adds and when a swipe can rate | Accepted |
| [0196](0196-install-help-arrow.md) | Keep the Safari arrow in view with help closed | Accepted |
| [0197](0197-render-real-actions.md) | Use the same actions in screen renders and browser tests | Accepted |
| [0198](0198-light-and-full.md) | Light between batches, Full before publishing | Extended by 0202 to 0207, 0246 and 0511, amended by 0513 |
| [0199](0199-light-journeys.md) | Run the core journeys once in each browser | Accepted |
| [0200](0200-service-worker-network-tests.md) | Interrupt downloads at the phone’s local server | Accepted |
| [0201](0201-offline-screen-matrix.md) | Check the five tabs offline at both phone limits | Accepted |
| [0202](0202-dependency-licences.md) | Check every dependency, including other platforms | Accepted |
| [0203](0203-action-costs.md) | Give each main action its own cost budget | Accepted, amended by 0216, 0237 and 0310 |
| [0204](0204-permission-contracts.md) | Prove account boundaries in an isolated database | Accepted. See 0245 |
| [0205](0205-full-repository-security.md) | Keep repository security results with Full | Accepted. See 0246 |
| [0206](0206-full-command.md) | Dispatch one Full run and report every required job | Accepted |
| [0207](0207-full-before-publish.md) | One complete Full run before either site changes | Amended by 0513 |
| [0208](0208-list-journeys.md) | List journeys without a running Worker | Accepted |
| [0209](0209-listen-values-only.md) | Only values in the Listen menus | Accepted |
| [0210](0210-sign-in-keyboard.md) | Keep sign-in fields above the keyboard | Accepted |
| [0211](0211-share-fluent.md) | Show who Fluent is for in the browser’s language when sharing a link | Accepted |
| [0212](0212-invitation-rules.md) | Count days on one member row and apply the current rules to future grants | Accepted, amended by 0571 |
| [0213](0213-joining-by-invitation.md) | Join before installing on the Home Screen | Accepted |
| [0214](0214-member-invitations.md) | Keep waiting invitations on the member’s phone | Accepted |
| [0215](0215-phone-admin-invitations.md) | Open Admin on Invitations on a phone | Accepted. See 0231 |
| [0216](0216-measure-first-use.md) | Charge setup and its first usage upload to installation | Accepted, amended by 0237 and 0249 |
| [0217](0217-invitations-update.md) | Keep About Fluent and Invitations in one file for small updates | Extended by 0455 |
| [0218](0218-browser-start.md) | Start browser journeys when the learner page is available | Accepted |
| [0219](0219-invitation-headings.md) | Keep sign-in and invitation headings readable on small screens | Accepted |
| [0220](0220-upgrade-personal-expressions.md) | Rename the old personal expression store offline and keep other libraries at version 1 | Accepted |
| [0221](0221-code-screen.md) | Stay on the code screen for every provider | Accepted |
| [0222](0222-guided-promotion.md) | Guide promotion setup with explicit hidden paste | Accepted |
| [0223](0223-example-emphasis.md) | Emphasize every published example | Accepted |
| [0224](0224-fit-long-words.md) | Fit the longest word on a narrow phone | Accepted. See 0227 |
| [0225](0225-moved-release.md) | Offer the new address after a safe launch on the old one | Superseded by 0500 |
| [0226](0226-smart-study-day.md) | Prepare up to 200 study cards in idle time within the available space | Accepted, amends 0148 |
| [0227](0227-preserve-reading-position.md) | Keep Copy ID in reach while text refits | Accepted, amends 0183 and 0224 |
| [0228](0228-respect-keyboard-focus.md) | Preserve keyboard focus already inside Settings | Accepted, amends 0166 |
| [0229](0229-admin-workspace.md) | One workspace for Admin with a scrollable sidebar and consistent language | Accepted. See 0460 |
| [0230](0230-usage-labels.md) | Group installation counts by displayed release name | Accepted |
| [0231](0231-admin-phone-controls.md) | Let Admin controls grow with text and keep the selected tab in reach | Accepted |
| [0232](0232-admin-tables.md) | Keep actions with records and make every column reachable on a phone | Accepted |
| [0233](0233-phone-checkpoints.md) | A phone builds a checkpoint in parts | Accepted, amended by 0381, 0574 and 0590 |
| [0234](0234-learner-store.md) | Verify the move to a per-account SQLite store | Accepted, amended by 0381. See 0235 |
| [0235](0235-session-routing.md) | Validate and revoke sessions in the learner store | Amended by 0571. Clip exception in 0239 |
| [0236](0236-daily-cleanup.md) | Close each usage day once | Accepted, amended by 0237, 0481, 0570 (a day is no longer closed) and 0573 |
| [0237](0237-admin-analytics.md) | Read exact Admin totals from Workers Analytics Engine | Accepted, amended by 0400, 0401 and 0570 |
| [0238](0238-immutable-edge.md) | Share only immutable release files at the edge | Amended by 0306 |
| [0239](0239-clip-pass.md) | Check a short clip pass before the private edge cache | Accepted |
| [0240](0240-paced-mail.md) | Pace mail and keep each code with its place in line | Accepted |
| [0241](0241-high-load.md) | Slow resends and background work during high load | Accepted |
| [0242](0242-owner-alerts.md) | Tell the owner through Web Push and Telegram | Accepted |
| [0243](0243-sign-up-pace.md) | Leave new account pacing off until needed | Accepted |
| [0244](0244-isolated-load-test.md) | Replay learner traffic on a temporary Worker with k6 | Accepted |
| [0245](0245-account-security-tests.md) | Check refusals against disposable accounts | Accepted |
| [0246](0246-staging-response-checks.md) | Check authenticated staging responses in Full | Amended by 0513. See 0247 |
| [0247](0247-staging-cache-checks.md) | Check the cache policy in the same staging sample | Accepted |
| [0248](0248-current-documentation.md) | Keep the current contract separate from its history | Accepted |
| [0249](0249-install-sync.md) | Count the first automatic save in installation | Accepted |
| [0250](0250-literal-test-matches.md) | Match test messages literally | Accepted |
| [0251](0251-local-network-test.md) | Keep the network test on its local Worker | Accepted |
| [0252](0252-release-files.md) | Write local release files safely | Accepted |
| [0253](0253-account-line-width.md) | Use shorter words for the account explanation | Accepted |
| [0254](0254-word-width-rounding.md) | Allow for rounding when measuring a word | Accepted |
| [0255](0255-selected-label.md) | Measure the selected label before a tap | Accepted |
| [0256](0256-download-keyboard.md) | Reach completed downloads by keyboard | Accepted |
| [0257](0257-dialog-reading-position.md) | Hold the reading position in an open dialog | Accepted |
| [0258](0258-webkit-audio-probe.md) | Recognise a WebKit check past the end of a recording | Accepted |
| [0259](0259-stacked-selection.md) | Keep the selected period inside its control | Accepted |
| [0260](0260-own-photo.md) | Let the learner add an own photo on this phone | Accepted |
| [0261](0261-owner-approves-production-on-github.md) | Staging's button only asks; the owner approves every publish to production on GitHub, which holds the production keys | Accepted |
| [0262](0262-codes-leave-at-once.md) | Send a code at once, proven on Cloudflare's runtime | Accepted |
| [0263](0263-crowd-test.md) | Check every learner's end state with a crowd on a local Worker | Accepted |
| [0264](0264-code-field-paste-menu.md) | Keep the code field painted so iPhone can show Paste | Accepted, amended by 0522 |
| [0270](0270-one-question-sheet.md) | Ask every question in one sheet | Accepted |
| [0271](0271-reading-column.md) | One reading column for explanations | Accepted |
| [0280](0280-retire-a-recording-on-phones.md) | Retire a recording that phones already hold | Proposed |
| [0290](0290-a-hand-shows-the-gestures-on-the-first-card.md) | A hand shows the gestures on the first card | Accepted |
| [0291](0291-library-row-flow.md) | Let visible Library rows follow one another | Accepted |
| [0292](0292-android-welcome-install.md) | Offer installation on the Android welcome screen | Accepted |
| [0293](0293-browser-measurements.md) | Measure the state the browser has reached | Accepted |
| [0294](0294-keep-install-steps.md) | Keep the installation steps open when the browser catches up | Accepted |
| [0295](0295-motion-on-both-phones.md) | Hold every gesture to the phone's active refresh rate | Accepted |
| [0296](0296-phone-install-menus.md) | Name the menu the phone actually shows | Accepted |
| [0297](0297-fault-switch-test.md) | Give the phone a real offline interval in the fault switch test | Accepted |
| [0298](0298-mail-retry-clock.md) | Test both sides of the mail retry time | Accepted |
| [0299](0299-update-without-reloading.md) | Keep the local Worker running during a learner update | Accepted |
| [0300](0300-translate-stays-put.md) | Keep Translate in place on long cards | Accepted |
| [0301](0301-room-for-both-labels.md) | Give both Translate labels the same room at large text sizes | Accepted |
| [0302](0302-test-vertical-drags.md) | Test a downward drag with and without room to scroll | Accepted |
| [0303](0303-library-download.md) | Download the library in small groups | Accepted |
| [0304](0304-email-to-code.md) | Keep the code field still during sign-in | Accepted |
| [0305](0305-refuse-the-intended-write.md) | Simulate a full disk at the write being tested | Accepted |
| [0306](0306-learner-page-at-the-edge.md) | Keep the learner page at the edge and purge it on publish | Accepted |
| [0307](0307-code-before-disabled-button.md) | Give a visible code field priority over a disabled button | Accepted |
| [0308](0308-code-by-context.md) | Group the code by context and ask the platform in one place | Accepted |
| [0309](0309-check-the-installed-worker.md) | Verify the active worker and its scope in a fresh browser | Accepted |
| [0310](0310-cpu-budgets-from-the-runner.md) | Take the action CPU baselines from the runner that checks them | Accepted |
| [0311](0311-progress-at-large-sizes.md) | Keep Progress totals whole and give large chart labels their own rows | Accepted |
| [0312](0312-text-size-through-navigation.md) | Keep the whole screen in step with system text | Accepted |
| [0313](0313-one-type-scale.md) | Give titles, controls and reading text a clear order | Accepted |
| [0314](0314-library-scroll-area.md) | Keep Library filters and results within reach at large text sizes | Accepted |
| [0315](0315-room-for-sheet-content.md) | Keep sheet titles, choices and list positions whole | Accepted |
| [0316](0316-finish-an-interrupted-slide.md) | Clear the old screen if the browser interrupts a slide | Accepted |
| [0317](0317-labels-and-route-type-checks.md) | Let field labels grow without splitting words | Accepted |
| [0318](0318-keep-the-side-arrows.md) | Keep both side arrows with the names of their actions | Accepted |
| [0319](0319-measure-the-open-guide.md) | Read each installation step without scrolling sideways | Accepted |
| [0320](0320-where-progress-is-saved.md) | Say when progress is on this phone or in the account | Accepted |
| [0321](0321-read-the-next-card.md) | Read the next expression while Undo is available | Accepted |
| [0322](0322-measure-list-words-once.md) | Open the list without fitting each line twice | Accepted |
| [0323](0323-first-expression.md) | Show who Fluent is for and offer a real card to try | Accepted |
| [0324](0324-reading-the-card.md) | Keep the expression with its sound and give the meaning the first line | Accepted |
| [0325](0325-ready-to-listen.md) | See the four choices before playing and the saved expression on return | Accepted; its two screens replaced by 0533 |
| [0326](0326-listen-recording-handoff.md) | Let the player finish switching recordings before releasing the old one | Accepted |
| [0327](0327-progress-week.md) | Show the estimate and the whole week on the first screen | Accepted |
| [0328](0328-library-reading.md) | Give expressions priority over the controls in Library | Accepted |
| [0329](0329-settings-identity.md) | Read the account address and saving status together in Settings | Accepted |
| [0330](0330-tab-names.md) | Keep all five tab names easy to read | Accepted |
| [0331](0331-sign-in-choices.md) | Show both ways to sign in and explain saving beside them | Accepted |
| [0332](0332-first-study-plan.md) | Keep the next choice in place on the first study plan | Superseded by 0538 (the screen is gone) |
| [0333](0333-after-the-last-card.md) | Show what is done and when the next review is due | Accepted, amended by 0370 |
| [0334](0334-library-expression.md) | Read a meaning the same way in Library and Study | Accepted |
| [0335](0335-saving-controls.md) | Know which copy you are saving | Accepted |
| [0336](0336-download-progress.md) | See what is ready offline and when to resume | Accepted |
| [0337](0337-pronunciation-preview.md) | Hear the English sample with any choice of meaning language | Accepted |
| [0338](0338-show-gestures.md) | See the gestures from either side of the card | Accepted |
| [0339](0339-recognise-an-invitation.md) | Check the code before cancelling an invitation | Accepted |
| [0340](0340-daily-choices.md) | Read the daily goal and topic choices together | Accepted |
| [0341](0341-update-result.md) | Read the version and the result of a check together | Accepted |
| [0342](0342-steady-counters.md) | Keep the next swipe smooth as the count settles | Accepted |
| [0343](0343-install-steps-file-at-first-install.md) | Count the drawn install steps' file in the first install's cost | Accepted |
| [0350](0350-library-window.md) | Keep the library download moving on an iPhone | Accepted |
| [0351](0351-library-packs.md) | Download the library in packs, keep each recording on its own | Accepted |
| [0360](0360-android-steps-say-where.md) | Android install steps say where the menu is and name one item | Accepted |
| [0361](0361-drawn-install-steps.md) | A drawing of the learner's own browser shows the install steps | Accepted |
| [0370](0370-round-summary.md) | End a round with a summary; missed cards come back when the learner asks | Accepted; its first study plan ended by 0538 |
| [0380](0380-property-tests.md) | Check the rules with generated cases, quickly in every run and for days on a Mac | Accepted |
| [0381](0381-cursor-behind-the-checkpoint.md) | Check a phone's cursor behind the checkpoint too | Accepted, amended by 0574 |
| [0400](0400-health-from-day-totals.md) | Admin › Health reads one group a day, and the usage export comes in pages | Accepted, amended by 0570 |
| [0401](0401-admin-lists-in-pages.md) | Admin lists come in pages: People searched on the server, Submissions (waiting oldest first), the audit log and the Usage learners by most recent report | Accepted, amended by 0573 |
| [0402](0402-start-as-new.md) | On staging, an administrator can make an account start as new | Accepted |
| [0410](0410-equal-misses-play-the-harder-card-first.md) | Missed expressions with the same record play the harder catalog card first | Accepted, amends 0099 |
| [0420](0420-the-pwa-page.md) | One page says how Fluent works as an app, and where it stops | Accepted |
| [0421](0421-render-on-a-mac.md) | Render the screens on a Mac | Accepted |
| [0422](0422-module-headers-are-checked.md) | A test checks that every module says what it is for | Accepted |
| [0423](0423-study-in-layers.md) | Reveal the next card as soon as the answer is saved | Accepted; native pan retired by 0470 |
| [0424](0424-give-space-back-to-the-swipe.md) | Give spare room below Play back to the swipe | Accepted |
| [0425](0425-study-reading-width.md) | Fit the words and Play to the width of the card | Accepted |
| [0426](0426-todays-cards.md) | Show today’s plan and keep the check through extra rounds | Accepted |
| [0427](0427-listen-place-and-recall.md) | Show the place in Listen and give five seconds to recall a meaning | Accepted |
| [0428](0428-interrupt-the-pack-body.md) | Interrupt the library pack after the response starts | Accepted |
| [0429](0429-observe-the-translation-switch.md) | Measure the translation when the lines switch | Accepted |
| [0430](0430-old-phone-install.md) | Finish the old phone’s installation before leaving Study | Accepted |
| [0431](0431-incomplete-audio-pack.md) | Treat a short library pack as an interrupted download | Accepted |
| [0432](0432-weekly-security.md) | Review security every week and require authenticated evidence for a weekly pass | Accepted |
| [0433](0433-wait-for-the-old-home-page.md) | Wait for the old home page before opening the phone | Accepted |
| [0440](0440-every-card-earns-its-place.md) | Every catalog card earns its place for Fluent's learner: 876 basic, 46 joined, 164 removed | Accepted |
| [0450](0450-advanced-executive-expressions.md) | 166 new advanced expressions from executive English, each passing the two tests of 0440 | Accepted |
| [0451](0451-general-topic-always-on.md) | The General topic always stays on; only the specialized topics can be turned off | Accepted |
| [0452](0452-listen-test-compound.md) | Keep a compound in the listening list test | Accepted |
| [0453](0453-listen-order-words.md) | Check the words the listener sees | Accepted |
| [0454](0454-independent-installed-audits.md) | Measure each installed launch in a fresh browser | Accepted |
| [0455](0455-smaller-launch.md) | Load screens when the learner opens them | Accepted |
| [0456](0456-staging-beacon.md) | Keep the analytics script out of staging | Accepted, amended by 0530 |
| [0457](0457-local-pronunciation.md) | Keep unrecorded words on the phone | Accepted |
| [0458](0458-usage-on-the-answer.md) | Read a usage note on the answer | Accepted |
| [0459](0459-progress-local-days.md) | Count activity on the calendar of the phone showing Progress | Accepted |
| [0460](0460-admin-session-checks.md) | Confirm leaving Admin and retry an unanswered session check | Accepted |
| [0461](0461-compiled-catalog.md) | Prepare the catalog, translations and Library order at build time | Accepted |
| [0462](0462-private-issue-reports.md) | Send a private message from Settings and read it in Health | Accepted |
| [0463](0463-compact-labels.md) | Use translation positions for literal keys in built scripts | Accepted |
| [0464](0464-drag-from-card-buttons.md) | Drag from any button on the study card | Accepted; native pan retired by 0470 |
| [0470](0470-the-card-moves-itself-and-comes-up-from-the-stack.md) | The card moves itself, and the next card comes up from the stack | Accepted, see proposal 0501 |
| [0480](0480-spread-usage-uploads.md) | Spread the daily statistics uploads, and let a busy site ask phones to wait | Accepted; its later step built by 0570 |
| [0481](0481-fault-reports.md) | Fault reports: the stack, a cleaned message and the last actions, kept 7 days, with Clean up now | Accepted |
| [0482](0482-person-last-7-days.md) | One person's last 7 days (counts and fault reports) in Admin › People | Accepted, amended by 0570 |
| [0483](0483-hot-spots.md) | Hot spots: moves between screens, taps on named controls and where the app is put away, as daily counters shown in Admin › Usage | Accepted |
| [0484](0484-private-source-maps.md) | Private source maps: each learner script's map kept in R2 under maps/, read only by Admin to show a stack as source code | Accepted |
| [0485](0485-basic-is-a-topic-that-starts-off.md) | Add Basic to Topics, off to start | Accepted |
| [0486](0486-check-staging-steps.md) | Require each staging security step to pass before publication | Amended by 0513 |
| [0487](0487-staging-read-failures.md) | Explain failed staging reads without exposing the response | Accepted |
| [0488](0488-staging-browser-checks.md) | Keep interactive staging sessions on the Mac | Amended by 0513 |
| [0489](0489-weekly-staging-sessions.md) | Give the hosted review its own staging sessions | Accepted |
| [0490](0490-learners-in-every-state.md) | Test Fluent as the people who use it, from the first visit to a month away | Accepted |
| [0491](0491-issue-reports-in-pages.md) | Keep issue reports for 13 months, in a table of their own, read in pages | Accepted |
| [0492](0492-open-the-mail-app-on-android.md) | On Android the code screen has a button that opens the learner's mail app (Gmail, Outlook, Yahoo Mail, Proton Mail), never a website; none on iPhone, computers, other domains or relayed codes; amends 0221 | Accepted |
| [0500](0500-each-site-has-one-address.md) | Each site has one address: workers.dev goes off with the next deploy, and the move notice is removed | Accepted, supersedes 0225, amends 0123 |
| [0501](0501-continuous-screen-changes.md) | Keep a screen readable as it changes | Accepted |
| [0510](0510-the-rule-of-done.md) | One rule for when a change is done, read by every agent and checked on every pull request; one merge at a time | Accepted |
| [0511](0511-journeys-of-the-area.md) | A pull request runs every journey of what it touches, and the size budgets | Accepted, amended by 0581 and 0586 |
| [0512](0512-fixed-test-catalog.md) | The journeys run on a fixed catalog; the published one has its own checks; one line names the Playwright release | Accepted |
| [0513](0513-verify-the-code-verify-staging.md) | Full verifies the code with no site; `npm run verify:staging` verifies the release staging serves; production requires both | Accepted |
| [0514](0514-the-contract.md) | Each promise to a learner or an administrator has an ID, and the tests that prove it carry it | Accepted |
| [0515](0515-prune-and-renumber.md) | The commandments shorter and numbered in order; a skipped test says why and since when | Accepted |
| [0516](0516-consolidate.md) | One command after a batch says whether the repository is whole and what was left behind | Accepted |
| [0517](0517-weekly-report.md) | Every Monday, four numbers say whether Fluent is getting steadier | Accepted |
| [0518](0518-checkpoints-keep-every-miss.md) | A checkpoint keeps every miss and the first answers of each sampled day, so a late Undo cannot uncover one already folded | Replaced by 0590 |
| [0520](0520-report-sent-screen.md) | After Report an issue, a calm screen that thanks the learner, says when to expect an answer and animates once | Accepted |
| [0521](0521-listen-time-in-the-top-bar.md) | Listen's player shows the time of the hour it is in, in the top bar as Study shows its plan | Accepted, amended by 0533 |
| [0522](0522-a-filled-field-keeps-its-look.md) | A field the browser filled keeps its look: one shared rule paints over Chrome's, Safari's and Chrome on iPhone's tint, in Day and Night | Accepted, amends 0264 |
| [0523](0523-report-form-screenshot.md) | One card for Report an issue: a screenshot, the device when sharing is on, and a draft that stays | Accepted |
| [0530](0530-cloudflare-settings-are-written-down.md) | Every Cloudflare setting is written down with its reason, and the guide is kept true with each change | Accepted, amends 0456 |
| [0531](0531-the-worker-is-minified.md) | The deployed Worker is minified, so it is a third smaller and loads sooner; stack traces stay readable through the uploaded source map | Accepted, refines 0238 and 0306 |
| [0533](0533-listen-opens-on-the-player.md) | Listen opens on its player, silent, where it stopped; Play when opened is a choice in Settings | Accepted, amends 0144, 0325 and 0521 |
| [0534](0534-passkeys-for-learners.md) | A learner can sign in with a passkey: made and removed in Account & data after a recent sign-in, asked for only on a tap, never opening Admin | Accepted, extends 0022 and 0029, amended by 0537 |
| [0535](0535-passkeys-for-the-admin.md) | An administrator can sign in with a passkey made for the admin: the first straight after Google, never in the emergency window, ended with the role | Accepted, extends 0022 and 0029 |
| [0536](0536-the-worker-leaves-certificates-out.md) | The Worker leaves out the certificate code it never used and starts the passkey library only for a passkey request; its size has a budget | Accepted, refines 0531 and 0534 |
| [0537](0537-face-id-asked-once-after-signing-in.md) | Sign in shows a passkey only on a phone where one was turned on; Fluent asks once, over the first card after signing in, whether to use Face ID or the phone's equivalent | Accepted, amends 0534 |
| [0538](0538-study-starts-right-after-sign-in.md) | Studying starts right after the first sign-in: the study plan screen is gone, 10 new cards a day until Settings says otherwise, one quiet line after round one says where Translation assistance is | Accepted, supersedes 0332 and the plan screen of 0079 and 0370, amends 0118 |
| [0539](0539-the-welcome-recommends-once.md) | The welcome recommends Add to Home Screen once; Continue in Safari goes straight to Sign in, with no second warning | Accepted, supersedes 0101 |
| [0540](0540-the-next-lesson-is-the-loudest-button.md) | On All done the next lesson is the filled button, and an offer's button is the quiet kind | Accepted, amends 0075 and 0370 |
| [0541](0541-the-hand-shows-the-front-and-the-first-tap-turns.md) | The hand shows the four drags on the card's front, then turns it and back; a tap on the card while it plays also turns the card | Accepted, amends 0290 |
| [0542](0542-one-quiet-label-and-one-sheet-title.md) | The label over a group of rows is 17 pt semibold in the secondary ink; every sheet title, questions included, is 28 pt bold | Accepted, amends 0313 and 0270 |
| [0543](0543-one-way-to-close-a-sheet.md) | Sheets that inform close with the corner ✕ and have no Got it; sheets that ask keep their answers and Cancel; one chevron disclosure | Accepted, amends 0190, 0196 and 0294 |
| [0544](0544-the-tab-bar-floats.md) | The tab bar is a pill floating above the home indicator, with the current tab in a soft pill; no blur | Accepted, amends 0084 |
| [0545](0545-the-fitter-measures-the-page-once-at-start.md) | The text fitter measures the page once at start and again only when the page, the sample or the fonts change size, not for the observer's first report | Accepted, refines 0312 |
| [0546](0546-the-summary-comes-alone-after-the-last-card.md) | After the last card of a round, no blank card waits beneath and no label flies over the summary; the count goes up as the summary arrives | Accepted, amends 0111 and 0470 |
| [0550](0550-hide-question-follows-the-account.md) | The answer to Hide card's question follows the account to every phone; a release that cannot read it waits for its update there | Accepted, amends 0114 and 0115 |
| [0551](0551-study-pronunciation-and-listen-follow-the-account.md) | Every choice on Study, Pronunciation and Listen follows the account; Explanations and This phone stay on each phone | Accepted, extends 0550, amends 0130 and 0533 |
| [0560](0560-scroll-areas-keep-their-own-layer.md) | Every scroll area keeps its own layer, a card's still copy is not measured by the word fitter, and the Safari frame numbers are read against a floor measured on an empty page | Accepted, refines 0025 |
| [0570](0570-usage-in-the-learners-store.md) | Each person's daily statistics live in their own store, and one object adds them up for Admin, so the shared database holds a million learners a month | Accepted, amends 0011, 0236, 0237, 0400 and 0482, builds the last step of 0480 |
| [0571](0571-a-day-asks-d1-three-times.md) | A normal day asks the shared database three times instead of ten; the owner's switches are kept for a minute; a test keeps it there | Accepted, amends 0116, 0212 and 0235 |
| [0572](0572-reminders-every-minute.md) | Every reminder that is due leaves in its minute, and none is sent twice | Accepted, amends 0024 |
| [0573](0573-long-lists-in-slices.md) | People search, the cleanup and a day's counts keep a fixed size however long the table is | Accepted, amends 0236 and 0401 |
| [0574](0574-a-cursor-names-when-its-batch-was-saved.md) | A phone's cursor also names when its last batch was saved, so a batch sent again after a restore is not taken for the one the phone read | Accepted, amends 0114, 0233 and 0381 |
| [0580](0580-each-optimisation-names-its-check.md) | Every improvement in speed, size or cost names the test or budget that fails when it is lost; the service worker's downloads are tested in Node | Accepted, extends 0203, 0510 and 0514 |
| [0581](0581-unit-tests-run-no-journeys.md) | A change to a unit test alone runs no journeys and no update rehearsal: no phone receives it, and every pull request runs all unit tests | Accepted, amends 0511 |
| [0582](0582-no-forgotten-promises.md) | No promise is left without anyone waiting for it, in the code, the tests and the tools | Accepted |
| [0583](0583-a-later-launch-downloads-nothing.md) | A later launch downloads nothing: at most five requests and 500 bytes behind a stand-in for Cloudflare's edge, checked by Full | Accepted, extends 0073 and 0580 |
| [0584](0584-the-privacy-policy-is-a-file.md) | The privacy policy is one file per language in the Worker's static assets, 25 KB less for the Worker to read at every start | Accepted, amends 0028, refines 0536 |
| [0585](0585-one-scheduling-model-on-the-phone.md) | The phone gets only the FSRS-6 model, put together from the library's own parts: 3.8 KB less at every launch | Accepted, extends 0035 and 0455 |
| [0586](0586-the-frame-runs-every-journey.md) | A change to the frame or to a style every screen shares runs every journey on its pull request, so it is not Full that finds what it broke | Accepted, amends 0511 |
| [0587](0587-admin-carries-only-what-it-shows.md) | Admin carries only the language it opens in and the design tokens it reads: 2.2 KB less of scripts and 0.4 KB less of styles | Accepted, extends 0192 and 0229 |
| [0590](0590-a-checkpoint-keeps-every-answer.md) | A checkpoint keeps every answer no Undo took back, so late Undos never change what Listen and Progress read; only releases that fold this way are offered one | Accepted, amends 0233 and replaces 0518 |
| [0591](0591-one-empty-state-one-button-height-one-gap.md) | One design for "nothing here yet" with a headline no larger than the screen's title, one 60 pt button height, one 8 pt space under a label, and Admin's disclosure with the learner's chevron | Accepted, amends 0542 and 0543 |
| [0592](0592-a-silent-download-is-given-up.md) | A download that goes silent is given up: after 15 seconds if someone waits for it, after a minute if nobody does. Its retries then start, and someone new gets Try again instead of the logo for good | Accepted, amends 0055 and 0106 |
| [0593](0593-the-answer-says-whether-there-is-a-connection.md) | Sign in asks the Worker instead of believing a browser that says it is offline, which it can say by mistake. A new phone asks for its progress right after signing in | Accepted, amends 0188 |
| [0594](0594-something-asked-for-always-tries.md) | Save now, Sign out and Download library try the server even if the browser says offline; automatic saving learns from the look for a new release that there is a connection, with no request added | Accepted, goes on from 0593 |
