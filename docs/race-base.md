# The racing base

A request for a race, a time trial or a chase on a road can start from a finished engine in [src/bases/race](../src/bases/race/index.ts). The model chooses the kind of game, names and draws everything in it, and adds one small rule. It does not write driving, bends, rivals, laps or places.

| Goal | How the player wins | Rivals |
| --- | --- | --- |
| `race` | Finishes the laps on a good place | 1 to 7 racers |
| `trial` | Finishes the laps before the clock runs out | None |
| `collect` | Picks up enough things in time | None, or hunters |
| `deliver` | Brings enough things to marked places in time | None, or hunters |
| `survive` | Finishes the laps with hearts left | Hunters |

| The base has | The model chooses for each game |
| --- | --- |
| 8 shapes of a track, 3 lengths, 3 widths, 9 grounds, 6 kinds of road, 3 kinds of edge | One of each, the colours and what stands around |
| 4 ways to drive, 5 kinds of rivals, 3 kinds of traffic | The vehicle, animal or runner, its rivals and what is on the road |
| 7 powers on Space, boosts, slick spots and ramps | 1 to 4 powers with names, and how they fill |
| 2D from above, 2D that turns with the vehicle, 3D from behind, 3D from above | The camera, the finish and the palette |

## A championship

A race can become a cup of two to four races, see [cup.ts](../src/bases/race/cup.ts). It is data too, so it costs no second step and no program.

| Part | What it does |
| --- | --- |
| Tracks | Each race has its own name, shape, ground, colours and scenery. The later tracks are in files of their own, `round_2` to `round_4` |
| Points | By place, 10, 7, 5, 3, 2 and 1, or as the request says. The best sum leads the table, and with the same sum the better place in the last race |
| Garage | Up to three improvements between the races, for speed, grip or the power. Money is what the player collected, or the points when nothing can be collected |
| Prices | Each level costs three quarters of the price more. Nothing costs more than one good race can bring |
| Rivals | Two percent faster from race to race |
| End | The player wins with a good place in the final table |

A race of a cup is over when the player crosses the line or when all rivals have, so a slow race costs points and never the whole cup. Standing still from the start loses.

**Every game is played before the creator sees it.** [pilot.ts](../src/bases/race/pilot.ts) drives with the same buttons as a person. When it loses, the base makes the game a little easier and tries again. A player who does nothing never wins.

**When the base is used.** `racingFits` in [baseWords.ts](../src/director/baseWords.ts) offers it for a new game whose words name driving or a race. The planner can refuse it, for example for parking, towing, an open city or two players. A complex game uses it for its first step, see [own systems](own-systems.md).

## Changes without AI

The **Balance** tab changes the speed of the vehicle and of the rivals, the laps, the goal, the hearts, the obstacles, the time and how fast the power comes back.

## Tests

`npx vitest run src/bases/race server/director/baseChoice.test.ts` covers the examples in [raceSamples.ts](../server/director/raceSamples.ts), each won by the test player. No test calls a paid service.
