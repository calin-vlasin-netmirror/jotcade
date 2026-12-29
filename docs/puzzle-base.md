# The puzzle and word base

A request for a puzzle, a word game or a quiz can start from a finished engine in [src/bases/puzzle](../src/bases/puzzle/index.ts). The model chooses one of 16 puzzles, writes its words or designs its pieces, and adds one small rule. It does not write the rules of the puzzle, so every board can be solved.

| Kind | Puzzles |
| --- | --- |
| Words | Guess the word, word search, crossword, four groups, letters in a circle, quiz, pairs |
| Logic | Pipes, mirrors with a beam, lights, pushing things to their places, sorting in tubes, sudoku |
| Tiles | Merging equal tiles, block shapes, match three with orders |

| The base has | The model chooses for each game |
| --- | --- |
| Rules, solvable boards, growing rounds, hints, undo, a puzzle of the day | The puzzle, 1 to 12 rounds, the difficulty |
| Limits by time, moves or mistakes | One limit that suits the puzzle |
| Touch, mouse, arrows and typed letters | The words, clues, questions or pieces |
| 6 patterns, all 2D backdrops, 5 finishes, readable colours | The scene, the palette and the figures |

**Boards are always solvable.** Pipes, mirrors, lights and pairs are dealt backwards from a solved board. Rooms with boxes, tubes and sudoku come from [levels.ts](../src/bases/puzzle/levels.ts), which `node scripts/puzzle-levels.mjs` writes after solving each one. Every game gets its own part of these levels.

**Wrong content costs nothing.** [content.ts](../src/bases/puzzle/content.ts) removes words, clues and questions that do not fit the puzzle. Only a game with too few entries asks the model again.

**The game is solved before the creator sees it.** [pilot.ts](../src/bases/puzzle/pilot.ts) reads the board and plays with the same taps and keys as a person. When it runs out of time or moves, the base adds some and tries again. A rule of the model that stops the game gives way to a simple rule, and the hint is rewritten to match it.

**When the base is used.** `puzzleFits` in [baseChoice.ts](../server/director/baseChoice.ts) offers it for a new game whose words name such a puzzle. The planner can refuse it. A 3D game never uses it. A complex game uses it for its first step, see [own systems](own-systems.md).

## The puzzle of the day

A game that calls `today()` gets the number of the day with its first input, so a replay and the check on the server see the same puzzle. Everyone has the same board on one day (UTC).

- At the end the page shows the days in a row and a button that shares the result without the answer. The days in a row stay in the browser.
- The [daily ranks](discovery.md) skip a score from a puzzle of another day.
- Any Creative game can use the same parts: `typed()`, `today()`, `emitEvent('daily',1)` and `emitEvent('share',text)`. They are described in [guide.ts](../src/creative/free/guide.ts).

One run lasts at most 30 minutes, so sudoku has at most 3 rounds and a crossword 4.

## Changes without AI

The **Balance** tab changes the rounds, the difficulty, the time, the moves, the extra tries and the points. The boards are dealt again and can still be solved. Every other change goes to the model, which edits the files of the game.

## Tests

`npx vitest run src/bases/puzzle src/creative/free/daily.test.ts server/director/puzzleBoard.test.ts` covers the 16 examples in [puzzleSamples.ts](../server/director/puzzleSamples.ts), each solved to the end, at the hard level too. No test calls a paid service.
