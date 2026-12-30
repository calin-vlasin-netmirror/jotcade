# Changing maps by hand

Every Creative game that stands on a base with a map (`action`, `aim`, `build`, `platform`, `race`,
`story`) can be changed by hand in Studio: **Edit map** in the quick edits, in the workspace tools, or
typed in the chat. It uses no AI and no coins. Puzzle games have no map. The MOBA has an editor of its
own (`src/arena/studio/MapPanel.tsx`).

## How a map is kept

The first line of a game holds the description that its base builds everything from. The first change by
hand writes the **whole** map into it (`maps: [{on, of, …lists}]`), and from then on that map stays as
the person left it. Without `maps` a base gives exactly the files it gave before.

- `on` is the number of the level, stage, place or track.
- `of` is the kind of map it was made on, such as the shape of a track. On another kind nothing would
  stand where it was put, so the map is left out and the base lays it out again.
- `named` keeps the dice of the base where a part of the map still comes from there (the road of a
  race, the ways of a strategy game), so that a new title moves nothing.

Maps are untrusted input. `intakeMaps` and the `clean…Map` function of each base check every row, drop
what the game no longer has, and refuse lists that are too long.

## The parts

| File | What it does |
| --- | --- |
| `src/bases/place.ts` | Types and helpers that every desk shares |
| `src/bases/desk.ts` | Finds the desk of a game, draws one map standing still, refuses what no game could carry |
| `src/bases/<base>/map.ts` | What can be moved, added, copied, removed and stretched, and why something cannot |
| `src/creative/MapEditor.tsx` | The window: picture, overview, tools, undo |
| `src/creative/mapCheck.ts`, `map.worker.ts` | The test player that tries the whole game after each change |

A desk answers with the changed game or with one sentence that says why not. `flaw` says why a map
cannot be finished, as far as that is known without playing. It is shown only when the test player fails.

## Limits

Everything on a map has to be worked out and drawn in time, so a desk limits how many things a map
holds and how many stand in one place (`crowded`). Before a change is used, `heavy` runs the changed
game once and draws the place of the change.

## Checks

- `src/bases/maps.test.ts` tries random changes on every sample game.
- `node scripts/map-editor-local.mjs --gpu` changes seven games in the real Studio on a local site, in
  both languages and at five screen sizes. Build the site and the Worker bundle first
  (`npm run build:staging`, `npx wrangler deploy --dry-run --outdir .tmp/worker --config wrangler.staging.jsonc`).
