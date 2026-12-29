# Point and change

The creator taps something in the running game and says what to change. It works in the Studio for every programmable 2D and 3D game, on a computer and a phone.

## For the creator

1. Open "Point and change" from the Studio, from the bar above the game or from the pause screen. The game stops at that moment.
2. Tap a thing. The outline shows what was found. Very small things are in the list next to it.
3. Pick a color, or write what should change.

| What | How | Cost |
|---|---|---|
| A color, a material, a small move of fixed scenery, a tree or a lamp in an empty place | In the browser, without AI. "Keep it" saves a new version and the round goes on from the same moment. | Free |
| Anything else | The request goes to the AI like any other change. The price is shown above the button. | As for a typed change |

## How a thing is found

`PointTool.tsx` is the screen, `pointing.ts` has the rules.

- The worker sends the state of the round (`{look:true}`). The page rebuilds exactly the same picture from it, so the shapes and the tap agree.
- The interpreter can report which call drew each shape (`trace` in `language.ts`). It is off in a normal game.
- One call of a helper, such as `drawGuard(g)`, is one object, unless it fills a third of the screen. Shapes that follow the same variable and touch each other are one object too.
- The state is searched for the thing that stands where the shape was drawn, for example `s.guards[2]`. If the code names a thing, that one wins. Shapes at fixed numbers are scenery and have no state.

## What the AI gets

The words of the creator, then one paragraph with the name, the moment, the place, the line of code and the state. `src/pin.ts` keeps the two parts separate: the price and the chat look only at the words.

## Checks

- `npx vitest run src/creative/free/pointing.test.ts`
- `PLAYWRIGHT_BROWSERS_PATH=0 node scripts/point-local.mjs` plays, points, paints, keeps and sends in 2D and 3D, on a computer and a phone. It uses no account and no AI. Pictures go to `local-report/point/`.
