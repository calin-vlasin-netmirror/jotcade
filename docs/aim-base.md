# The aiming base

A request for a game about aiming can start from a finished engine with physics in [src/bases/aim](../src/bases/aim/index.ts). The model chooses the kind of game, names and draws everything in it, and adds one small rule. It does not write flying, rolling, bouncing, toppling or stages.

| Goal | What the player does | Seen from |
| --- | --- | --- |
| `topple` | Throws at towers of blocks to reach the targets inside | The side |
| `hoop` | Throws into a basket or anything open at the top | The side |
| `targets` | Hits targets, balloons or fruit | The side |
| `golf` | Rolls a ball into a hole in few strokes | Above |
| `slide` | Slides stones to a circle for points, also against a rival | Above, or behind the lane in 3D |
| `pins` | Rolls a ball at pins or bottles | Above, or behind the lane in 3D |
| `pocket` | Hits balls into six pockets | Above |

| The base has | The model chooses for each game |
| --- | --- |
| Up to 5 stages, each harder, with a number of throws and tries | The stages, throws and what each one asks for |
| 7 kinds of balls: plain, bomb, three in one, dash, brake, curve, heavy | 1 to 4 balls that take turns, with names |
| Wind, walls, things that move, sand, water, ice, slopes, bumpers | The ones that suit the goal |
| Pulling back with the mouse or a finger, or arrows and Space, with a line that shows the way | The thrower, the targets, the look and the palette |

**The test player throws in its head first.** [mirror.ts](../src/bases/aim/mirror.ts) has the same rules of movement as the game, and a test compares both. [pilot.ts](../src/bases/aim/pilot.ts) tries many throws there and then pulls back and lets go like a person. It plays twice: exactly, and with an unsteady hand. The base makes a game a little easier until both can win it. A player who does nothing always loses.

**When the base is used.** `aimingFits` in [baseChoice.ts](../server/director/baseChoice.ts) offers it for a new game whose words name throwing or aiming. The planner can refuse it, for example for enemies who come closer, football, tennis or drawing ramps. A complex game uses it for its first step, see [own systems](own-systems.md).

## Changes without AI

The **Balance** tab changes the throws, the tries, the stages, the size of the targets, the speed of what moves, the line that shows the way and the time.

## Tests

`npx vitest run src/bases/aim server/director/baseChoice.test.ts` covers the examples in [aimSamples.ts](../server/director/aimSamples.ts), each won by the test player and lost by a player who does nothing. No test calls a paid service.
