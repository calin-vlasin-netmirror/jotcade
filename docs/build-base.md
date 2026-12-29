# The building and tower defense base

A request for a tower defense, a town, a farm, a colony or a factory can start from a finished engine in [src/bases/build](../src/bases/build/index.ts). The model chooses the kind of game, names and draws everything in it, and adds one small rule. It does not write placing, production, towers, enemies or waves.

| Goal | How the player wins | Enemies |
| --- | --- | --- |
| `waves` | Survives 1 to 15 waves, with a boss if there is one | Always |
| `stock` | Fills the store with the last good before the time ends | None, or 3 to 6 waves |
| `people` | Brings enough residents before the time ends | None, or 3 to 6 waves |

| The base has | The model chooses for each game |
| --- | --- |
| 9 maps: one way, several ways, two sides, an open field where the player builds a maze, no way at all | One map, its ground and its colours |
| 12 jobs for a building: 8 kinds of attack, helping neighbours, making a good, turning one good into another, homes | 3 to 8 buildings, their names, shapes, prices, goods and good neighbours |
| 9 kinds of enemies, 5 boss actions | Up to 6 enemies and one boss |
| 2D from above and a 3D field, with touch, mouse, arrows and Space | The view, the finish and the palette |
| Upgrades, selling, income, HUD, sounds, title and endings | The words, in English, Romanian or any other language |

**An open field never closes.** A building that would leave the enemies without a way cannot be placed, and the field shows that it is taken.

**Every game is played before the creator sees it.** [pilot.ts](../src/bases/build/pilot.ts) reads the same picture as a person, builds, upgrades and wins with the same taps. When it loses, the base makes the game a little easier and tries again. A player who does nothing always loses. A rule of the model that stops the game gives way to a simple rule, and the hint is rewritten to match it.

**Wrong choices are named or mended.** `conflict` in [index.ts](../src/bases/build/index.ts) finds what cannot work, such as a good that nothing makes or flying enemies that no building can hit. [buildBoard.ts](../server/director/buildBoard.ts) mends small slips without another request.

**When the base is used.** `buildingFits` in [baseChoice.ts](../server/director/baseChoice.ts) offers it for a new game whose words name such a game. The planner can refuse it, for example for a hero who walks and fights, armies to command, or belts and streets to draw. A complex game uses it for its first step, see [own systems](own-systems.md).

## Changes without AI

The **Balance** tab changes the income, the damage of towers, the health, number and speed of enemies, the health of the core, the waves, the goal and the minutes. Every other change goes to the model, which edits the files of the game.

## Tests

`npx vitest run src/bases/build server/director/buildBoard.test.ts` covers the 12 examples in [buildSamples.ts](../server/director/buildSamples.ts), each won by the test player and lost by a player who does nothing. No test calls a paid service.
