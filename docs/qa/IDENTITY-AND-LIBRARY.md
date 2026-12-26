# Identity, profile and library

## Try it on staging

1. Open [Dashboard](https://staging.jotcade.com/dashboard) and choose **Need an account? Sign up**. Select **Sign up with email**. Open the email and choose a public username and a password of 15–128 characters. The account is created when you submit this form. A creator can then use the same credentials on the protected [creator homepage](https://staging.jotcade.com/).
2. Existing users should log in and go to [My profile](https://staging.jotcade.com/profile) → **Sign-in & recovery**. Add an email with the current password, then open the link while signed in to that account. This keeps the same user, games and saves. For a new address, a verification link lasts 30 minutes.
3. Log out and log back in using the verified address or username. **Forgot password?** sends a 20-minute reset link to a verified address. A successful reset ends all sessions, invalidates pending links and sends a notification. The Super Admin authenticator remains required.
4. If Google is configured, use **Continue with Google** for a new account. A new Google identity receives a generated public handle and can set a password by email. To connect an existing account, sign in using its original method, verify the matching address and select **Connect Google** in **My profile**. Matching email addresses alone never merge accounts.
5. Edit the private display name, bio and one of six built-in avatars. Reload the profile. The selected avatar also appears in the player menu. The public creator handle stays unchanged.
6. Add a game to favorites from its play page. Pause and save a run. Check **Saved to cloud**, then open [My Library](https://staging.jotcade.com/library) on another device. Try **Continue**, **Favorites**, **Recent**, **Cloud saves** and search. Open the game and choose **Continue game** to resume.

The dashboard highlights a resumable game, personal stats and recent activity. Creators also see their games and play counts. Recent activity reflects synced game progress. Guest saves remain on the current device until imported. Favorites are limited to 500 per player. Withdrawn or blocked games disappear, and a replacement unlisted link must be opened again before it can appear in the library.

## Account email previews

All four emails use a shared responsive layout, embedded pixel art and a plain-text alternative. The controls and instructions remain readable when images are blocked. The samples below use dummy credentials.

| Email | Action | Desktop | Phone |
| --- | --- | --- | --- |
| Complete your Jotcade sign-up | Finish sign-up within 30 minutes | [Desktop](email/signup-960.png) | [Phone](email/signup-390.png) |
| Verify your Jotcade email | Verify the address within 30 minutes while signed in | [Desktop](email/verify-960.png) | [Phone](email/verify-390.png) |
| Reset your Jotcade password | Choose a new password within 20 minutes | [Desktop](email/reset-960.png) | [Phone](email/reset-390.png) |
| Your Jotcade password was changed | Sign in again or start recovery from the dashboard | [Desktop](email/changed-960.png) | [Phone](email/changed-390.png) |

Edit copy and layout in [email.ts](../../server/staging/email.ts). Rebuild the included PNG artwork using `node scripts/mail-art.mjs` after editing [the pixel art](../../scripts/mail-art.mjs). The Worker sends only the image for the selected message. The [Cloudflare](https://developers.cloudflare.com/email-service/api/send-emails/workers-api/) and [Resend](https://resend.com/changelog/embed-images-using-cid) adapters reference the image by Content-ID. No image server is required.

Run `npm run test:email` to regenerate local samples in `.tmp/email` and check rendering in Chromium and WebKit. The script substitutes the included PNG for the mail client's Content-ID lookup. It never sends a message. Browser previews cannot reproduce all email client styles or dark mode adjustments.

Staging version `0600138c-8947-4006-b719-1c66aacfa0af` introduced the HTML templates. All 114 Vitest tests passed, including the six template checks. Both browser engines passed the four widths and image-free checks. The local Workers test opened the HTML links from the fixture mailbox and verified the matching text links. The live staging identity and mobile game checks also passed after deployment.

## Data and access

The SQLite upgrade adds identities, email actions, player profiles and library entries to the existing StudioStore. An account keeps its original player ID. Old cloud saves work without a fresh play. Only the signed-in player can see their private library. The published-game response excludes profile data and account email.

The [provider runbook](../STAGING.md#sign-in-providers) covers the site Worker settings. Email links carry a random single-use value in the fragment, removed when the page opens. Only a digest is stored in the actions table. Opening a page does not complete an action. Signup and recovery give generic responses and apply rate limits. See [OWASP password recovery guidance](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html).

Google sign-in verifies the signed ID token, issuer, audience, nonce, subject and email verification. A short-lived HTTP-only cookie binds the authorization attempt to the browser session, requested role, allowed return path and PKCE verifier. Player entry does not grant access to creator APIs.

## Automated verification

| Command | What it checks |
| --- | --- |
| `npm run check` | TypeScript, build, unit and integration tests, responsive layouts and browser game flows |
| `npm run staging:test` | Isolated Workers, Studio, saves, admin and simulated providers. The test mailbox is local and the signed Google responses use disposable test keys. |
| `npm run staging:smoke` | Staging routes, deployment bundle, mobile game and creator gate. No paid generation by default. |
| `npm run staging:players` | Live phone and tablet flow, profile reload, favorites, library, cross-device resume, conflicting saves and cleanup |
| `npm run staging:identity` | Requires both providers. Checks protected endpoints, OAuth scopes, redirect and cancellation with and without the browser cookie, mobile email forms and missing links. Sends no email. |
| `npm run staging:studio` | Temporary creator, publication, guest play, rollback, player library, withdrawal and cleanup |
| `npm run staging:admin` | Checks access restrictions using a temporary ordinary account |

The simulated email tests cover registration, explicit verification, expired and reused links, login, password reset, session revocation and attaching an address to a legacy account. The Google tests cover PKCE, signing, rejected claims, state and session checks, duplicate addresses and role boundaries. After configuring providers, verify delivery in a consenting test inbox and sign in using an authorized Google test user. A successful options request only confirms configuration.

Local mobile fixtures show the [dashboard](my-dashboard.png), [library](my-library.png) and [profile](my-profile.png). Providers were disabled in the screenshot fixture.

## Staging verification on 21 December 2026

Site Worker version `2802f82b-7b95-4dc0-b799-af1c5e3ebf7f` includes the Cloudflare sender. The final build passed 108 Vitest checks, 31 Playwright checks and the isolated Workers suite. Live checks passed for the bundle and mobile game, identity forms, Studio publication and withdrawal, two-device player saves, profile editing, favorites and admin access restrictions. The first Studio and account page checks timed out shortly after deployment. They passed on retry. The smoke tests removed their temporary users and made no paid generation calls.

After the site deployment, Google OAuth was configured in the separate `jotcade-staging` project. The audience is External in Testing. Both Worker credentials are encrypted. The updated live identity test passed with Google and email enabled.

A separate browser check completed a real Google sign-in with the authorized test account. The dashboard opened, and My profile displayed the matching verified address and connected Google identity. One approved **Set a password** request was marked **Delivered** in Cloudflare Email Sending. The test stopped before opening that link. The actual password change, invalidation of sessions and email signup were tested with the isolated test mailbox.
