# Player reviews

[MVP scope](MVP.md) · [Guest play](PUBLISH-AND-PLAY.md) · [Acceptance cases](qa/review-cases.json) · [Design prompts](design/IMAGE-PROMPTS.md)

**Staging** · Anyone can read reviews on a public game. Playing, replaying and sharing stay available to guests. Publishing a review requires a signed-in player who has finished a new round. A creator invitation is unnecessary.

![The round result, optional review form and published ratings for Rooftop Rush](design/Jotcade-Game-Reviews.png)

## Player journey

1. On a public game, offer **Rate this game** after a win or game over. Keep **Play again** primary. Never interrupt a round or make review submission a condition for another life.
2. Select 1–5 whole stars and optionally enter up to 500 characters of plain text. Start with no stars selected. Show the numeric selection and remaining characters. Label the control for keyboard and screen reader users.
3. Guests can compose first. **Sign in to post** returns them to the same game and restores the draft in the same browser. Show the public display name and let them confirm **Post review**. Never publish automatically after sign-in. If the draft cannot be preserved, warn before leaving the page.
4. Show **Edit** and **Delete** to the author. If a returning player already has a review, open it for explicit editing instead of silently replacing it. Keep **Report** available on other people's reviews.
5. Keep **Report a game issue** separate from public ratings. Players can report a game that fails before the first round. Bug reports and private playtest feedback never affect the score.

## Scores and visibility

- Show the rating and count on public Explore cards, the play page and in My Games. Use **No ratings yet** for an empty game. Display recent written reviews with a public alias, stars and the date. Label older releases when useful. Never show email addresses.
- Use the arithmetic mean of visible ratings, rounded once to one decimal for display. A star-only rating contributes to the count and average. Only entries with text appear in the written list. For example, 4 and 5 give **4.5 · 2 ratings**. Editing the 4 to a 3 gives **4.0 · 2 ratings**.
- A review belongs to a stable game ID. Store the release played when submitting or revising a rating. Updating the game keeps existing reviews and never creates a second vote. Show the creator the version that prompted the feedback.
- Drafts, unlisted games, withdrawn games and blocked releases have no public reviews or rating summary. Enforce visibility in the API and cached pages as well as the UI. Disable posting while hidden. Restore previously visible reviews when the same game becomes public again. Never restore a deleted or moderated review through a visibility change.

## Minimal implementation

| Area | Behavior |
| --- | --- |
| Eligibility | Record a server-issued play session for a live public release, including a gameplay start and a win or loss. Use a short-lived, single-use reference to carry a guest round through sign-in. Bind it to the same browser, game and release. A page open, automated playthrough, Studio preview or unlisted round cannot qualify. This check discourages casual spam but cannot prove a human played. |
| Accounts | Reuse Jotcade player and creator sessions. Reject the game's owner even if they submit through another client using their owner account. Suspended users cannot post. The staging browser skips recording automated test rounds. |
| Storage | One review per game and account, enforced with a database uniqueness rule. Keep rating, optional text, played release, visibility state and timestamps. Count only visible rows. Apply create, update and delete atomically and refresh all affected summaries. |
| Reliability | Deduplicate repeated submissions. Check the current game visibility again when saving. Preserve the draft across recoverable failures. A request for a superseded edit cannot overwrite a newer revision. Reading or posting a review makes no OpenAI call. |
| Abuse controls | Validate scores and text on the server, limit posting and reporting frequency, and show text as plain text. Offer no credits, money or in-game rewards for a rating. Do not use ratings to calculate earnings or rank games during the pilot. |
| Moderation | A player or creator can flag spam, harassment or other abuse in **Report**. A report alone never changes the score. Super Admin can dismiss, hide or restore with a reason and audit record. Hidden items leave the average and list together. Authors cannot undo moderation by editing. Creators cannot remove criticism. |

## Review acceptance criteria

The [review fixtures](qa/review-cases.json) cover the lifecycle and aggregate score. The [browser and API suite](qa/GAME-REVIEWS.md) covers guest sign-in, keyboard navigation, permissions and conflicting edits. The mockup contains sample reviews for illustration. Every real game starts with zero ratings.
