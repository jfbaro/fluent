/**
 * What each usage counter means, for the admin and for anyone reading the statistics (decisions 0011, 0023, 0064).
 * Kept apart from `usage.ts` so the learner app, which only records counters, does not download the notes.
 */
import { FRAME_KINDS, type CountedChoice, type FaultKind, type ListenCounter } from './usage.ts';

/** What each counter means. Add a counter here, with its meaning, when the app starts counting it. */
export const COUNTER_NOTES: Record<string, string> = {
  'session.count': 'Sessions: the app opened, or came back after at least 5 minutes away',
  'session.activeMs': 'Time in use: gaps of more than 30 seconds without a touch or key are not counted',
  'session.offline': 'Sessions that started without a connection',
  'launch.count': 'Launches that reached the first card',
  'launch.offline': 'Launches without a connection',
  'study.reveal': 'Meanings revealed',
  'reveal.tap': 'Cards turned over to the back with a tap on the card',
  'reveal.swipe':
    'Cards turned over with a sideways swipe on the front: any side before decision 0059, Missed it on a front not turned yet from decision 0070 to decision 0096; no longer counted since 0096, when that swipe rates',
  'reveal.button':
    'Cards turned over with Show meaning (a visible button before decision 0059, then for keyboards and screen readers), and from decision 0070 to decision 0096 with Missed it on a front not turned yet',
  'reveal.key':
    'Cards turned over with Space or Enter, and from decision 0070 to decision 0096 with key 1 on a front not turned yet',
  'turn.front': 'Cards turned from the back to the front again, to see the expression',
  'study.done': 'Days the plan was finished',
  'study.more':
    'Rounds of new cards added from All done: with Learn more until decision 0110, then with Keep going, after which rounds come on their own',
  'study.round': 'Rounds of new cards that came on their own after Keep going (decision 0110)',
  'study.noRoom': 'Days automatic rounds paused for reviews (0110). Manual rounds remain available (0148).',
  'study.reviewMissed': 'Taps on Review the ones you missed at the end of a round (decision 0370)',
  'study.translate': 'Translations opened',
  'study.reviewMenu': 'Review sheet opened (before decision 0030)',
  'rate.knew': 'Rated Knew it',
  'rate.missed': 'Rated Missed it',
  'rate.known': 'Rated Mastered (FSRS Easy), with a swipe up, its button or key 3',
  'rate.front': 'Ratings given on the front, without turning the card over first',
  'rate.effortless': 'Rated Effortless (before decision 0030)',
  'rate.recalled': 'Rated Recalled (before decision 0030)',
  'rate.reallyHard': 'Rated Really hard (before decision 0030)',
  'rate.new': 'Ratings of a card seen for the first time',
  'rate.early': 'Learning steps rated before they were due (with Review now before decision 0057)',
  'via.swipe': 'Ratings and hides made with a swipe',
  'via.button': 'Ratings and hides made with the buttons on the card',
  'via.menu': 'Ratings and hides made from the Review sheet (before decision 0030)',
  'via.key': 'Ratings and hides made with the keyboard',
  'hide.count': 'Cards hidden',
  'undo.count': 'Undos',
  'swipe.cancelled': 'Swipes released short of rating, returned to rest',
  'swipe.beforeReveal': 'Rating swipes tried before Show meaning (before decision 0030)',
  'swipe.left': 'Ratings made with a swipe to the left',
  'swipe.right': 'Ratings made with a swipe to the right',
  'swipe.up': 'Committed swipes up: Mastered since decision 0059, one of four actions before decision 0030',
  'swipe.down': 'Cards hidden with a swipe down since decision 0070; one of four actions before decision 0030',
  'guide.shown': 'Gesture guide shown over the first study card (before decision 0030)',
  'guide.dismissed': 'Gesture guide closed (before decision 0030)',
  'guide.replayed': 'Gesture guide replayed from the study menu or Settings (before decision 0030)',
  'tips.replayed': 'Hints on the study card shown again with Show tips (until decision 0290)',
  'tips.skipped': 'Hints on the first card put away with Skip tips (decision 0079, until 0290)',
  'gestures.demoWatched': 'Gesture demonstration played to its end (decision 0290)',
  'gestures.demoStopped': 'Gesture demonstration stopped by a touch, a key or Skip (decision 0290)',
  'gestures.demoReplayed': 'Gesture demonstration replayed with Show the gestures (decision 0290)',
  'yourWay.chosen': 'Study plan answered after the first sign-in on a phone (until decision 0538)',
  'yourWay.skipped': 'Study plan skipped after the first sign-in on a phone (until decision 0538)',
  'note.twoRatings': 'One-time note about the two ratings shown to a learner who used the four swipes (until 0515)',
  'gestures.changed': 'Swipe layout changes in Settings',
  'gestures.reset': 'Swipe layout reset to the default',
  'feedback.turnedOff': 'The label that rises after each rating switched off in Settings',
  'feedback.turnedOn': 'The label that rises after each rating switched back on in Settings',
  'coin.turnedOff':
    'Coin animations switched off in Settings: the card slid and faded instead; no longer counted since decision 0100, which took the switch away',
  'coin.turnedOn': 'Coin animations switched back on in Settings; no longer counted since decision 0100',
  'support.opened': 'Support the creator opened',
  'support.kofi': 'Ko-fi page opened from the support sheet',
  'support.pix': 'Pix key copied',
  'audio.recorded': 'Recorded clips played',
  'audio.voice': 'Device voice played',
  'audio.failed': 'Plays that failed to start',
  'audio.auto': 'Clips played on their own (Settings › Pronunciation › Play automatically)',
  'audio.autoRefused': 'Clips the phone would not play on their own, before the learner’s first tap',
  'autoPlay.expressionOn': 'Play automatically: the expression turned on',
  'autoPlay.expressionOff': 'Play automatically: the expression turned off',
  'autoPlay.meaningOn': 'Play automatically: the meaning turned on',
  'autoPlay.meaningOff': 'Play automatically: the meaning turned off',
  'audio.term': 'Expression audio played',
  'audio.meaning': 'Meaning audio played',
  'audio.example': 'Example audio played',
  'expression.added': 'Expressions added',
  'expression.shared': 'Expressions shared with the editor',
  'expression.edited': 'Expressions edited (0189)',
  'backup.export': 'Backups saved',
  'backup.import': 'Backups restored',
  'backup.offered': 'Save backup offered on All done after two weeks of study without one',
  'backup.notNow': 'Save backup offer on All done put off with Not now',
  'update.adopted': 'Launches that moved to a newer release',
  'error.js': 'Uncaught script errors',
  'error.promise': 'Unhandled promise rejections',
  'error.save': 'Ratings or hides that failed to save',
  'error.boot': 'Launches that failed to load the library',
  'loaf.count': 'Long animation frames (50 ms or more; Chrome and Android only)',
  'loaf.ms': 'Total time in long animation frames',
  'usage.droppedDays': 'Days of statistics dropped unsent after 45 days offline',
  'recall.reviewed': 'Ratings of a learned card that was due (not new, not in learning, not Review now)',
  'recall.forgotten':
    'Of those, rated Missed it (Really hard before 0030): actual recall is 1 minus forgotten over reviewed',
  'daypart.morning': 'Sessions started between 05:00 and 11:59 local time',
  'daypart.afternoon': 'Sessions started between 12:00 and 17:59 local time',
  'daypart.evening': 'Sessions started between 18:00 and 22:59 local time',
  'daypart.night': 'Sessions started between 23:00 and 04:59 local time',
  'install.shown': 'Add to Home Screen offered on All done in a browser tab',
  'install.prompted': 'Install tapped where the browser installs in one step (Android)',
  'install.dismissed': 'The browser’s own install prompt closed without installing; the offer waits two weeks',
  'install.failed': 'The browser refused to open its install prompt; its menu’s steps showed instead',
  'install.guide': 'Steps to add to the Home Screen opened (iPhone, or an Android browser without its prompt)',
  'install.copyLink': 'Copy link tapped in the steps, on a page opened inside another app',
  'install.notNow': 'Add to Home Screen offer put off with Not now',
  'install.done': 'Installs completed from the browser’s prompt or its menu (Android)',
  'install.opened': 'First open from the Home Screen with this storage: the only sign of an install on iPhone',
  'reminders.asked': 'Reminder offer shown after a finished session; no longer offered since decision 0112',
  'reminders.on': 'Reminders turned on, or their frequency changed',
  'reminders.off': 'Reminders turned off in Settings, or by signing out',
  'reminders.notNow': 'Reminder offer put off with Not now; no longer offered since decision 0112',
  'reminders.monthlyMoved': 'Phones moved from monthly reminders, no longer offered, to weekly ones (decision 0112)',
  'reminders.denied': 'Notification permission refused by the learner or the phone',
  'reminders.failed': 'Reminders that could not be turned on (no connection or push service error)',
  'signIn.ended':
    'Launches where the daily sign-in check found that the Worker no longer knows this phone’s session (decision 0106)',
  'signIn.again': 'Sign in tapped to sign in again, on All done or after Check for updates (decision 0106)',
  'passkeyOffer.shown':
    'Whether to sign in with Face ID or a passkey next time, asked after a sign-in (once per phone)',
  'passkeyOffer.turnedOn': 'Turned on from that question',
  'passkeyOffer.notNow': 'That question put off with Not now or closed (it never shows again on that phone)',
  'passkeyOffer.failed': 'Turn on tapped there, and the phone’s own dialog was closed or the passkey was not saved',
  'invite.opened': 'Opened Invitations',
  'invite.shared': 'Shared or copied an invitation',
  'invite.codeShown': 'Displayed invitation digits',
  'invite.qrShown': 'Displayed an invitation QR code',
  'share.settings': 'Share Fluent tapped in Settings › About',
  'share.invitation': 'Share Fluent tapped on the invitation after a strong day',
  'share.offered': 'Invitation to share Fluent shown on the All done card (once per phone)',
  'share.notNow': 'Invitation to share Fluent put off with Not now (it never shows again)',
  'share.sent': 'Share sheet closed after handing the link to an app',
  'share.cancelled': 'Share sheet closed without sharing',
  'share.copied': 'Link copied where the phone has no share sheet',
  'share.failed': 'Neither the share sheet nor copying worked; the address was shown to copy by hand',
  'report.opened': 'Report an issue opened from Settings › About, including visits without a message',
  'suggestion.shown': 'Progress offered a different number of new cards per day (counted once per visit)',
  'suggestion.accepted': 'The suggested number of new cards per day taken from Progress',
  'suggestion.dismissed': 'The suggestion on Progress put off with Not now (it stays away two weeks)'
};

