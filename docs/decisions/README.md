# Decisions

Each record states one decision, what it replaces and why. A decision here overrides any conflicting
text in the specifications. Records are numbered and never renumbered; a changed decision gets a new
record that names the one it supersedes.

| No. | Decision | Status |
| --- | --- | --- |
| [0001](0001-one-worker-at-one-address.md) | One Cloudflare Worker: learner at `/`, admin at `/admin`, API at `/api/v1` | Accepted, amended by 0123 |
| [0002](0002-learning-history-stays-on-the-device.md) | Learning history stays on the device | Superseded by 0114 (amended by 0011) |
| [0003](0003-mockups-are-the-visual-authority.md) | The mockups decide visuals and copy; Night is derived from the paired study screens | Accepted, amended by 0012, 0052, 0059, 0095, 0100 and 0111 |
| [0004](0004-lookahead-and-update-discovery.md) | Two-card audio lookahead and background update discovery | Accepted, amended by 0055 |
| [0005](0005-audio-scope-and-format.md) | US audio for expression, meaning and example; content-addressed 64 kbps MP3 | Accepted, amended by 0046 |
| [0006](0006-device-voice-until-recordings-exist.md) | The device voice plays until a recorded clip exists | Accepted, amended by 0092 |
| [0007](0007-catalog-v8-1-0-is-the-published-source.md) | `candidates-v8.1.0.csv` is the published catalog | Superseded by 0085 |
| [0008](0008-sign-in-code-delivery.md) | Email codes in the learner's language, with admin relay until a sending domain exists | Accepted, amended by 0014, 0076 and 0107 |
| [0009](0009-meaning-language-and-translation.md) | Meaning language and Translate language are separate settings | Accepted, amended by 0093 and 0118 |
| [0010](0010-parked-items.md) | Parked items | Open |
| [0011](0011-usage-statistics.md) | Usage statistics: daily aggregates on the phone, uploaded about once a day | Accepted, amended by 0015, 0023, 0064, 0066, 0069 and 0116 |
| [0012](0012-gestures.md) | Gesture guide overlay, swipe layout, edge swipe back and haptics | Accepted, amended by 0020; ratings and swipes superseded by 0030, guide removed by 0052 |
| [0013](0013-support-the-creator.md) | Support Fluent through Ko-fi: a quiet line in Settings, tips listed in the admin | Accepted, built; Ko-fi page `jfbaro`, extended by 0080 |
| [0014](0014-open-sign-up-and-abuse-protection.md) | Open sign-up with blocking; layered protection against abuse | Accepted, limits to confirm, amended by 0022, 0045 and 0107 |
| [0015](0015-server-time-is-utc.md) | Server time is UTC; only the learner app shows local time | Accepted |
| [0016](0016-repository-ci-and-no-regressions.md) | Private GitHub repository, CI on every change, a test for every fixed bug | Accepted, amended by 0054 and 0061 |
| [0017](0017-metrics-and-alerts.md) | Metrics and alerts: phone, sign-in, Worker logs; alerts and server metrics next | Accepted, limits to confirm, amended by 0116 |
| [0018](0018-staged-rollout.md) | Staged rollout: a candidate release for a share of installs, promoted after weeks | Accepted, to build at 1,000 weekly installs |
| [0019](0019-cost-ceiling.md) | Cost ceiling: on Workers Free the account cannot be charged; a private bucket, two R2 reads per request at most | Accepted, refined by 0073 |
| [0020](0020-swipe-result.md) | What each swipe did rises from its side in the action's tone and fades; on by default, a Settings switch | Accepted, timing to confirm on phones; amended by 0052; fly into the counter by 0111 |
| [0021](0021-card-turns-over.md) | Show meaning turns the card over to its answer face | Accepted, extended by 0059 (a tap turns it back); motion replaced by 0100 |
| [0022](0022-sign-in-with-google.md) | Sign in with Google next to email codes, collected by the app that started it | Accepted, amended by 0028, 0029, 0076 and 0136 |
| [0023](0023-learner-profile-on-the-phone.md) | Collection never stops; a learner profile stays on the phone; more study statistics uploaded | Accepted, amended by 0065 |
| [0024](0024-home-screen-and-reminders.md) | Add to Home Screen note, study reminders by free Web Push, and a note on computers | Accepted, amended by 0074, 0075, 0079, 0088 and 0119; reminders amended by 0112 |
| [0025](0025-quality-and-security-checks.md) | Lighthouse, installability, security headers, size budgets and free security scans in CI | Accepted, amended by 0054 |
| [0026](0026-free-tiers-only.md) | Free tiers only: no paid service while Fluent grows | Accepted, amended by 0046; one paid run of recordings in 0092; email codes through Resend from a paid domain in 0107 |
| [0027](0027-workers-dev-address.md) | Fluent lives at fluent.jfbaro.workers.dev, no custom domain for now | Superseded by 0123 |
| [0028](0028-google-testing-until-privacy-page.md) | Google sign-in stays in Testing until the privacy page at `/privacy` is live | Accepted |
| [0029](0029-sign-in-methods.md) | Learners sign in with Google or an email code; the admin with Google only | Accepted, built |
| [0030](0030-two-grade-study-card.md) | Study card: two grades (Knew it, Missed it), flip to reveal, Hide as a button, visible buttons | Accepted, built in 0052; front rules superseded by 0059; hints replaced by 0079 |
| [0031](0031-typescript-7-waits.md) | TypeScript 7 waits until svelte-check supports it | Accepted |
| [0032](0032-how-pull-requests-land.md) | How pull requests land: green on the latest commit, squash, numbers given at merge | Accepted, amended by 0061 |
| [0033](0033-phone-only-pwa.md) | A web app for phones, not an app store app | Accepted |
| [0034](0034-technology.md) | Svelte 5, TypeScript and Cloudflare Workers, D1 and R2 | Accepted |
| [0035](0035-fsrs-on-the-phone.md) | Scheduling with FSRS-6 on the phone | Accepted, amended by 0057, 0070 and 0082 |
| [0036](0036-four-interface-languages.md) | Interface in English, Brazilian Portuguese, Spanish and French | Accepted; copy split by language in 0083 |
| [0037](0037-what-fluent-does-not-do.md) | No social features, streaks, ads, runtime AI or cloud sync | Accepted, amended by 0114 |
| [0038](0038-backup-file-not-sync.md) | A backup file instead of sync; 180-day sessions | Accepted, amended by 0106, 0114 and 0131 |
| [0039](0039-immutable-releases.md) | Releases are immutable and switch at launch, with automatic rollback | Accepted, amended by 0055 and 0063 |
| [0040](0040-engineering-commandments.md) | Engineering commandments: one short list of rules every change follows, for people and every agent | Accepted, amended by 0052 and 0059 |
| [0041](0041-trunk-based-development.md) | Trunk-based development: small branches that live for hours and merge when green; unfinished work behind a flag | Accepted, amended by 0054 and 0061 |
| [0042](0042-common-idioms-are-covered.md) | The catalog covers the common English idioms; a test keeps the audit list covered | Accepted, amended by 0085 |
| [0043](0043-scale-measure-before-changing.md) | Scale: measure now, change when a trigger is reached; the numbers live in `operations/scale.md` | Accepted |
| [0044](0044-share-fluent.md) | Settings › About: Report an issue (GitHub) and Share Fluent; once per phone after a strong day, All done invites the learner to share | Accepted |
| [0045](0045-sign-up-red-button.md) | A red button pauses sign-ups; the person turned away is told kindly, in their language | Accepted, amended by 0076 and 0136 |
| [0046](0046-recorded-voice.md) | Recorded audio from Google Chirp 3 HD on its free tier, one voice in four languages, every clip checked | Accepted, amended by 0053 and 0086 |
| [0047](0047-link-previews.md) | A shared link shows a close-up of a study card, in every app that builds link previews | Accepted, built |
| [0048](0048-text-fits-instead-of-being-cut.md) | Text fits the screen instead of being cut: titles and labels get smaller, expressions are never hyphenated | Accepted, extended by 0060, Library exception ended by 0103 |
| [0049](0049-source-code-link.md) | A link to Fluent's source code at the end of Settings | Accepted, amended by 0122 |
| [0050](0050-listen-on-the-phone.md) | Listen: the 10 expressions a learner misses most, hands-free, chosen on the phone; opens after 5 recent misses | Accepted, amended by 0064, 0071, 0084, 0099 and 0135 |
| [0051](0051-listen-plays-one-recording.md) | Listen plays one recording assembled on the phone, narrated in short recorded lines; its code loads on demand | Accepted, amended by 0071, 0099 and 0102 |
| [0052](0052-two-grade-card-as-built.md) | The two-grade study card as built: buttons and hints on the card, no Review sheet or gesture guide | Accepted, amended by 0057, front rules superseded by 0059, study menu amended by 0084 |
| [0053](0053-a-person-decides-a-doubtful-clip.md) | A person who listens decides a doubtful recording: kept if it sounds right, recorded again if not | Accepted |
| [0054](0054-the-repository-is-public.md) | The repository is public: free runner minutes, and GitHub can enforce the checks once the owner turns it on | Accepted |
| [0055](0055-updates-reach-an-app-left-open.md) | Updates reach an app left open: it looks when it comes back, opens a ready release on the study card after five minutes away, and retries a release it could not stage | Accepted |
| [0057](0057-studying-never-stops-to-wait.md) | Studying never stops to wait: Knew it finishes a new card, a missed card comes back after the others, no wait screen; Learn 10 more after All done | Accepted, amended by 0070; Learn 10 more became Keep going in 0110 |
| [0058](0058-text-fits-small-phones-in-every-language.md) | Listen's words and wide buttons fit small phones in every language: one line where it fits, a fade and an edge where a screen goes on | Accepted |
| [0059](0059-card-turns-both-ways.md) | The card turns both ways and rates from either face: up is Know it by heart, Coin animations and Play automatically switches | Accepted, amended by 0070 and 0072; its front-turn amendment superseded by 0096; turn motion and Coin animations replaced by 0100 |
| [0060](0060-words-stay-whole.md) | Words stay whole: a word that does not fit moves to the next line, no hyphen is ever added, and an expression gets smaller before a word breaks | Accepted |
| [0061](0061-quick-pull-requests-full-tests-before-a-release.md) | A pull request runs quick checks and the smoke journeys (about 5 minutes); every journey runs on `main`, for offline and release code, and must be green before a release | Accepted, amended by 0063 |
| [0062](0062-the-admin-looks-like-fluent.md) | The admin looks like Fluent: the learner's type and tokens, panels, rows and tables that line up, shared code in `packages/shared` | Accepted, amended by 0133 |
| [0063](0063-staging-before-production.md) | Every release goes to staging (`fluent-staging`) first and passes an outside check there; production takes only that commit, once GitHub's checks are green | Accepted, amended by 0077 and 0081 |
| [0064](0064-more-usage-statistics-and-listen-counts.md) | More usage statistics: choices changed, how far the day's plan got, tap response, and Listen's own counts | Accepted, amended by 0071 |
| [0065](0065-progress-shows-the-learner-their-own-use.md) | Progress shows the learner their own use: recall against the target, time and days studied, a new-cards suggestion, what comes up, the hardest five | Accepted, first day amended by 0090, Coming up and Hardest for you by 0104 |
| [0066](0066-admin-shows-who-comes-back.md) | The admin shows who comes back by sign-up week, who stopped, how far plans get, Listen, choices changed and tap response | Accepted |
| [0067](0067-the-app-icon.md) | The app icon is three stacked cards with a check, on the Home Screen, the browser tab, Sign in and the admin alike | Accepted |
| [0068](0068-engineering-priorities-and-performance.md) | Ordered engineering priorities, sustained performance and dated platform-dependent optimisations | Accepted |
| [0069](0069-error-counts.md) | Count errors without sharing exception text | Accepted, amended by 0116 |
| [0070](0070-a-round-then-the-missed-cards.md) | A round first, then the missed cards (spaced, at most 3 a day); every answer counts; a shuffled catalog with hard cards early; Hide on swipe down | Accepted, hard-early rule superseded by 0082, front-turn rule by 0096; the count at the top amended by 0110 and 0111 |
| [0071](0071-listen-plays-one-long-playlist.md) | Listen plays every recently missed expression, hardest first, as one long playlist that keeps its place and starts again by itself, in blocks made while it plays | Accepted, amended by 0099 |
| [0072](0072-swipes-slide-away.md) | Swipes slide the card away with the finger and the next card rises in; only a turn between the faces is a coin | Accepted, its front-turn rule superseded by 0096; its coin turn replaced by 0100 |
| [0073](0073-getting-the-most-from-http3.md) | Getting the most from HTTP/3 on `workers.dev`: 304s that work behind Cloudflare, one R2 read per file, six downloads at once with background ones at low priority | Accepted |
| [0074](0074-home-screen-steps-point-at-the-button.md) | The iPhone Home Screen steps say where to tap and point an arrow at Safari's ⋯ or Share; Android keeps one-tap Install | Accepted, amended by 0075, 0088 and 0119 |
| [0075](0075-first-open-like-a-finished-app.md) | The first open feels like a finished app, in four stages: lazy sign-in screens, honest first steps with Add to Home Screen on All done, a welcome, a bottom tab bar, then finishing touches | Accepted; stage 3 built in 0084, the iPhone launch image in 0087, the last touches in 0088 to 0091; Add to Home Screen hardened in 0119 |
| [0076](0076-sign-in-says-where-the-code-comes-from.md) | Sign in leads with Continue with Google; the code way in has its own screen and, where codes are relayed, asks for an invitation code from the person who invited you | Accepted, amended by 0136 |
| [0077](0077-staging-runs-like-production.md) | Staging runs like production: every setting, secret and admin switch the same but names and keys, sign-ups open on both; deploys and production setup refuse while they differ | Accepted, amended by 0081 |
| [0078](0078-the-admin-lines-up-and-says-failures-in-words.md) | The admin starts on one edge, fits its tables in their panels, names things instead of showing codes, and says every failure in a sentence | Accepted, amended by 0133 |
| [0079](0079-a-welcome-your-way-and-a-guided-first-card.md) | Someone new opens on a welcome with a card to try, Add to Home Screen first on an iPhone; Your way after the first sign-in; three tips on the first card | Accepted, amended by 0092, 0093, 0100, 0101, 0134 and 0136 |
| [0080](0080-pix-in-support-fluent.md) | Pix in Support Fluent: the key, Copy key and a static Pix QR code drawn once in the repository, no library in the app | Accepted |
| [0081](0081-publish-to-production-from-staging.md) | Publish to production from staging's admin: GitHub runs the same deploy and gate, production copies the release staging tested byte for byte, and the commit only has to be on main | Accepted |
| [0082](0082-new-cards-at-the-learners-level.md) | New cards at the learner's level: an Elo (1PL IRT) placement from the top on general cards, a bell of difficulty bands with a 3% basic floor, topics to choose; reviews stay with FSRS | Accepted |
| [0083](0083-only-the-interface-language-at-launch.md) | Fluent loads only the interface language's copy: English in the main script, each other language in a script of its own | Accepted |
| [0084](0084-tabs-at-the-bottom.md) | Five tabs at the bottom (Study, Listen, Library, Progress, Settings); history keeps Study at its foot; Study's menu keeps only Show tips and Undo | Accepted |
| [0085](0085-catalog-v10-is-the-published-source.md) | Catalog v10, with 125 common idioms brought back, is the published catalog: `content/catalog/catalog.csv`, 3,232 cards graded in four bands | Accepted |
| [0086](0086-a-clip-says-what-its-card-says.md) | A published clip says exactly what its card says: clips with old words and those of retired cards leave the manifests, and are recorded again first, within the free tier | Accepted, amended by 0092 |
| [0087](0087-an-iphone-launch-image.md) | An iPhone launch image: the icon in the middle of the page colour, one picture per screen size in Day and Night, never downloaded by the app; the installed splash keeps the same icon in place | Accepted |
| [0088](0088-home-screen-steps-on-android-and-copy-link.md) | Home Screen steps from Settings for an Android browser without the install prompt, a browser first inside apps on Android, and Copy link inside other apps | Accepted, amended by 0119 |
| [0089](0089-a-backup-reminder-on-all-done.md) | A backup reminder on All done after 14 study days without one, at most once a month, saved in one tap | Accepted, amended by 0114 |
| [0090](0090-progress-on-the-first-day.md) | Before the first rating, Progress says what it will show and leads to Study, instead of empty charts | Accepted |
| [0091](0091-install-screenshots-and-pwa-check.md) | Four screenshots and the education category in the install manifest; pwa-check pinned in CI with its understood warnings listed | Accepted |
| [0092](0092-one-paid-run-for-english.md) | One paid run completes the English recordings of catalog v10, and the front of a card, the welcome's too, is never read by the phone's voice | Accepted |
| [0093](0093-translate-follows-the-browsers-language.md) | Translate shows the browser's Portuguese, Spanish or French and is off without one; the copy says "your language"; Settings can still pick a language or turn it off | Accepted, amended by 0118 (English interface) |
| [0095](0095-hide-card-reads-like-the-other-gestures.md) | Hide card shows its down arrow on its button, drag label and result, in the type of Know it by heart, under it in every language | Accepted |
| [0096](0096-missed-it-rates-from-the-front.md) | Missed it rates from the front by swipe, button or key, as the other ratings do; a swipe never turns the card | Accepted |
| [0097](0097-the-play-triangle-centres-by-its-weight.md) | The play triangle is drawn with its weight on the middle of its box, so it looks centred in any circle; no button nudges it | Accepted |
| [0099](0099-listen-plays-missed-expressions-then-the-whole-catalog.md) | Listen plays the missed expressions not heard since, hardest first or shuffled, then the whole catalog, hard cards first and easier ones coming in after 30%; a new speed applies at once | Accepted, amended by 0135 |
| [0100](0100-the-face-flies-up.md) | A turn flies the words of the face left up and fades them while the other face rises in; the card and its buttons stay still; no Coin animations switch | Accepted |
| [0101](0101-continue-in-safari-warns-first.md) | Continue in Safari is a step quieter on the welcome, and opens a short warning (no reminders, progress stays in the browser) with Add to Home Screen first | Accepted |
| [0102](0102-the-lock-screen-names-the-expression.md) | While Listen plays, the lock screen names the expression playing, by Fluent, over the app icon drawn as a full square | Accepted |
| [0103](0103-library-rows-show-whole-names-and-meanings.md) | Library rows show the whole expression and the whole meaning; each row is as tall as its text and the list still draws only the rows near the screen | Accepted |
| [0104](0104-progress-charts-line-up.md) | Progress: Coming up starts the day after today so both charts show the same days, bars show their numbers, Hardest for you shows meanings and says why once | Accepted |
| [0105](0105-no-accent-choice-before-uk-recordings.md) | Pronunciation offers no accent choice until UK recordings are published | Accepted |
| [0106](0106-no-phone-stays-behind-in-silence.md) | No phone stays behind in silence: a session in use renews its cookie daily, an ended one offers Sign in again on All done, and Check for updates says what a new release waits for | Accepted |
| [0107](0107-resend-emails-sign-in-codes.md) | Email codes go through Resend from a domain verified there; a code for an address on an example or test domain is relayed, never emailed | Accepted, amended by 0121 |
| [0108](0108-every-release-is-rehearsed-on-old-phones.md) | Every release is rehearsed on old phones: production refuses a commit unless a phone on each live production generation takes it in Chrome and Safari, offline cases and Republish included; offline first gains rules 55 to 57 | Accepted |
| [0109](0109-the-way-out-of-a-bad-release.md) | The way out of a bad release: rollback and Republish for a bad page, a fixed /sw.js the browser installs on its own for a bad worker; never deletes learner data | Accepted |
| [0110](0110-new-cards-go-on-while-the-next-days-have-room.md) | The day keeps its plan (Anki's new cards per day); Keep going on All done, then rounds of 10 new cards come on their own while each of the next 7 days has room under 100 reviews | Accepted, amended by 0134 |
| [0111](0111-a-counter-for-each-gesture.md) | The plan's ring turns into a check, beside four counts of today's answers by gesture; what a swipe did flies into its count | Accepted, amended by 0134 |
| [0112](0112-reminders-only-when-asked.md) | Reminders only when the learner turns them on: after a day without studying, or every week; never offered on All done | Accepted |
| [0113](0113-releases-need-no-session.md) | Releases need no session: release manifests and catalog text are public like the code, so a phone whose session ended still updates; the first setup waits for the signed-in app | Accepted |
| [0114](0114-progress-is-kept-in-the-learners-account.md) | Progress is kept in the learner's account: automatic, switchable off, shown as a copy for changing phones; a new phone gets it before its first card; private notes included, never sent to the editor | Accepted, amended by 0136 |
| [0115](0115-one-rule-for-progress-conflicts.md) | One rule for progress conflicts: an answer is kept once and never changed, everything else the most recent change wins | Accepted |
| [0116](0116-faults-reach-admin-health.md) | Faults from phones (the error's one-word name, its place in Fluent's own code, the release, the browser and system; never its message) ride in the usage statistics to a new Admin › Health, with crashes and failed launches seen at the next launch, a remote switch, and Worker errors left in Workers Logs | Accepted |
| [0117](0117-keep-private-starts-off.md) | Keep private starts off on Add expression; the line under it says the editor may add it to the official list, and once a release does, the expression's page points to the official card | Accepted, amended by 0132 |
| [0118](0118-translation-assistance-in-english.md) | In English, Translate waits for a Translation assistance switch (off by default; Portuguese or Spanish) and shows the meaning and example in place of the English, without moving anything; every card starts in English | Accepted |
| [0119](0119-harden-add-to-home-screen.md) | Add to Home Screen, hardened: Safari 27's Page Menu, a prompt that fails or is closed, nothing on a computer or once installed, no arrow on wide screens; the Web Install API checked and not adopted | Accepted |
| [0120](0120-who-fluent-is-for.md) | Who Fluent is for: advanced, non-native English speakers, usually executives with little time; every feature and line of copy is judged by whether they would want it | Accepted |
| [0121](0121-sign-in-emails-for-mail-apps-that-find-codes.md) | Sign-in emails for mail apps that find codes: "verification code" in the subject, preview and text of every language, one code of six digits in a row spaced by CSS; no OTP-Token header until something reads it | Accepted |
| [0122](0122-fluent-is-open-source.md) | Fluent's code is open source under the MIT license (not the catalog, audio, name or icon); Support Fluent and the end of Settings say so, with the GitHub link | Accepted |
| [0123](0123-fluent-has-its-own-address-and-the-old-one-stays.md) | Fluent has its own address (`fluent.barolab.dev`, staging `staging.fluent.barolab.dev`) added to the same Workers; the `workers.dev` addresses keep serving, never redirected, so installed phones keep updating; links the app shares name the new address; a learner moves by backup, or by sign-in once progress sync ships | Accepted |
| [0124](0124-open-the-mailbox-from-the-code-screen.md) | The code screen has an "Open Gmail" (or Outlook, Yahoo, iCloud, Proton) button that opens the provider's plain web inbox (a Gmail search link failed on an iPhone, R135); unknown domains show none; the sign-in options say whether codes are emailed | Accepted |
| [0131](0131-a-backup-never-changes-what-leaves-the-phone.md) | Restoring a backup keeps the phone's own Save automatically and Share usage statistics, whatever the file says; the restore sheet says so, and the backup says it holds the private notes | Accepted |
| [0132](0132-sharing-with-the-editor-asks-first.md) | Save asks before an expression goes to the editor (Send, Keep private, Cancel; Don't ask me again, and a switch in Settings); the editor's Submissions show the words, never the sender's address; sign-in says the email is for signing in, never marketing | Accepted |
| [0133](0133-the-admin-asks-before-what-it-cannot-take-back.md) | The admin asks before Make admin, an administrator invitation, Accept, Reject and a daily cap of 0; an empty cap sends nothing; a request with no answer is never called offline and a change says to check before repeating; sections have history entries and tab titles; the daily chart is one slider; Health shows problems first | Accepted |
| [0134](0134-study-keeps-the-answer-in-sight-and-says-what-it-counts.md) | The first card's second tip follows the answer instead of covering it; the answers are never dimmed; only a second tap at the same place is ignored after a turn; the counter opens Today's plan; Hide names the card; Keep going in sets of 10; an empty plan has buttons | Accepted |
| [0135](0135-listen-names-where-it-stopped-and-what-a-change-did.md) | Listen fits a 320 pt screen at 130% text; a sheet sizes its text when it opens; missed expressions are named "para rever"; Shuffle says what it did; a paused pass names its expression; offline, no Try again and the list gets ready by itself once back online | Accepted |
| [0136](0136-sign-in-takes-a-cancel-calmly-and-a-new-account-opens-at-once.md) | A closed Google page goes back to Sign in with a quiet line; a failed check is said beside the button, never on the address; the line under Google says to choose the account; no rain check joke; Your way says new cards come on top of reviews; the welcome card has a meeting sentence; a new account opens without waiting for progress, and a long wait says so; "Tela de Início" everywhere | Accepted |
| [0146](0146-recordings-are-server-data.md) | The recordings are server data: never in Git (a test guards it), kept on the Mac, archived in Google Drive with `npm run audio:archive` and back with `npm run audio:restore`, served from R2; a new voice later is the usual run with another `--voice` | Accepted |
