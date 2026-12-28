# Jotcade staging

The [site Worker](../wrangler.staging.jsonc) serves [Explore](https://staging.jotcade.com/explore), game links, their static assets and public release data to guests. Public player registration and login are available through `/api/player/`. A player session can use its own cloud saves. The homepage, creator area, creator account endpoints and preview API require the staging login. A creator session is also required for private projects, publishing and paid generations. The `GENERATOR` binding calls the [private AI Worker](../wrangler.ai.jsonc). Keep it free of public routes and leave `workers.dev` and preview URLs disabled on both Workers.

The staging gate acts as an invitation for creator registration. Accounts use a lowercase public handle, a salted scrypt verifier and a seven-day server session. Password recovery requires a verified email and a configured sender. A single SQLite-backed StudioStore Durable Object holds accounts, linked identities, email action digests, profiles, favorites, sessions, drafts, releases, player saves and play starts. Preserve its namespace and migration history across deployments. This pilot keeps up to 50 games per creator, 50 recent revisions per game and all published snapshots. Explore shows the newest 100 public releases. A play is an unverified start, deduplicated by game and round. It has no payout value.

The [release and progress guide](qa/RELEASES-AND-PROGRESS.md) covers the additive upgrade and API boundaries. Run `npm.cmd run staging:players` for two-device cloud save verification. The Studio test also performs this check against its own published game.

## Sign-in providers

Only the site Worker `jotcade-staging` handles sign-in. The public [options endpoint](https://staging.jotcade.com/api/auth/options) reports the presence of configuration. Confirm delivery separately. Never put credentials in Vite variables, command arguments, screenshots or logs.

* Cloudflare Email Sending uses `notify.jotcade.com`. The [site configuration](../wrangler.staging.jsonc) restricts `EMAIL` to `accounts@notify.jotcade.com` and sets `EMAIL_FROM`. Confirm **Enabled** and **Configured** in [Email Sending](https://developers.cloudflare.com/email-service/get-started/send-emails/) before deploying. The [Workers Free plan](https://developers.cloudflare.com/email-service/) only supports verified destinations. For an alternative sender, remove the binding, verify a Jotcade sending domain in [Resend](https://resend.com/docs/api-reference/emails/send-email), set `EMAIL_FROM` and add `RESEND_API_KEY` as a Worker secret. The binding takes precedence when both are present.
* Create a staging-only web client in [Google Auth Platform](https://console.cloud.google.com/auth/clients). Use the exact redirect URI `https://staging.jotcade.com/api/auth/google/callback` and scopes `openid email`. Configure the audience and test users for the pilot. Add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` as encrypted Worker secrets on the site in Cloudflare. The player and creator flows share this callback. No Google secret is required on the AI Worker. See [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect).
* Follow [identity and library verification](qa/IDENTITY-AND-LIBRARY.md). Keep username login available during provider setup. Existing accounts can attach a verified email from **My profile** before connecting Google.

The configured pilot uses **Jotcade Staging** in the [staging OAuth project](https://console.cloud.google.com/auth/clients?project=jotcade-staging). Keep the audience in Testing. Manage approved accounts under **Audience → Test users**. Run `npm.cmd run staging:identity` after any changes to provider settings. This command expects both providers to be enabled.

## Check locally

Use Node 22.11 or newer in an interactive PowerShell window at the project root. Install dependencies and browsers once per fresh checkout.

```powershell
npm.cmd ci
npx.cmd playwright install chromium firefox webkit
npm.cmd run check
npm.cmd run staging:test
```

The first suite checks the app, unit tests and browser flows. The second builds `dist-staging/`, bundles both Workers in dry-run mode and exercises authentication, assets, provider redirects, duplicate requests and the shared SQLite quota in Miniflare. Both use fixtures for OpenAI.

## Select the Cloudflare account

Create the named profile once. In the browser, sign in to the account that manages `jotcade.com`.

```powershell
npx.cmd wrangler auth create jotcade --scopes account:read user:read zone:read workers_scripts:write workers_routes:write
```

Run these two lines in each new PowerShell session.

```powershell
$env:JOTCADE_PROFILE = 'jotcade'
npm.cmd run staging:account
```

Continue only after the check confirms one active zone. Check for conflicting Cloudflare credentials in the environment if the wrong profile appears. The deployment and password scripts repeat the check and target the zone's owner.

## Deploy and open the site

Confirm the two Worker names belong to this project. Deploy the private service first. Use the interactive terminal directly so Wrangler can show DNS conflicts. Stop and review any request to replace an existing record or Worker. Only the staging hostname is in scope.

```powershell
npm.cmd run staging:deploy:ai
npm.cmd run staging:deploy
```

### App versions and release notes

Every successful `staging:deploy` or `staging:deploy:ai` gets its own patch number in a shared sequence starting after v0.1.0. The site and AI service are separate releases. Local builds, test runs, page views and failed uploads do not advance the counter. The version button opens the 100 most recent releases, newest first. The site build time shown in the dialog identifies the client actually loaded in that tab. Saved game versions remain separate.

For clear user-facing notes, add one or more short English descriptions of the changes when publishing. These are public, including on the guest game pages. Keep internal information and credentials out of the notes.

```powershell
npm.cmd run staging:deploy -- --note "Choose a saved level directly from the preview."
npm.cmd run staging:deploy:ai -- --note "The generator now preserves explicit level counts."
```

Without notes, Studio compares fingerprints for tracked areas against the preceding deployment of the same component. An unchanged build is labeled as a redeployment. The list of areas describes changes in source files and cannot describe their intent. Keep the site build up to date before deploying it.

Cloudflare's [version metadata](https://developers.cloudflare.com/workers/runtime-apis/bindings/version-metadata/) identifies each running Worker. After upload, the deploy script checks the release endpoint for its unique confirmation token. The Studio store assigns the number in a SQLite transaction on first observation of that revision. If confirmation times out, check the version button before deploying again. The public endpoint accepts only GET and calls the AI service's metadata route without invoking OpenAI. Use the deploy scripts for every release, since a version replaced outside the scripts before the site ever observes it cannot be recorded.

### Open to everyone

`STAGING_ACCESS` set to `public` in [wrangler.staging.jsonc](../wrangler.staging.jsonc) opens the homepage, Studio, My Games and contests without the staging login. Accounts, Super Admin and private projects keep their own checks, and search engines are still told not to index the site.

- Creators from before the first public deployment keep open test mode, without request or spending limits. So does anyone who logs in or signs up while the browser sends a valid staging login, which is how the live test scripts work.
- Every other account gets the limits from **Super Admin → AI & Usage**: generations per user and the shared daily and monthly budget. With [coins](coins-and-models.md) on, accounts pay for AI from their balance, the generation limit does not apply and only their usage counts toward the budget.
- New accounts also get the Free contest plan, six Blender conversions per hour and at most eight registrations per network every 15 minutes.

To close the site again, remove `STAGING_ACCESS`, create a new login with `npm.cmd run staging:password -- --rotate` and deploy the site.

### First login

For the first temporary login, leave `ACCESS_TEAM` and `ACCESS_AUD` unset and run the password command after both deployments succeed. Without a login or Access configuration the site returns HTTP 403.

```powershell
npm.cmd run staging:password
npm.cmd run staging:smoke
```

Open the staging URL over HTTPS. Enter the username and password from the ignored local file `.dev.vars.staging-login.txt`. Keep this plaintext file private. Only a digest and the seven-day expiry reach the site Worker's `STAGING_LOGIN` secret. Use `npm.cmd run staging:password -- --retry` after a failed upload of a valid login or `npm.cmd run staging:password -- --rotate` to replace it.

The smoke test needs the matching local build and login. It checks private endpoints, guest resources, mobile gameplay and AI availability without generating a game. Run `npm.cmd run staging:studio` for a full creator and guest test. This briefly publishes a test game, then withdraws it and removes its disposable account. Only use on staging. Routine local and CI tests use isolated Miniflare storage.

## Activate Super Admin

Once the site and its staging login are deployed, run `npm.cmd run staging:invite` once with the verified Jotcade profile. Keep the generated `.dev.vars.admin-invite.txt` local and private. The site receives the invitation digest and expiry as `ADMIN_BOOTSTRAP`, plus a separate `ADMIN_MFA_KEY` used to encrypt the authenticator secret. Keep that key in Cloudflare. Replacing it would lock out an enrolled owner. Use `-- --retry` only after an interrupted initial upload. Normal deployments keep the existing secrets.

1. Open [Super Admin](https://staging.jotcade.com/admin). Enter the staging credentials, then log in to Jotcade or sign up. Confirm the displayed username before activation.
2. Paste the private file's `code` and enter the Jotcade account password. Select **Set up authenticator**. The invitation expires after seven days.
3. Scan the QR code or copy the setup key into a TOTP app. Save a secure backup. Verify a six-digit code within ten minutes. The first successful verification assigns the sole owner and disables further invitations.
4. Use **Lock** before stepping away. Admin access lasts 15 minutes per verification. Unlock with the account password and a fresh authenticator code. The owner can return through the homepage's **Super Admin** link. Password reset signs out all sessions and leaves the authenticator requirement in place. There is no automatic MFA recovery in this pilot.

Use **AI & Usage** to pause new requests, change daily and monthly USD limits or set a default creator allowance. **Users** provides individual overrides. Initial limits are $0.10 per UTC day, $3 per UTC month and five successful generations per creator per UTC day. The private Worker and the interface share the [30-attempt daily cap](../src/staging-limits.json). Runner holds $0.005 per attempt and Custom 2D holds $0.05. When the budget can cover only Runner, the administrator sees **Runner only**. See [coverage and accounting details](qa/SUPER-ADMIN.md).

Run `npm.cmd run staging:world` after deploying both Workers to check the two public 2D examples, the simulation Worker policy, touch controls and local recovery without consuming any generation attempts. The [Custom 2D guide](qa/CUSTOM-2D.md) covers generation, edits and live test results.

Run `npm.cmd run staging:admin` against the deployed build to verify access restrictions. It creates and removes one ordinary test account and never reads the owner invitation. Full owner actions run locally as part of `npm.cmd run staging:test`.

## Enable real generation

In Cloudflare, open **Workers & Pages → jotcade-ai-staging → Settings → Variables and Secrets**. Add `OPENAI_API_KEY` as a **Secret** and deploy the change. Keep the key exclusively on this private Worker. Claude builds games when `ANTHROPIC_API_KEY` is also there. Install it with `./scripts/anthropic-key.ps1`, as [Coins and automatic model choice](coins-and-models.md) describes. To pause generation, set `JOTCADE_PAUSED` to `true` there.

Run `npm.cmd run staging:smoke` again. An enabled status shows the key is configured. To verify model access, use the following command once when credits are available.

```powershell
npm.cmd run staging:smoke -- --live
```

This permits one metered generation and checks the resulting 30-second runner and double jump. Staging shares **30 attempts per UTC day** across testers unless `STAGING_TEST_MODE` is `open`. Failed or timed-out provider calls count. Check [OpenAI usage](https://platform.openai.com/usage) before retrying.

## Switch to Cloudflare Access

1. Protect creator paths only, including `/api/creator/google`. Keep the player paths outside the staging gate. These include `/explore`, `/play/*`, `/dashboard`, `/library`, `/profile`, `/verify-email`, `/reset-password`, `/api/auth/*`, `/api/player/*`, `/api/explore`, `/api/play/*`, `/api/reviews/*`, `/assets/*`, `/art/*` and `/jotcade.svg`. The app checks the player's session before returning private data. Test the policies before switching authentication.
2. On `jotcade-staging`, set `ACCESS_TEAM` to the team slug and `ACCESS_AUD` to the application's audience tag. Deploy both together. Either setting disables temporary authentication. A partial configuration blocks access.
3. Verify anonymous players can start a published game and cannot access Studio or private APIs. The smoke scripts expect HTTP Basic authentication for creator access and apply only during temporary login.
4. Remove the `STAGING_LOGIN` secret and the local login file after verifying Access.
