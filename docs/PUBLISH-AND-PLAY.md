# Publish and play

[Implementation plan](IMPLEMENTATION-PLAN.md) · [Responsive design](RESPONSIVE-DESIGN.md#sharing-and-guest-play) · [Full-size mockup](design/Jotcade-Publish-and-Play.png)

**Pilot goal** · Send one link to someone who has never used Jotcade. They open the game in a browser, tap **Play now**, finish a round and challenge a friend. Playing and sharing are open to guests. Publishing games and posting [player reviews](GAME-REVIEWS.md) require sign-in. This is a proposal. The example address and screenshots illustrate a future release.

![A creator publishes Rooftop Rush, copies its link and a friend sees Play now](design/Jotcade-Publish-and-Play.png)

## What the creator does

1. In Studio, test a saved version and press **Publish**. Confirm the game title, cover, one-line description, controls and public creator name. Keep the email, prompt, edit history and drafts private.
2. Choose **Public** or **Unlisted** explicitly. **Keep as draft** cancels publication. Show which version is about to go live, including any visibility change.
3. Run the [automated player checks](TESTING.md#how-the-automated-player-works) on the selected version and prepare its release files. A missing asset, unreachable level or inconclusive test holds the candidate. Show **Your game is live!** only when the player can load the approved version. A failure leaves the last good release in place. Repeated taps return the same result.
4. Offer **Copy link**, **Share** and **View game**. Share the game URL rather than a Studio, storage or sign-in URL. Provide selectable text if automatic copying fails.

### Who gets access

| Creator choice | Who can play | How people find it |
| --- | --- | --- |
| Keep as draft | The signed-in owner previews the draft in Studio. | No external draft link. An existing published version stays live. |
| Unlisted | Anyone with the current link, including someone who received a forwarded copy. | A long, random link. Omit the game from Explore, public creator listings, search and sitemaps. |
| Public | Anyone, with or without an account. | A stable public link and an entry in Explore. |

Example public address — `https://jotcade.com/play/rooftop-rush`. Reserve a unique slug on first public release and add a suffix if the title is taken. Keep the address stable across title changes. Never reassign an old link to a different game.

For **Unlisted**, issue an opaque address such as `/play/u/<random-token>`. Explain “Anyone with this link can play and forward it.” Offer **Replace link** to invalidate a shared address. Keep link tokens out of analytics, third-party referrers and application logs. Use generic preview metadata and request no indexing. A future invited-only mode would need an explicit access list and authenticated players.

## What the recipient sees

- Open the shared URL directly on a phone, tablet or desktop. Show the cover, game title, byline, **Play now** and “No account needed.” Do not redirect to the homepage, require an app, request an email or create an account behind the scenes.
- Start the game inline on the first tap. Provide touch or keyboard instructions, optional fullscreen, pause, restart and a visible **Report** action. Never require access to Studio, an invitation, a payment method or an OpenAI credential.
- After the round, offer **Play again** and **Share score**. Example share text — “I scored 840 in Rooftop Rush. Can you beat it?” Include the same playable link. The recipient starts their own run. The shared score is a friendly challenge, with no prize or verified ranking.
- For public games, provide a social preview with the title, cover and creator name. A message preview, page refresh or automated visit never counts as a round.

### When sign-in helps

**Pilot.** Guest play works even if the browser blocks storage. When possible, Jotcade remembers a checkpoint and personal best in the current browser. Clearing browser data can lose them. Signing in enables [cloud saves](qa/RELEASES-AND-PROGRESS.md). Players choose whether to import their guest run. Invited creators sign in through Studio to save, edit, publish and review their own play counts.

**Reviews in the pilot.** After a round on a public game, guests can select stars and optionally write a review. Keep the draft through sign-in. Posting is available to players without creator invitations. Keep reviews and aggregates hidden on unlisted, withdrawn and blocked games. [Review journey](GAME-REVIEWS.md#player-journey)

**Later.** Extend the player account with favorites or following creators. Keep replay and sharing available without signing in. Keep public leaderboard participation optional and validate competitive scores separately.

## Updates and withdrawal

Publication and [monetization](MONETIZATION.md) are separate choices. Playing and replaying a free game remain available without login or ad completion. A first publication starts with monetization off. Keep a stable game identifier for reporting across updates. Recheck each release for ad eligibility, retaining the earnings history of earlier versions.

- **Publish update** switches the active release after validation. New visits to the same link see the new version. Existing rounds keep their starting version. Restoring an older release follows the same checks.
- **Change visibility** explains the impact before confirmation. Moving from Public to Unlisted removes public discovery, retires the public route and issues a fresh unlisted link. Moving from Unlisted to Public retires the old private-share address and supplies the public URL.
- **Unpublish** removes discovery and disables fresh loads through all active links. Show “This game is unavailable” without exposing prior game details. Clear cached metadata and retire unlisted links. A moderator block also stops the creator from republishing until review. Downloads, prior message previews and running copies may remain on other devices.

## How the link works

The Jotcade play page checks the game’s publication status and visibility on every new load. Load the approved version and its assets from Cloudflare through the isolated player described in the [architecture](IMPLEMENTATION-PLAN.md#runtime-and-data-boundaries). Keep drafts and storage listings private. Require a valid unlisted link for that game’s release data. A stale page cache or direct manifest request must never bypass withdrawal.

Count starts, completions, replays and share actions per release. Count a start on the first actual gameplay event, deduplicate repeated events within a round and label the metric **Plays**. The creator sees aggregate counts. Opening, playing and sharing never call OpenAI or consume creator credits. Hosting and delivery remain separate costs.

For the pilot, any external site can link to the play page. A later **Embed** option could let a creator allow an approved public game to run inside another site. Apply the same visibility and withdrawal checks before showing a player there.

## Acceptance test before the first paid generation

Use a prepared game in a public test environment with the AI Worker disabled. Only guest play routes and their required resources should be externally accessible.

1. Publish version 1 as Unlisted. Send its URL to a phone on cellular data with no session. Verify it is missing from Explore. Play, restart, report and share without an account.
2. Save a double-jump draft. Open the old link in a fresh browser. Version 1 still plays. Publish the update and reopen the same link. Double jump now works.
3. Replace the unlisted link. The previous URL must fail. Switch to Public, check the new public URL in Explore and open it from a separate device. Confirm there is no access to edit or inspect private drafts.
4. Check that a message preview registers no play, that one actual round registers once and that no OpenAI request or credit deduction occurs.
5. Unpublish the game. Reopen the link on a previously used device and in a fresh browser. Verify both show the unavailable state and the old release cannot be newly loaded from its manifest. Test a moderator block separately.
