# Set up Sign in with Google (free)

About 10 minutes in a browser, then one command on the Mac. Nothing here needs a credit card or a billing account
([decision 0022](../decisions/0022-sign-in-with-google.md)). The address below is Fluent's current one; with your own
domain later, add a second redirect address for it in step 4.

## 1. Open Google Cloud without billing

1. Go to <https://console.cloud.google.com> and sign in with your Google account. Accept the terms of service.
2. If a banner offers a free trial or "Start free", **ignore it** or close it. The trial is the only thing that asks
   for a card, and nothing below needs it.
3. At the top, open the project picker, choose **New project**, name it `Fluent`, leave Location as "No
   organization", and press **Create**. Select the new project when it is ready.

## 2. Describe the app (Google Auth Platform)

1. Go to <https://console.cloud.google.com/auth/overview> (menu: **APIs & Services** > **OAuth consent screen**) and
   press **Get started**.
2. **App information**: App name `Fluent`; User support email: your address. **Next**.
3. **Audience**: **External**. **Next**.
4. **Contact information**: your address. **Next**, tick the agreement, **Create**.
5. Open **Branding** and fill in **App domain**: Application home page `https://fluent.jfbaro.workers.dev/` and
   Application privacy policy link `https://fluent.jfbaro.workers.dev/privacy`. Leave Terms of service empty.
   Under **Authorized domains** add `fluent.jfbaro.workers.dev` if Google does not add it. **Save**.
6. Do **not** upload a logo. A logo makes Google ask for brand verification, which needs a domain you own. Without
   it, Google's screen shows Fluent's address instead of the name, and everything works.

## 3. Let anyone sign in

1. Open **Audience**. Publishing status says **Testing**, which lets only listed test users in.
2. Press **Publish app** and confirm (it stays greyed out until step 2.5 is saved). Fluent asks only for the email address (`openid email`), so Google does not
   review the app. Status becomes **In production**.

## 4. Create the OAuth client

1. Open **Clients** and press **Create client**.
2. Application type **Web application**, name `Fluent Worker`.
3. Under **Authorized redirect URIs** press **Add URI** and enter exactly:
   `https://fluent.jfbaro.workers.dev/api/v1/auth/google/callback`
   Leave **Authorized JavaScript origins** empty.
4. Press **Create**. Copy the **Client ID** and the **Client secret** now (the secret is not shown again; **Download
   JSON** keeps a copy). Keep the secret private: never paste it into a chat, a commit or an issue.

Nothing is needed under **Data access**: the email scope is included by default.

## 5. Check that there is no billing

Menu > **Billing**. It should say the project has no billing account. Do not link one. Sign in with Google stays free
without it.

## 6. Turn it on in Fluent (on the Mac)

In the Fluent folder, with the change that adds Google sign-in merged and pulled:

```bash
npm run setup:cloudflare -- --google-json ~/Downloads/client_secret_<...>.json
npm run deploy -- --note "Sign in with Google"
```

Use the JSON file you downloaded when you created the client (Google Cloud > Clients > the client > Download JSON).
The secret is read from the file, so it never shows on the command line or in the terminal history. The client ID is
saved in `.fluent/deployment.json`; the secret goes straight into a Worker secret and is never
written to disk. Then, in `/admin` > Overview, check that Sign-ups says **Open** if anyone may create an account
with Google (Pause sign-ups keeps new Google accounts out; existing accounts always sign in).

## Check it

On the phone, open Fluent, tap **Continue with Google**, pick your account. You land on your cards. Under
`/admin` > Overview > Sign-up and protection, "Google sign-ins" counts it.

If Google says `redirect_uri_mismatch`, the address in step 4 differs from Fluent's by a character: copy it again.
