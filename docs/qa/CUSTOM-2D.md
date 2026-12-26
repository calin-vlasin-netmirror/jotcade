# Custom 2D

## Try it

1. In [Create](https://staging.jotcade.com/), describe what the player controls, how to score and how the round ends. Choose **Create game → Custom 2D**. The editor accepts prompts in different languages and requests English game text.
2. Sign in and select **Generate with OpenAI**, or play **Pulse Patrol** or **Petal Post** as a free starting point. The prompt limit is 500 characters.
3. Play the private preview on a phone and with a keyboard. Check the objective, the score and the end screen. Select **Save game** to open Studio.
4. Choose **Edit with AI** and describe one change. Inspect the differences, play the proposal, then apply or discard it. The **Game rules** editor also supports manual rule edits. **Check and apply rules** runs the interpreter before updating the draft.
5. Publish an **Unlisted** link or choose **Public** for Explore. Visitors can play without a login. Edits and draft saves leave the last release untouched until you publish an update.

To play the three accepted live outputs without an account or credits, download [Jotcade games](jotcade-games.html) and open it in a browser. This offline preview includes the Jotcade player and simulation Worker. It does not save progress between sessions.

### Example prompts

- “Move a paddle with Left and Right. Catch falling diamonds for a point. Win at eight, lose after three misses.”
- “Build a garden puzzle with a key, a locked gate and a roaming drone. Use the arrow keys to reach the gate with the key.”
- “Pilot a ship through a field of drifting rocks. Hold Action to fire. Destroy ten rocks before they cross the bottom.”

The controls support four directions, Action (Space), Secondary (X) and touch buttons. P pauses the round. Each single-player game has an 800 × 480 playfield and up to 120 seconds. Online multiplayer, 3D scenes and arbitrary external game assets are outside this engine.

## What runs

The [private generator](../../server/openaiWorld.ts) requests a game definition with [OpenAI Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs). The provider receives the prompt and, for edits, the saved game definition. The API key stays on the private service. The site checks ownership and draft version before fetching the edit base.

The [interpreter](../../src/game2d/rules.ts) validates the object list and compiles rule strings to a fixed set of integer operations. It runs the same logic for all games. A touch rule operates on two overlapping rectangles. A timed rule can use the tick counter. A template may spawn objects with their own velocity. For example, a ship can collect a gem with `ship touch gem => add score 1; destroy other` and win with `ship if score>=3 => win`. See both [sample definitions](../../src/game2d/samples.ts).

| Limit | Value |
| --- | --- |
| Definition | 16 KiB, 40 object types, 12 globals, 48 rules |
| Graphics | 5 themes and 16 shapes with custom colors and sizes |
| Simulation | 30 ticks per second, 3,600 ticks, 72 active objects |
| Work | 12,000 work units per tick, 800,000 per run |
| Startup check | 90 simulated ticks with sample inputs |

The browser runs the platform's interpreter inside a [dedicated Worker](../../src/game2d/simulation.worker.ts). The script is built with the app. The Worker response blocks connections and script imports. The [session controller](../../src/game2d/session.ts) checks frame data and terminates a stalled Worker. The game format has no instruction for network access, script execution, navigation or storage. Validation and a short simulation can catch startup errors. A creator still needs to check difficulty, fairness and whether the objective is reachable.

Custom 2D saves use a versioned sequence of directional and action inputs. [Replay](../../src/game2d/resume.ts) reconstructs the round for local recovery, cloud validation and review eligibility. Cosmetic changes can retain compatible saves. Rule and physics changes use a new compatibility key. Existing Runner games and saves retain their own format.

## Accounting and tests

Each successful proposal uses one personal generation, including discarded proposals. A provider attempt can cost money and consume a shared slot even when validation rejects the response. Custom 2D reserves up to USD 0.05 per call. Measured token cost replaces the reservation when available. Unknown costs stay reserved for administrator review. The normal shared cap is 30 attempts per UTC day, subject to the personal limit and configured daily and monthly budgets. The service does not automatically resend failed generations.

- `npm run check` builds the app and runs unit, integration and browser tests.
- `npm run staging:test` exercises local Workers and a simulated generator. The [2D browser test](../../scripts/world-local.mjs) covers creation, edit review, applying a new draft, publishing, anonymous play, touch input and resuming a saved run to victory.
- `npm run staging:world` checks the public [Pulse Patrol](https://staging.jotcade.com/play/pulse-patrol) and [Petal Post](https://staging.jotcade.com/play/petal-post) pages. It allows only GET requests and verifies the Worker policy, scoring, save recovery and touch controls.
- `npm run test:world` takes the three accepted [game definitions](../../server/fixtures/2d), finds winning inputs and checks their scores by replaying each game. It also builds and tests the offline gallery on desktop and mobile, then uses the recorded keyboard input in Chromium to check the actual win screens. It makes no provider calls.
- The optional [live check](../../scripts/world-generation.mjs) requires a staging login file and explicit paid-run arguments. Run `npm run staging:world:generate -- --live stars unique-run-label` for **one metered attempt**. Substitute `catch` or `shooter` for the other prompts. Use a different label for each authorized run. A journal in `.tmp` prevents accidental re-use. The check signs up a temporary creator, clicks Generate once, saves the draft, publishes an unlisted release, checks anonymous play at 390 × 844, searches for a winning sequence and removes the temporary account. A search failure requires inspection because the solver tries a bounded set of strategies.

## Live creation on 22 December 2026 UTC

The final build passed 169 unit and integration tests, 31 Playwright tests and the local Workers suite. The offline browser test reached the win screen in all three games using recorded keyboard inputs. The delivered HTML matched the tested file byte for byte.

The follow-up test used five additional real OpenAI requests through the staging form. Each returned HTTP 200, was saved and published and launched anonymously on a mobile viewport. Two initial games had incorrect rules despite passing startup checks. Both were tested again with the same prompts after the fixes.

| Generated game | Result | Tokens | Estimated USD |
| --- | --- | ---: | ---: |
| Violet Drift | Three stars collected with arrow input. Won on tick 96. | 1,967 | 0.002694 |
| Neon Catch Lane | The score reached five but the catch also teleported the paddle. Rejected. | 1,884 | 0.002445 |
| Bottomline Drone Hunt | The first hit destroyed the only scoring target. Rejected. | 1,913 | 0.001659 |
| Neon Catchline | Paddle stayed in its lane. Won on tick 422 with five points. | 1,929 | 0.002340 |
| Driftfire Dock | The moving drone stayed in play. Won on tick 59 with three hits. | 1,995 | 0.001634 |

The five attempts cost an estimated USD 0.010772 in total. Account and spending limits stayed unchanged. The temporary extra allowance was removed, the normal private Worker was redeployed and the status check returned zero available attempts for the rest of the UTC day. All temporary creators were deleted.

The generator now gets a complete validated example for creation. Its instructions distinguish the actor and the other object in a collision. [Creation checks](../../server/worldMechanics.ts) recognize two narrow patterns from the original failures. They redirect a duplicated falling-object reset to its intended object and preserve a unique moving target when a repeated-hit objective would otherwise be impossible. The corrected proposal must pass the interpreter again. Existing games, manual edits and AI edits keep their own rules. The [regression tests](../../server/worldMechanics.test.ts) cover the original failures and legitimate single-hit or respawning targets.

These results cover three distinct mechanics. They do not prove that every future generated game will be winnable.

## Earlier staging checks

The first build passed 164 unit and integration tests, 31 browser tests and the local Workers suite. The deployed Studio and player checks passed with temporary accounts. The local generation flow uses a simulated provider.

The public browser checks passed on the deployed build. Pulse Patrol resumed at the saved tick with its score intact. Petal Post reached the win screen with nine taps at 390 × 844. A previous run timed out waiting for Play now. Repeated runs passed without extending the timeout.

The following tests used the real OpenAI service. The two creation requests used the same Romanian prompt for a turquoise ship that collects three gold stars. The edit used the Petal Post sample because the first creation produced no usable game.

| Attempt | Observed result | Reported tokens | Estimated USD |
| --- | --- | ---: | ---: |
| Create | HTTP 422. The interpreter rejected the generated definition. The original diagnostic did not identify the invalid field. | 1,476 | 0.002409 |
| Edit | HTTP 200. Only the requested background changed to #173A52. The original release stayed unchanged until publication. | 2,288 | 0.003974 |
| Create with extra schema constraints | HTTP 502. No usable output. The response did not establish the cause. | 0 | 0.000000 |

The live tests used three individually authorized staging attempts. Temporary exceptions have been removed. Estimated total cost was USD 0.006383. All temporary creators were removed.

The generator retained the simpler transport schema from the successful edit. It added local normalization of unambiguous spelling and formatting differences, field and rule validation, and more precise errors. The original three-star prompt below subsequently produced Violet Drift in the live follow-up.

> Vreau un joc 2D în spațiu, cu fundal violet. Mișc o navă turcoaz în toate cele patru direcții cu săgețile și colectez trei stele aurii fixe, răspândite pe ecran. La contact, steaua dispare și primesc un punct. La 3 puncte câștig. Fără inamici.

The exact game definition returned by the successful edit was published again through a temporary unlisted link on the final build. An anonymous mobile browser won that game in nine taps.

![Petal Post after the background edit, running in the mobile browser](custom-2d-petal-post.png)
