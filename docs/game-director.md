# Game Director · stage 27

Open a saved private draft in Studio and choose **Director** below the chat box. Finish or discard any active preview edit first. The inventory counts mechanics from the saved configuration. A bunker also runs the deterministic escape solver and replays its inputs to report keys, doors and ticks. A failed replay leaves escape unconfirmed. Even a successful replay covers only one route.

## Make it better

Leave the goal blank and choose **Make it better** to ask for two small improvements and an observable way to compare each preview with the saved game. A typed goal changes the action to **Review and plan**. Both paths make one AI request and leave the playable draft unchanged.

The review uses an automated test of the saved game. The runner test attempts the full course. A platformer follows the first stage for up to 1,200 ticks. A custom 2D game receives 120 ticks of movement and action input. A Creative project runs its scripted controls and idle comparison. An arena runs 30 opening ticks to check hero movement and the first wave. Short tests cannot establish long-term balance or rule out a winning route.

For a public release, **View playtest results** reads the creator’s existing playtest lab. After ten starts, a separate unchecked box offers to include refreshed release totals in the AI review. These include starts, verified finishes, wins, average verified duration and a frequent loss area when at least three losses occurred in the same area. Device and experiment groups, individual records, player identifiers and retention data are excluded. The server checks ownership through the lab and rejects changed releases before reserving AI usage. A public release may differ from the draft. An unfinished start does not prove a loss.

## Plan and build

1. Enter goals and constraints in **Private design brief** and choose **Save brief and plan**. This is free and keeps the current game version.
2. Enter a goal in your own language. For example, try “Păstrează harta și cele 3 cartele. Activează patrularea celor 4 gardieni, apoi crește muniția la 60 de gloanțe.”
3. For a visual review, start **Play preview** before opening Director. Inspect the thumbnail and check the opt-in box. The image is a single canvas frame, so motion, controls outside the canvas and later scenes require separate checks.
4. **Review and plan** uses one AI discussion request. Inspect the observations, optional visual feedback, proposed brief and test for each step. **Replace brief and plan for review** stages a replacement locally. Save to keep it, or close and discard to retain your previous plan.
5. **Use in chat** copies one editable request. Send it to discuss or generate a playable preview. Inspect **Director checks**, test the changes, then apply or discard. A generation follows the usual Studio quota. Check completed steps manually and save the plan. Director flags plans last saved against an older draft.

The gameplay comparison uses the same signature as save compatibility. It can flag changes to rules, layouts, engines, counts, scripts and incomplete playtests. A lower count may be intentional. Director also checks for camera changes, visual changes when asked to preserve the style, and maze edits where the escape solver cannot confirm a route. Matching signatures do not prove visual quality or that every request was met. Quantity checks recognize common English and Romanian wording.

## Storage and AI context

- The signed-in owner reads or saves the document at `/api/games/{id}/director`. SQLite stores a brief up to 900 characters and up to four steps in `director_docs`. Draft version and independent document revision prevent stale writes. A conflict returns 409. Reopen the latest draft and review the saved plan before retrying. Permanent project deletion cascades to the document.
- `POST /api/director` accepts a saved project ID, version, goal up to 1,200 characters and optional inline JPEG and public release number for insights. The site resolves the game, notes and any requested player results itself. It sends measured facts, a bounded summary including Creative script excerpts where applicable, saved notes, plan titles and completion flags, and up to five recent creator requests to OpenAI. Image and results sharing default off each time. The thumbnail is capped at 640 × 400 and 128 KiB encoded. The Worker requests no provider storage. Jotcade does not persist the frame, observations or visual feedback.
- The plan stays outside game revisions, public releases, exports of the playable draft and remixes. Applying a chosen step can visibly change the released game. Chat requests made from a step enter normal private chat history. Subsequent AI discussions and edits receive the saved brief as untrusted preferences when the request fits. It is separate from engine routing, local commands and web search queries.
- Requests use existing discussion reservations, duplicate protection, and usage settlement. The resulting proposal never writes the game. Check usage before retrying after an interrupted review.

## Verification

Run `node node_modules/vitest/vitest.mjs run server/gameDirector.test.ts server/staging/accounts.test.ts server/staging/site.test.ts server/staging/ai.test.ts -t Director` for the focused tests.

`node scripts/director-live.mjs` builds an isolated staging client and both Workers under `.tmp/director-27`. It runs Chrome against local Miniflare with ephemeral SQLite and a simulated AI provider. Set `JOTCADE_CHROMIUM` to override the Chrome executable. The test checks a nonempty WebGL frame, consent, Romanian review, private notes in chat and generation, preview before apply, mobile layout, revision conflicts and cleanup. Screenshots go under `.tmp/director-local-*.png`.

Follow with `node scripts/director-improve.mjs` to use those local bundles in a fresh disposable database. It creates ten guest starts and verifies four losses using the runner replay engine. The mobile test opens **View playtest results**, checks that sharing defaults off, then exercises **Make it better** with aggregate sharing enabled. No live site or AI service is involved.

Only `node scripts/director-live.mjs --staging --metered` uses real staging and incurs AI usage. It requires a valid local staging login, creates one temporary creator, makes one vision review, one discussion and one generation, keeps the 3D draft private, and attempts account deletion in a finally block. It prints estimated usage in micro USD. It never deploys.
