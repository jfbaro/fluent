# 0213 Join before installing on the Home Screen

**Accepted.** For an invitation link, start with the invitation instead of Welcome (0079, 0101, 0157).
Safari and the installed app have separate storage. Finish joining first and sign in normally after installing.
Keep the code in the current view, strip the fragment immediately and keep only a reference with the sign-in attempt.
No automatic clipboard reads or writes. A person can paste the original message in either app.

Use the usual two sign-in buttons under a short description. Say who sees the address before either button.
An invalid invitation still offers ordinary sign-in. Asking for an email code never reveals membership.

The four translations and the small amount of sign-in state take the largest launch from 132.1 to
133 KB compressed. The input and status views stay in the signed-out bundle. Allow 133.25 KB at launch
and 194 KB across screens (193.7 measured). Keep the offline release limit unchanged.
