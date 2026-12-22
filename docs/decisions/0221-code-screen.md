# 0221 Stay on the code screen

Accepted on 18 December 2026. Supersedes [0124](0124-open-the-mailbox-from-the-code-screen.md).

The mailbox shortcut opened an in-app browser without the learner’s mail login.
Remove the shortcut for every provider, the staging experiment and the options
used only by them. People can switch to their usual mail app and come back.
Keep paste, keyboard suggestions, resend, verification and Google sign-in.
Older pages treat absent options as off. A new page ignores the old options.

Removing the experiment saves 2 KB of compressed scripts and 0.1 KB of styles.
The new limits are 134 KB at launch, 200.5 KB for all scripts and 14.1 KB for styles.

Amended by [0492](0492-open-the-mail-app-on-android.md): on Android a button may open the learner's mail app, never a website.
