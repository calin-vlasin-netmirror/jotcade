# Better games at a lower cost

This page describes three changes: the first tested game base, a better look for every Creative game, and fewer paid checks. The choice of a [complex game](coins-and-models.md#a-complex-game) is described with the prices. Nothing here has run with a paid model yet. The saving in real builds still has to be measured.

## The action base

A request for a fight can start from a finished engine in [src/bases/action](../src/bases/action/index.ts) instead of a new program. The model does not write movement, collisions, enemies, bosses or screens. It answers with data and one small rule.

| The base has | The model chooses for each game |
| --- | --- |
| 5 cameras: top view, side view with platforms, vertical flight, 3D arena, 3D flight | One camera and the size of the world |
| 10 weapons, 7 abilities, 10 kinds of enemies, 8 boss attacks, 14 upgrades | Which of them appear, their names, colours and shapes |
| 4 goals: waves, survival time, collecting, protecting a place | One goal and its length |
| Balanced numbers | A difficulty |

**Every game gets its own rule.** The model writes a short function, for example lanterns that burn shadows or a magnet that lifts robots. The program checks it, runs it in simulated play and falls back to a simple ready rule when it fails.

**The start screen explains the rule that runs.** When the program has to use the simple rule, or the hint names a key that the rule does not use, `ruleHint` in [twist.ts](../src/bases/action/twist.ts) writes the hint in the language of the game. A long goal or hint takes two lines. Scenery never uses the figures of heroes and enemies.

**Every game is tuned before the creator sees it.** [pilot.ts](../src/bases/action/pilot.ts) plays the game and adjusts the numbers until the test player wins and a player who stands still loses. In a run of 180 random combinations, 172 passed. In the other 8 the test player did not win, or a player who stood still won too. A game that the test player cannot win takes the usual paid checks.

**When the base is used.** `actionFits` in [baseChoice.ts](../server/director/baseChoice.ts) offers it for a new game whose words suggest a fight. The planner can refuse it. A complex game uses it for its first step, see [own systems](own-systems.md).

For comparison, the 367 saved games of the [last benchmark](bench63-results.md) contain about 4,300 characters of code each (median), all written by the model. A base game contains about 36,000, of which the model writes 2,000 to 3,000.

### Changes without AI

In a base game, a short sentence about numbers changes the game at once and costs nothing: "slower enemies", "5 waves", "inamici mai puțini". [quick.ts](../src/bases/action/quick.ts) reads English and Romanian. When any word is unknown, the whole sentence goes to the model, so no part of a request is lost. The **Balance** tab has the same numbers as sliders.

### Do the games look alike?

[waveSamples.ts](../server/director/waveSamples.ts) holds ten requests with handwritten answers. They go through the same code as a real answer. Compare the ten games before adding the next base.

## The look of every Creative game

These changes run in the player. They cost nothing, and saved games get them too.

- Text stays inside the picture, lines do not cover each other, and the ink contrasts with what is behind it ([textFlow.ts](../src/creative/free/textFlow.ts)).
- Figures step, lean and squash. Hits and points get particles, a short shake and a sound ([feel.ts](../src/creative/free/feel.ts)).
- Four more backdrops in 2D and 3D: meadow, snow peaks, castle and stadium.

A saved game keeps its composition and its rules, so the difference there is modest.

## Fewer paid requests

- A simple new game ends without paid checks when the test player finds no defect ([test-player.md](test-player.md)). A paid repair starts only for a proven defect or a flaw that makes the game pointless.
- When Claude writes a game in two passes, the shared instructions are cached and the second pass reads them at the lower price.

The AI service needs up to 120 seconds of processor time for the simulated play. `limits.cpu_ms` in [wrangler.ai.jsonc](../wrangler.ai.jsonc) sets it. The setting needs a paid Workers plan.

## Tests

`npx vitest run src/bases server/director/waveAction.test.ts server/freePlayer.test.ts src/creative/free` covers the engine, the ten games, the free changes, the automatic player and the text rules. No test calls a paid service.

`node scripts/hud-layout-local.mjs` measures the text of every archived game at desktop and phone width. On 270 games, 5 still have a covered or cut line at desktop width and 8 at phone width. Set `JOTCADE_CHROMIUM` to an installed Chrome when Playwright has no browser of its own.
