# Rating and review checks

Open [Rooftop Rush](https://staging.jotcade.com/play/rooftop-rush#reviews) to read reviews as a guest. Start a new round. After a win or a loss, select **Rate this game**, choose one to five stars and optionally type up to 500 characters. Sign in from the form and confirm with **Post review**. A guest can always replay without posting.

## How to run the checks

| Command | Coverage |
| --- | --- |
| `npm test` | Miniflare SQLite, all [20 lifecycle cases](review-cases.json), visible averages, permissions, expired or reused tickets, stale edits, retries, input validation, rate limits, private reports and origin checks |
| `npm run check` | TypeScript, the static build, the full unit suite and Playwright regressions for gameplay and responsive layouts |
| `npm run staging:test` | Local Workers and real browser sessions. Phone sign-in, guest draft, keyboard stars, explicit submission, edit, delete, report, private issues, moderation, audit and public versus unlisted games |
| `node scripts/studio-local.mjs --reviews-only` | Repeat the player flow using the local bundles from the latest staging test |
| `npm run staging:reviews` | Read the live public API and open reviews and the issue form on a phone and desktop. This check never posts feedback. |
| `npm run staging:studio` | Exercise an isolated game through unlisted, public and withdrawn states on staging. The fixture and its temporary accounts are removed after the run. |

## Behavior to verify

- The Worker issues a ticket at the start of a fresh public round. It replays the checkpoint against the live release and checks elapsed time. Continuing an old save does not grant a new vote. A completed guest round can be claimed once in the same browser for 30 minutes, on the same live release. The tab keeps a draft for up to one hour during sign-in. A valid round discourages spam but cannot establish who played.
- Once signed in, a player who qualified can return to rate the game. One editable vote follows the stable game ID across releases. The review shows the last verified release for that rating. Stars without a comment count toward the average. The public list shows up to 50 recent written reviews in groups of five. The author's own vote is available separately.
- **Explore**, the public game and **My Games** show the visible average and rating count. Unlisted, blocked or withdrawn games have no public review feed. Republishing preserves existing votes and moderation decisions. Creators can report abuse and cannot rate their own game.
- In **Super Admin → Reports**, dismiss a report, hide a review, or restore it with a recorded reason. Hiding removes the vote from the public score. **Game issues** is a private queue and remains separate from ratings.

## Local test captures

These screenshots use disposable accounts and sample content. No demo ratings are seeded on staging.

| Guest form | Signed-in player |
| --- | --- |
| ![Guest selects four stars before signing in](review-form.png) | ![Player edits or deletes a review on a phone](reviews-mobile.png) |

![Public game with a written review on desktop](reviews-desktop.png)

![Super Admin moderation and private issue queues](admin-reports.png)
