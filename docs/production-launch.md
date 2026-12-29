# Launching the closed pilot

A runbook for jotcade.com. Nothing here has been run. Every step that creates, changes or publishes something needs the owner's approval at that moment, and secrets are typed by the owner, never by an assistant or into a file.

The pilot: everyone can play. About 20 invited people can create, with free coins. Payments, the market and sponsors are closed. AI stops at USD 40 a month. [Paying for coins](coin-payments.md) lists what real payments need later.

## Before launch

1. Owner decisions: minimum age (now 16, see [checks](moderation.md)), who approves public games (now the owner), the address for [alerts](alerts.md) (now the owner's own), and the company data for the [legal pages](legal-pages.md). A lawyer approves both pages.
2. The full test suite, then `npm run build:production`. It checks the types, the separation from staging and the finished files.
3. On staging, the Overview page shows a copy from last night and a passed rehearsal, see [backups](backups.md).

## Provision, in this order

1. Check the target Cloudflare account.
2. Create the buckets `jotcade-art-production` and `jotcade-backup-production`.
3. Deploy the AI Worker with `wrangler.ai.production.jsonc`. It starts paused.
4. Owner sets on the AI Worker, with `wrangler secret put`: `PRODUCTION_OPENAI_API_KEY` and `PRODUCTION_ANTHROPIC_API_KEY`. Use new keys with their own spending limit at the provider, not the staging ones.
5. Deploy the site with `wrangler.production.jsonc`. It has no route yet, so nobody can reach it.
6. Owner sets on the site Worker: `PRODUCTION_ADMIN_BOOTSTRAP` (digest and expiry of a one-time activation code), `PRODUCTION_ADMIN_MFA_KEY`, and for Google sign-in `PRODUCTION_GOOGLE_CLIENT_ID` and `PRODUCTION_GOOGLE_CLIENT_SECRET` with the redirect `https://jotcade.com/api/auth/google/callback`.
7. Verify the sender `accounts@notify.jotcade.com` for email.

## Open the site

1. Add the route for `jotcade.com` to `wrangler.production.jsonc` and deploy the site.
2. The owner opens Studio, chooses Sign up and uses the activation code as the invitation code. This works only while there is no owner. Then the owner activates the console at `/admin` with the same code.
3. Check as a visitor: the home page, one game, a contest page. `/market` must answer 404.
4. Set `JOTCADE_PAUSED` to `false` on the AI Worker, build one small game and compare its cost in the console with the provider's own page.
5. Create the invitations in the console, under Users. Each code is shown once, works for one person and expires after 60 days.

## If something goes wrong

- Pause AI from the console, or set `JOTCADE_PAUSED` back to `true`.
- Remove the route to take the site offline. The data stays.
- `wrangler rollback` returns to the previous version of one Worker.
- Never point jotcade.com at staging.
