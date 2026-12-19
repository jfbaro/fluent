# Set up Sign in with Google

The [Worker](../../worker/src/sign-in/google.ts) uses a web OAuth client and requests
`openid email`. The app that started sign-in collects the session, even when a
different browser opened Google. A verified email opens the matching Fluent
account. Existing members keep their history. Keep the same client and all
callbacks when adding a hostname ([0123](../decisions/0123-fluent-has-its-own-address-and-the-old-one-stays.md)).

## Choose the client

In [Google Auth Platform](https://console.cloud.google.com/auth/overview)
select the project that owns the existing Fluent client. For a new installation
use a web application client, the Fluent name, owner contact, authorised domain
`barolab.dev`, home page `https://fluent.barolab.dev/` and privacy page
`https://fluent.barolab.dev/privacy`. Check that those pages resolve before
offering sign-in. Keep audience, testing and publication decisions separate
from the Fluent sign-up mode. Check the project's actual access and billing
settings before making any change.

## Return to the original address

The Worker builds the redirect URI from the request origin. Keep the exact
callback for every address where a phone or administrator can begin sign-in.

| Site | Authorised redirect URI |
| --- | --- |
| Staging | `https://staging.fluent.barolab.dev/api/v1/auth/google/callback` |
| Staging installations | `https://fluent-staging.jfbaro.workers.dev/api/v1/auth/google/callback` |
| Production | `https://fluent.barolab.dev/api/v1/auth/google/callback` |
| Production installations | `https://fluent.jfbaro.workers.dev/api/v1/auth/google/callback` |

Use the downloaded web client JSON. Keep the file private and outside the
repository. Pass its path to setup. Setup saves the client ID in the site's
deployment record and supplies `GOOGLE_CLIENT_SECRET` to that Worker.

## Configure staging first

For an existing pair of sites, use the [release procedure](deploy.md#routine-release).
Both commands below change staging. Check migrations first, use the same clean
main commit that passed Full and set `GOOGLE_JSON` to the private file's path.

```bash
npm run setup:cloudflare -- --staging --google-json "$GOOGLE_JSON"
npm run deploy -- --staging --note "Google sign-in"
```

Setup invalidates the earlier staging pass. The staging deploy records a new one.
Test the learner, installed app and Admin before an authorised production change.
Use the same option on production setup only for the commit that passed staging.
Run `npm run check:parity` afterwards. Preserve the old callbacks.

## Check it

- On staging, use Continue with Google and return to the app that started sign-in.
  Confirm an existing address opens the same account. Check the Google count in
  Overview. A new account follows Open, By invitation or Paused and the optional
  per-minute limit, even where email codes use administrator relay.
- Verify Admin with a Google-authenticated administrator. A learner session grants
  no Admin rights. See [emergency access](deploy.md#first-deployment) for a
  temporary code window. Owner push registration still requires Google.
- For `redirect_uri_mismatch` compare the **starting** scheme, hostname and full
  callback path with the client's list. Keep tokens, codes and callback query
  strings out of logs and issues.
