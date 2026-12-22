# 0550 The answer to Hide card's question follows the account

Accepted on 22 December 2026, at the owner's request. Amends [0114](0114-progress-is-kept-in-the-learners-account.md)
on what is kept with the account and [0115](0115-one-rule-for-progress-conflicts.md) on the format. The question, its
"Don't ask me again" switch ([0270](0270-one-question-sheet.md)) and Confirm before hiding in Settings stay as they are.

Hide card asks first until the learner turns on "Don't ask me again" or switches off Confirm before hiding in
Settings › Study. That answer stayed on the phone, so a second phone signed in to the same account asked again. The
owner asked for the answer to be kept with the account, so another phone already has it.

## Decision

- **It travels as the four study settings do.** `confirmHide` joins the settings that follow the account
  (`SYNCED_SETTINGS`): it is saved on the phone first, waits in the queue, goes with the next save and comes down to the
  account's other phones. The most recent answer wins on every phone (0115), so the question comes back everywhere
  when the learner turns it on again on any phone.
- **Offline first.** Hide card reads the answer on the phone and never waits for the network. A phone offline keeps
  its own answer until it saves.
- **Save automatically off.** As for everything else in the copy, the answer leaves the phone only with Save now
  (0162), and a phone with the switch off takes the other phones' answer only when it saves.
- **An answer given before this release** has no time. The first start of this release sends it once, as chosen long
  ago (`LEGACY_AT`), so an answer given since on any phone still wins over it. A phone that never answered sends
  nothing, and takes another phone's answer.
- **An older release waits for its update.** A release before this one would refuse the new setting and pass it for
  good, counting it as a failed save until the phone is reset. Each phone sends the format it reads
  (`PROGRESS_FORMAT`, now 3). The Worker shows a phone that reads an older format any batch or checkpoint page holding
  the answer as a newer version, so that phone stops before it, says that part of the progress needs a newer Fluent
  (0114) and reads it once it has updated. Stored batches do not change, and older releases still fold checkpoints.
- **Ask before sending to the editor stays on each phone.** It decides what leaves the phone, so like Save
  automatically and usage statistics a backup never changes it either ([0184](0184-privacy-on-restore.md)).

## Why this way

- One way for settings to travel, with one rule for conflicts, rather than a second store for preferences.
- Raising the format for the whole batch would make every older phone wait at every batch a new phone sends. Holding
  back only the batches with a change it cannot read keeps the wait to what it would lose.

## Consequences

- Adding another setting to the account later is the same three steps: the setting in `SYNCED_SETTINGS` and its check
  in `parseSetting`, its default in `isDefaultSetting`, and the format that reads it in `SETTING_FORMAT` with
  `PROGRESS_FORMAT` raised.
- A Republish of a release from before this one on a phone that still has the answer waiting to go drops it from that
  phone's queue, as that release refuses it. The answer stays on the phone and goes with its next change.
- Every other preference stays on each phone, as 0114 says. Which of them should follow the account is a choice for
  the owner.
