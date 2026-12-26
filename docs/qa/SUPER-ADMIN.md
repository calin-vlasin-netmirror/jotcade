# Super Admin verification

Use the [staging guide](../STAGING.md#activate-super-admin) for owner enrollment. Super Admin is an English-language, single-owner pilot for [Jotcade staging](https://staging.jotcade.com/admin).

Local fixtures show the [desktop overview](admin-overview.png), [review moderation queue](admin-reports.png) and [phone spending controls](admin-usage.png).

## Staging verification on 21 December 2026

The final run passed 76 Vitest tests and 31 Playwright scenarios, plus all three Workers integration suites. A timing issue in the guest artwork test was fixed by waiting for both resources. A previous parallel run missed a jump on tablet. The full browser suite passed on the repeat run.

The deployed site served the matching bundle and rejected admin access for visitors and ordinary creators. The sign-in and activation pages loaded on a phone viewport. Publishing, anonymous play, updating, discovery, withdrawal and test account cleanup passed. No owner was claimed. The AI service reported enabled, with zero paid requests submitted by these checks.

The workstation's default resolver returned a name-resolution error for staging. The live checks used public DNS in the test processes only and verified HTTPS for the original hostname. No system settings changed.

| Deployed Worker | Version |
| --- | --- |
| jotcade-staging | `c852856f-58f8-4ea1-8c3b-bc194ad67dda` |
| jotcade-ai-staging | `319f71ec-98e0-456f-8a08-65d3e0efb2d4` |

## What to expect

- **Overview** shows account and release totals, activity, estimated spend, amounts held for review and the remaining shared request allowance. Use Refresh for a new snapshot.
- **Users** allows search, suspension, reactivation and individual generation limits. Suspension signs out existing sessions. It leaves published releases available to guests. Use Games to block a release independently. The owner cannot be suspended or removed.
- **Games** includes public and unlisted releases. Blocking removes a game from Explore, disables the link and prevents republication. A player who already loaded the game may finish a round. Restoring a block respects any intervening withdrawal by the creator. Private drafts and generation prompts are excluded.
- **Reports** groups reported reviews, hidden reviews, the 100 most recent visible ratings without open reports and private game issues. Dismiss closes reports while keeping the review visible. Hide review closes reports and removes the rating and comment from public results. Restore review includes both again. If the author edits the review during moderation, refresh and read the new revision before acting. Resolve issue closes a gameplay report without changing the score.
- **AI & Usage** applies a global pause, daily and monthly USD budgets and a default daily allowance. A creator can have one generation in flight. A successful generation uses one personal allowance unit. Failed requests may still cost money and count against the shared attempt cap. Changes apply to future requests.
- **Audit log** shows the 100 most recent owner actions. Changes require a reason. Avoid entering credentials or personal information in reasons.

## Metering

The site reserves $0.005 against both applicable UTC periods before each bounded runner request. It settles the reservation using input, cached input and output token counts from the private Worker. Estimates use [GPT-5.4 mini standard rates](https://developers.openai.com/api/docs/models/gpt-5.4-mini) as configured in [usage.ts](../../server/staging/usage.ts). Update the rate version and reservation when changing the model, token limits, schema or pricing. Usage before metering began is excluded from cost estimates.

If a charge cannot be established, the reservation stays held. Interrupted jobs become eligible for review after two minutes. Verify charges with [OpenAI](https://platform.openai.com/usage) before reconciling each request once. The estimate excludes activity outside this staging app. The provider holds the authoritative billing and credit balance. Pausing stops new work and does not cancel calls already submitted.

## Automated checks

| Command | Coverage |
| --- | --- |
| `npm run check` | TypeScript, production bundle, Vitest and Playwright. Includes budget races, UTC boundaries, duplicate submissions, failed and ambiguous responses, personal limits and guest gameplay. |
| `npm run staging:test` | Build and dry-run both Workers, then exercise isolated Miniflare storage. Creator and guest scenarios, authenticator enrollment and replay rejection, session rotation, access checks, moderation, budget enforcement, reconciliation, audit, locking and sign-out. |
| `npm run staging:admin` | Verify the deployed build and staging gate, deny privileged API access to visitors and a temporary creator, then delete the test account. |
| `npm run staging:smoke` and `npm run staging:studio` | Check staging access, AI availability, guest gameplay, publishing, updates, withdrawal and cleanup. |

The privileged checks use a temporary owner and simulated OpenAI responses locally. A local fixture marks a player as eligible to rate a game. The suite verifies dismissal on desktop, hiding on a phone, restoration on a tablet, changes to the public rating, rejection of stale decisions, guest issue resolution and the audit trail. The live checks leave owner enrollment to the operator and do not submit paid requests. For responsive screenshots of the fixture dashboard, run `npm run staging:test -- --screenshots`. The files are saved under `.tmp/`.
