# 0551 Every choice on Study, Pronunciation and Listen follows the account

Accepted on 23 December 2026, at the owner's request. Extends [0550](0550-hide-question-follows-the-account.md) and
[0114](0114-progress-is-kept-in-the-learners-account.md) on what is kept with the account, and raises the format of
[0115](0115-one-rule-for-progress-conflicts.md) to 4. Replaces "Per phone, not in the account" of
[0130](0130-the-four-swipes-are-the-learners-to-assign.md) and "The choice stays on this phone" of
[0533](0533-listen-opens-on-the-player.md).

Since 0550 the answer to Hide card's question follows the account, beside the four settings that shape the plan. The
owner was asked whether the other study settings should follow it too, so a new phone starts with the same accent,
speed, gestures and Listen choices, and answered yes.

## Decision

- **What follows the account: every choice on Settings › Study, Pronunciation and Listen.** To the six of 0114 and
  0550 come the accent, the playback speed and both Play automatically switches (Pronunciation), Show what each swipe
  did and the swipe layout (Study), and Play when opened, Time to think, speed, guidance and the order of the missed
  expressions (Listen). The owner named accent, speed, gestures and Listen; the two Play automatically switches and
  Show what each swipe did sit on the same screens, so a screen never holds some choices that follow the account and
  some that do not.
- **What stays on each phone.** Explanations (the meaning language and Translate, which follow the phone's own
  language until picked, [0093](0093-translate-follows-the-browsers-language.md)) and everything under This phone:
  Appearance and the interface language ([0126](0126-appearance-follows-the-phone.md)), Reminders and Offline
  downloads, which belong to the device. Save automatically, usage statistics and Ask before sending to the editor stay
  each phone's own, as they decide what leaves it ([0184](0184-privacy-on-restore.md)). So do what a phone has done
  rather than chosen: whether Listen's introduction was heard there and whether Listen has played there.
- **The same way as 0550.** Each choice is saved on the phone first and goes with the next save, only with Save now
  when Save automatically is off. The latest choice wins on every phone (0115). A choice made before this release
  goes once as chosen long ago, so a choice made since on any phone wins over it. A phone that never chose takes the
  others'.
- **One list.** The settings that follow the account, their types, their defaults and the values Settings offers live
  in `packages/shared/src/synced-settings.ts`, and the swipe layout in `packages/shared/src/swipe-layout.ts`. The
  learner's preferences extend that type, so a choice cannot follow the account with a type or default of its own.
  The Worker checks each value against the same lists and keeps a layout in one order (left, right, up, down), so two
  phones compare the same layout as the same text.
- **Only values Settings offers leave the phone.** A choice that a backup or an older version saved in another form
  shows as its default and is never sent in that form. A history from before sync sends only the values the Worker
  takes. One the Worker refuses would hold back every change behind it.
- **An older release waits for its update.** Phones now send format 4. As in 0550, the Worker shows a phone that reads
  format 3 or older any batch or checkpoint page holding one of these choices as a newer version, so that phone stops
  before it, says part of the progress needs a newer Fluent and reads it after updating. The release of 0550 still
  reads the answer to Hide card's question as it is.

## Why this way

- The owner wants a new phone to feel like the old one. One rule for the screens a learner thinks of as how they study
  is easier to explain and to keep than a list of single exceptions.
- Explanations and This phone follow the device: its language, its storage, its notifications. Carrying them to a
  phone with another language or less room would be wrong as often as right.
- Listen's choices change in the car, sometimes offline. As settings with times, the latest wins when the phone next
  saves, with no question to answer.

## Consequences

- A change of Listen's speed or Time to think during a pass is one more small change in the next save.
- A choice that comes from another phone applies as the phone next reads it: the next card sounds at the new speed and
  the next swipe follows the new layout. A Listen pass already playing takes it from a later expression, never in the
  middle of one. It is not counted in usage statistics, as it was not made on this phone.
- Adding a setting to the account is one entry in `SyncedSettings` and `SYNCED_DEFAULTS`, its check in
  `SETTING_VALUES` and its format in `SETTING_FORMAT` (`packages/shared/src/progress-sync.ts`) with `PROGRESS_FORMAT`
  raised. The types make each of the four complete.
- The launch scripts grow by about 50 bytes gzipped (the defaults and offered values the Worker now shares) and the
  scripts loaded later by about 250. Both stay within their budgets.
