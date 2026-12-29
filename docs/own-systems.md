# Own systems: complex games on a tested base

A paid test of nine complex orders on 29 December 2026 finished two of them. Each step was a full program written from nothing, for about $0.65 to $0.90. Three of the seven stops were answers that were cut off, one was an answer that the provider could not fit to its schema, and the others could not prove a rule or reached the cost limit.

This page describes the change that followed.

## Two steps

1. **The base.** The planner chooses one of the six tested bases (action, puzzle, building, racing, platform or aiming) when the core of the request is what that base does. [baseWords.ts](../src/director/baseWords.ts) decides from the words which ones it is offered, and [boards.ts](../server/director/boards.ts) holds the request and the compiler of each. The first step is the whole game on it, as for a smaller order.
2. **Own systems.** The model gets the rules of that finished game, about 16 to 27 KB, and writes one file with two or three systems that feed each other and the game. It cannot change any other file.

`richBase` and `ownStep` in [design.ts](../server/director/design.ts) shape the plan. [ownSystems.ts](../server/director/ownSystems.ts) holds the request, the compiler and the checks. Every base leaves the file `twist` open and calls it at fixed moments, such as a defeated enemy, a right move or a new building.

The first step is told what the second one brings ([baseStep.ts](../server/director/baseStep.ts)) and cannot refuse the order. In the first two live orders after the change the base still answered "unsupported", because the order named rules that belong to the second step. The game was then written from nothing.

## What is checked, without AI

- Each moment is one closed function, and helpers are only functions.
- The project passes the usual validation.
- The test player of the base wins the whole game with the new systems. When it cannot, the numbers of the game are made easier, up to five times.
- A player who does nothing does not win.
- The browser shows the game before it counts as finished.

An answer that fails gets one correction with the exact reason inside the same step (`onBase` in [creative.ts](../server/creative.ts)). After that the build queue decides, as for every step. The finished first step is never lost.

No AI reviews whether every wish of the order is in the game. In the measured batch those paid reviews used a third of the money and improved 3 of 76 games.

## Free repairs on every base

- **Figures.** The model may draw its own figures. [figures.ts](../server/director/figures.ts) drops lines that cannot be read and brings a drawing that is too small, too large or beside the middle to the size of the built-in ones. A figure that stands keeps its feet on the ground.
- **The hint on the title card.** In racing, platform and aiming games without own code the hint explains the rule that runs, not the idea behind it. [amounts.ts](../src/bases/amounts.ts) holds the wording for an amount of one.

## Answers that were cut off

- The largest model has 24,000 tokens to think in a background build instead of 10,000, because its thoughts and its code share one limit ([claude.ts](../server/claude.ts)). Unused room costs nothing.
- An answer that stopped with `schema_enforcement_failed` is sent once more, if money and a third of the time are left. Both answers are counted.
- An unknown reason for a stop is written to the log.
