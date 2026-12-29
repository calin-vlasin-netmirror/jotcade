# Point and change

The creator taps something in the running game and says what to change. It works in the Studio for every programmable 2D and 3D game, on a computer and a phone.

## For the creator

1. Open "Point and change" from the Studio, from the bar above the game or from the pause screen. The game stops at that moment.
2. Tap a thing. The outline shows what was found. Very small things are in the list next to it.
3. Pick a color, or write what should change.
4. After a request to the AI the game stays paused with a note. The new version opens in the same place by itself. A creator who plays on instead keeps the round and opens the new version when it ends. If the change fails, a phone goes to the chat, which says why.

| What | How | Cost |
|---|---|---|
| A color, a material, a small move of fixed scenery, a tree or a lamp in an empty place | In the browser, without AI. "Keep it" saves a new version and the round goes on from the same moment. | Free |
| Anything else | The request goes to the AI like any other change. The price is shown below the button. | As for a typed change |

## How a thing is found

`PointTool.tsx` is the screen, `pointing.ts` has the rules.

- The worker sends the state of the round (`{look:true}`). The page rebuilds exactly the same picture from it, so the shapes and the tap agree.
- The interpreter can report which call drew each shape (`trace` in `language.ts`). It is off in a normal game.
- One call of a helper, such as `drawGuard(g)`, is one object, unless it fills a third of the screen. Shapes that follow the same variable and touch each other are one object too.
- The state is searched for the thing that stands where the shape was drawn, for example `s.guards[2]`. If the code names a thing, that one wins. Shapes at fixed numbers are scenery and have no state. A row of a list with a single coordinate, such as a patch down a straight road, counts only when the code reads that coordinate and no second row fits.

## What the AI gets

The words of the creator, then one paragraph with the name, the moment, the place, the line of code and the state. `src/pin.ts` keeps the two parts separate: the price and the chat look only at the words.

## The short way

Someone who points has already said what a plan would say, so the queue writes the plan itself (`quickDesign`) and sends one request (`server/director/quickChange.ts`, field `quick` of a task):

1. The answer is a list of small exact replacements. A piece that is missing, occurs twice or does not compile goes back with that reason. There are at most three requests.
2. The checks saved with the game were recorded before the change. A control that still works gets its new number, and one that stopped working goes back to the AI. An old winning route is not proof of anything here, so it is only a hint for the automatic player.
3. The automatic player plays the changed game to its endings. A crash is never kept. A game that it won before and no longer wins gets one milder try. If the answer stays the same, the change is kept with an open note, because the creator may have asked for exactly that. The free player does most of this. The written player gets one try for each edit, and a second one only when less than 15 seconds have passed.
4. The browser looks at the new version without AI.

A wish that needs new systems or levels answers `larger`. The queue then returns the coins of that request and plans the change like any other.

## Checks

- `npx vitest run src/creative/free/pointing.test.ts server/director/quickChange.test.ts`
- `PLAYWRIGHT_BROWSERS_PATH=0 node scripts/point-local.mjs` plays, points, paints, keeps and sends in 2D and 3D, on a computer and a phone. It uses no account and no AI. Pictures go to `local-report/point/`.