/** What each counted choice means (decision 0064) */
const SETTING_NOTES: Record<CountedChoice, string> = {
  appearance: 'Appearance changed (Automatic, Day or Night)',
  interface: 'Interface language changed',
  explanations: 'Meaning language changed',
  translateTo: 'Translate to language changed',
  accent: 'Preferred accent changed',
  speed: 'Playback speed changed',
  newPerDay: 'New cards per day changed',
  topics: 'Topics of new cards changed (General, Supply chain and operations, Contracts and legal)',
  confirmHide: 'Ask before hiding switched, in Settings or with Don’t ask again',
  confirmShare: 'Ask before sending to the editor switched, in Settings or with Don’t ask again',
  retention: 'Desired retention changed',
  maxInterval: 'Maximum interval changed',
  bulkOnMobileData: 'Download on mobile data switched',
  downloadAll: 'Download library started or stopped',
  shareUsage: 'Share usage statistics switched on (a switch to off stays on the phone, like the days after it)',
  listenThink: 'Listen: time to think changed',
  listenSpeed: 'Listen: playback speed changed',
  listenGuidance: 'Listen: guidance changed',
  listenShuffle: 'Listen: order of the missed expressions changed (hardest first or shuffled)',
  listenAutoPlay: 'Listen: play as soon as its tab is tapped switched'
};

