# The running and jumping base

A request for a platform game, a climb or an endless run can start from a finished engine in [src/bases/platform](../src/bases/platform/index.ts). The model chooses the kind of game, names and draws everything in it, and adds one small rule. It does not write movement, levels, enemies or bosses.

| Goal | How the player wins |
| --- | --- |
| `exit` | Reaches the door of every level |
| `collect` | Finds enough things in every level, which opens the door |
| `climb` | Gets to the top while a danger rises from below |
| `run` | Jumps in time while the hero runs by itself |

| The base has | The model chooses for each game |
| --- | --- |
| Up to 5 levels, each longer and harder, 9 grounds, 5 kinds of depth | The ground, what waits below, the colours and what stands around |
| 4 ways to move, 4 kinds of jump, 6 actions on E | The hero, its jump and its action |
| 6 kinds of enemies, 4 kinds of bosses, 6 dangers | Up to 4 enemies, a boss or none, and the dangers |
| The side view in 2D and with depth in 3D | The view, the finish and the palette |

**A level can always be finished.** [levels.ts](../src/bases/platform/levels.ts) places every ledge within the reach of the chosen jump. [pilot.ts](../src/bases/platform/pilot.ts) then plays the whole game with the same buttons as a person. When it loses, the base makes the game a little easier and tries again. A player who does nothing always loses.

**When the base is used.** `jumpingFits` in [baseChoice.ts](../server/director/baseChoice.ts) offers it for a new game whose words name running and jumping. The planner can refuse it, for example for rooms with keys, puzzles with switches, ropes or free movement in 3D. A complex game uses it for its first step, see [own systems](own-systems.md).

## Changes without AI

The **Balance** tab changes the hearts, the levels, the things to collect, the speed of enemies, the dangers, the time and how fast the action comes back.

## Tests

`npx vitest run src/bases/platform server/director/baseChoice.test.ts` covers the examples in [platformSamples.ts](../server/director/platformSamples.ts), each won by the test player and lost by a player who does nothing. No test calls a paid service.
