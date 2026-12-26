# Expedition props in Creative

The same twelve names work in 2D with `sprite` and 3D with `model`. Choose a tint for each instance. Details such as the brass bands on the chest and the bubbles on the diver keep their own colors.

| Name | Appearance | Also accepts |
| --- | --- | --- |
| `boat` | Sailing boat with striped canvas, a raised bow and a pennant | `sailboat`, `sailingboat`, `yacht` |
| `lighthouse` | Banded stone tower with a bright beacon | |
| `lantern` | Hand lamp with a brass handle and warm panes | `lamp` |
| `chest` | Treasure chest with a domed lid and a lock | `treasurechest` |
| `fish` | Striped reef fish with a forked tail | `clownfish` |
| `mushroom` | Spotted cap and a little face | `toadstool` |
| `key` | Skeleton key with a blue inlay | `keycard` |
| `door` | Planked door with an arched stone surround | |
| `diver` | Diving suit, air tanks, visor and flippers | `scuba` |
| `coral` | Branching sea fan on a rock | |
| `sprout` | Potted seedling with a dew drop | `seedling`, `sapling` |
| `potion` | Stoppered bottle with a gold seal | `flask` |

For space games, `ship` and `spaceship` still draw a spacecraft. For a harbor, choose `boat`. Names are case insensitive.

## Placement

Both commands position the center of the artwork. Sprites use a 960 × 540 screen and a size in pixels. At angle zero the bow of a boat and the nose of a fish point up the screen.

```js
backdrop('reef')
sprite('diver', 210, 260, 128, '#ff9845', 0.36)
sprite('fish', 600, 154, 68, '#ff883b', -1.57)
sprite('key', 468, 220, 65, '#ffd74d', 0.72)
sprite('chest', 756, 417, 140, '#ba533f')
```

3D sizes use world units. The bow and nose face −Z at yaw zero. Angles use radians. With a camera on the +Z side of a model, a yaw near 3.14 shows its front. Set the center height above a floor to half the size for grounded props, or 0.36 times the size for a chest. For a floating boat, start around 0.33 times the size above the water and adjust the waterline. A swimming fish occupies approximately 0.26 times its size below its center.

```js
backdrop('aurora')
camera(4, 3.75, 8, 0, 1.24, 0, 37)
surface('water', 0, -0.15, 0, 320, 0.3, 320, '#08729e')
model('boat', -0.16, 0.90, 1.39, 2.72, '#ed4846', 4.53)
cylinder(-3, 0.10, -0.45, 1.46, 0.8, '#516982')
model('lighthouse', -3, 2, -0.45, 3, '#ea5458', 3.5)
```

These examples belong in the draw script. Add gameplay in the update script or the placement editor. For example, store whether the player has the key, then check that flag on contact with the door. Lanterns and beacons use painted highlights. They add no dynamic lights. The 3D parts share the existing instanced geometry pools. Each new model uses at most 32 parts.

## Local verification

Run from the repository root. If Playwright uses a project-local Chromium install, set `PLAYWRIGHT_BROWSERS_PATH=0` in your shell first.

```sh
node node_modules/vitest/vitest.mjs run src/creative/free/expedition.test.ts src/creative/free/render.test.ts src/creative/free/game.test.ts src/creative/free/layout.test.ts src/creative/modelTargets.test.ts
node scripts/expedition-check.mjs
```

The browser check blocks external requests, compares the silhouettes against each other and the ball fallback, and exercises cached 32 px sprites. It writes `local-report/expedition/collection.png` and `local-report/expedition/scenes.png` for visual review. The four scenes use Creative draw scripts and the game renderer. Use `node scripts/expedition-check.mjs --hardware` to require an installed Chrome and verify the physical WebGL device.