for (const [key, note] of Object.entries(SETTING_NOTES)) COUNTER_NOTES[`setting.${key}`] = note;

const LISTEN_NOTES: Record<ListenCounter, string> = {
  opened: 'Listen opened, from Study’s menu or Settings',
  locked: 'Listen opened while still locked (fewer than 5 recently missed expressions)',
  started: 'Listening passes the learner started from the first expression (a new pass, or Start from the beginning)',
  resumed: 'Listening sessions that played on from the pass’s saved place',
  finished: 'Listening passes played to their last expression (the next pass then starts by itself)',
  playMs: 'Time Listen was playing (paused time not counted)'
};
for (const [name, note] of Object.entries(LISTEN_NOTES)) COUNTER_NOTES[`listen.${name}`] = note;

for (const kind of FRAME_KINDS) {
  COUNTER_NOTES[`frames.${kind}.measured`] = `Measured ${kind} animations`;
  COUNTER_NOTES[`frames.${kind}.total`] = `Frames drawn during ${kind} animations`;
  COUNTER_NOTES[`frames.${kind}.slow`] = `Frames late by at least half a refresh during ${kind} animations`;
  COUNTER_NOTES[`frames.${kind}.severe`] = `Frames longer than 50 ms during ${kind} animations`;
}
for (const hz of [60, 90, 120]) COUNTER_NOTES[`display.hz${hz}`] = `Measured animations on a ${hz} Hz display`;

// Families named by screen (route names) and by control, as Admin › Usage shows them (decision 0483)
Object.assign(COUNTER_NOTES, {
  'screen.<screen>': 'A screen opened, by its route name',
  'path.<from>.<to>':
    'A move from one screen to the next, Listen included; at most 64 different hot spots (moves, taps, put away) a day',
  'tap.<screen>.<control>': 'A tap on a named control of a screen: a tab, a button or a sheet’s close, never its text',
  'exit.<screen>': 'The app put away (another app, the Home Screen, the phone locked) while this screen was open'
});

/** What each kind of fault means (decision 0116), for the admin's Health page */
export const FAULT_NOTES: Record<FaultKind, string> = {
  script: 'An uncaught script error on a screen (also counted as error.js)',
  promise: 'A failed asynchronous step nothing handled (also counted as error.promise)',
  boot: 'A launch that could not open the learner’s data or the library and showed the error screen (also error.boot)',
  save: 'A rating, hide, undo or plan that could not be saved on the phone (also error.save)',
  audio: 'A clip or the phone’s voice that would not play, in Study or Listen (also audio.failed outside Listen)',
  crash: 'The app stopped while on screen without closing: the browser or the phone ended it (out of memory, a crash)',
  launch: 'A launch that never showed its first screen: the app was closed or ended before it could',
  worker: 'An error inside the service worker, or a service worker that could not be registered',
  rollback: 'A new release that failed to start twice, so the phone went back to the one before',
  integrity: 'A downloaded file whose digest did not match its release: the phone refused it',
  offline: 'A file or page the installed app needed was not on the phone and could not be fetched',
  space: 'The phone refused to store more: a download or a save hit the storage limit'
};
