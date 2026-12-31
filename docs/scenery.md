# Scenery around 3D games

Studio puts trees, houses, rocks and small plants around the playfield of a 3D game, to suit its theme. It costs no AI and changes no rule: the scripts, the saves and the recordings of a game stay the same. Games that were made before get it too.

## How it works

`src/creative/free/dressing/` reads the drawing of the game, not its rules.

- `stage.ts` reads the game: which of the seven bases it uses, its theme, its title and the names of its places. The same game always gets the same scene.
- `kits.ts` holds the sets for each theme, such as a pine wood, a market town or a desert with ruins. A title such as "Harbor" helps to choose.
- `places.ts`, `sides.ts` and `plan.ts` find the playfield in the first drawing and set things around it. They keep the road, the arena, the view of the camera and the paths free.
- `layer.ts` joins everything of one area into one mesh with the colors of the theme, so a wood of 200 trees costs a few draw calls.

Things that the game draws itself stay where they are. A few plain shapes, such as a round tree, are drawn with a finer model of the library.

The graphics level sets how much there is: Low 40%, Medium 70%, High all of it and Ultra a little more. Small plants underfoot are drawn on High and Ultra.

## Turning it off

**Art direction → Fill the scene** in Studio. It writes the comment `// @jotcade-scenery-v1 plain` into the drawing script, so the choice belongs to a version, can be undone and goes into an export. An edit with AI keeps it.

## Checks

`npx vitest run src/creative/free/dressing` plays samples of the bases and tests that nothing stands on a road or in front of the player. A downloaded game carries the models of its scenery (`scripts/model-export-local.mjs`).
