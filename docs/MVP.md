# Jotcade MVP

**Build status** · [Run the staging app](../README.md) · [AI editing](qa/AI-EDITING.md) · [Reviews](qa/GAME-REVIEWS.md). The private creator pilot and live monetization are pending.

[Build plan](IMPLEMENTATION-PLAN.md) · [Review flow](GAME-REVIEWS.md) · [Mobile designs](RESPONSIVE-DESIGN.md) · [Release tests](TESTING.md)

## The first result we want

A creator describes a rooftop runner, adds double jump in Studio and shares a public link. A friend opens it on a phone, plays without an account and posts a review after signing in. The creator reads “The last gap is tricky,” adjusts the level and publishes an update at the same address. The original rating still counts once.

**MVP scope.** Start with one configurable 2D runner template and a small approved art library. Rooftop Rush is the reference game. Use the template to generate distinct playable games with OpenAI. Show only working examples in Explore. Keep the same capabilities on desktop, tablet and phone.

## Who can do what

| Person | First release |
| --- | --- |
| Guest | Browse public games and reviews, play a public or unlisted link, replay, share a score and report a problem. No sign-in wall. |
| Signed-in player | Publish a rating after playing a public game. Write, edit or delete their own review. Anyone can create a player account for this purpose. |
| Invited creator | Use the same account to create, preview, edit, restore, publish and withdraw games. In **My Games**, see draft and published status, plays, rating count, average and recent feedback. |
| Owner | Use a protected Super Admin area for invitations, budgets, pausing generation, release checks, reports, review moderation and simulated financial statements. |

## Build order and exit criteria

The sequence matches the [implementation milestones](IMPLEMENTATION-PLAN.md#delivery-sequence). Each milestone ends with a working demonstration and automated checks. The first four work without paid model calls. Milestone 1 also has an [optional local OpenAI preview](../server/README.md) for the owner. Shared AI generation remains in milestone 5.

| Milestone | Minimum deliverable | Move on when |
| --- | --- | --- |
| 1. Play | Responsive homepage, one hand-authored game, touch and keyboard controls, automated player. | The same game can be won, lost and restarted. A deliberately impossible gap fails the check. |
| 2. Create | One sign-in flow, player and creator permissions, My Games, Studio, autosave, preview, simulated edits and version history. | A creator restores a draft after a refresh. A player without an invitation cannot generate or edit games. |
| 3. Operate | Admin MFA, creator invitations, budget reservations, pause, audit log, quality report and basic moderation queue. | Repeated requests cannot spend the same allowance twice. Pausing generation leaves guest play available. |
| 4. Publish and review | Public and unlisted links, Explore, play counts, optional post-round reviews and moderation. | An outsider plays, signs in, posts and edits one review. The creator sees it. Unlisting removes it from public view. Republish and withdrawal tests pass. |
| 5. Generate | OpenAI creates or edits a validated game description. Run the same player checks on every candidate. | At least 18 of 20 supported prompts produce relevant playable results in staging. A failed edit leaves the previous game live. |
| 6. Pilot | A monitored release for ten invited creators. Run the full sharing, moderation, recovery and accounting tests. | Critical tests pass on the release candidate. Observe actual creator and player outcomes before expanding access. |

**Across milestones** · Keep the [seven monetization components](IMPLEMENTATION-PLAN.md#monetization) in the design. Use test events and example balances to exercise the proposed 80/20 split. No live ads, charges, cash payouts or rewards for reviews. Keep the public pilot free of simulated financial claims.

## First development task

- [x] Build a mobile and desktop play page with one fixed Rooftop Rush level and a visible **Play now** button.
- [x] Implement movement, jumps, coins, collision, finish, game over, pause and replay. Record a repeatable input sequence.
- [x] Test a second midair jump with the setting disabled and enabled. Insert an impossible gap to verify that a broken level is caught.
- [x] Emit one local round-start event and one win or loss event per completed run. Label test rounds separately. Counts and review eligibility are deferred to milestone 4.
- [x] Open the demo in a fresh signed-out browser. Capture the automated result for keyboard and touch. Verify that playing makes zero AI requests.

## Pilot decisions

The targets below are proposals for a small usability pilot. Keep the raw counts alongside the rates.

- **Can people publish?** Aim for at least seven of ten invited creators to share a game without help, and three to start a second project within a week.
- **Do links work for outsiders?** Check each shared game from a signed-out device. Track link opens, actual starts, finished rounds and replays separately. Exclude previews and automated sessions.
- **Is feedback useful?** Count eligible public rounds, review forms opened, sign-in returns, first reviews posted and games reviewed by someone other than the creator. Count edits separately. Ask creators which comments influenced a change. A proposed early signal is three distinct games receiving an independent review.
- **What would block a wider release?** Unresolved critical failures, leaked drafts or unlisted data, duplicate charges, broken shared links, or an untested rollback. Check real generation costs and moderation workload before widening invitations.

## After the pilot

Prioritize a second game template using the prompts that creators could not complete. Defer replies, helpful votes, rating-based rankings, social profiles, global leaderboards, cloud saves, remix, marketplace, live payments, arbitrary code generation, multiplayer and 3D. Revisit these using pilot evidence.
