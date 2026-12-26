# 3D Studio

Open a saved Creative 3D program, Creative FPS, 3D platform adventure, maze or Arena project. Use **3D Studio** in Chat. To try a complete example open [Creative 3D](https://staging.jotcade.com/studio?mode=creative&format=3d) and choose **Neon Rift**. The example is copied to a private draft.

## Edit the Frostveil battlefield

Open [Arena](https://staging.jotcade.com/studio?mode=creative&format=arena), choose **Try Frostveil** and open **3D Studio** on your private copy. **Map** edits the actual battlefield. **Objects** adds decorative models, effects and lights. On a phone use **Layers** to choose the mode and **Inspect** to enter coordinates.

1. Select **Blue mid tower** on the map or find it in the list. Drag its marker, or set X to 380 and Y to 620 in the Inspector. Coordinates increase east and south. Twenty units equal one metre.
2. For the same move through AI, select that tower and ask “Mută turnul albastru la X 380 și Y 620.” Up to six changes can be proposed together. The editor checks the entire proposal and keeps the current map if any position is invalid.
3. Move a bend to change where waves travel. Moving a core changes hero spawn positions, shop access and lane endpoints. Towers follow their lane automatically until you place them explicitly. Keep towers on their side of the river. Cores, towers and bends are required. Trees, rocks, neutral camps and shops can be added or removed.
4. **Undo** and **Redo** cover both map and decorative changes. **Restore saved map** discards map changes in this editing session and retains decorative edits. **Simulate** plays the decorative layer. **Preview in game** tests the match. **Apply changes** saves a new private version. Publish separately for future public matches.
5. Choose **Map → Blender & GLB → Export .blend**. Open this one file in Blender 4.2, edit it and save a copy. Return to the same map and choose **Import .blend → Apply map edits**. Check the preview before saving. The **Objects** tab still offers GLB and selection exports. [Supported changes and limits](blender.md)

## First decorative edit

1. In **Objects**, use **Add object** to place a decorative tower. Games outside Arena have a reference layout. For those games, edit the underlying gameplay through Chat, the FPS Scene editor or project files.
2. Drag handles to move, rotate or resize a selection. Press F to frame it. Assign a parent in the Inspector to move a hierarchy. Position is relative to the parent, with the origin at the bottom centre. Positive Y is up. Grouping follows position and rotation. Changing dimensions does not resize children.
3. With the tower selected, type “Fă turnul auriu și pune o lumină deasupra.” AI requests use the saved project's account and version. The model gets the selection, local lighting and a short list of children. The response may set properties, add children, or change lighting. Undo reverts the entire request. One submission uses one metered request.
4. Try **Terrain** with Raise or Lower. The 9 × 9 height grid is editable even below props. Use the Inspector for surfaces, metal, glow, light and quality. A game's built-in sky and shaders may affect the appearance.
5. For a moving object choose **Animation → Motion → path**. Capture one pose, move or rotate the object, then capture another. Up to twelve poses loop at the selected speed. The walk and wave presets animate articulated characters. **Simulate** plays the layer. **Preview in game** tests the game with the edits. **Apply changes** in Chat saves a new private version. Publishing is separate.

## Boundaries

The editor layer travels inside the game's 3D spec. It has a 24 KiB budget, 64 nodes and eight hierarchy levels. The grid uses metres for programs and mazes. The Arena origin is the centre of the battlefield and one metre is 20 simulation units. The guide is flat in Arena. It uses the initial frame or a schematic for other games. Objects in a scripted scrolling world occupy its render coordinates, so scripted camera tricks may need a corresponding change in the game code.

The scene simulation models vertical gravity, bounce, collisions between dynamic props, solid surfaces and trigger volumes in each parent space. Sensors jump, stop or reset props. Path animations are kinematic and have no body. Player logic, server-authoritative movement, combat, competitive replays and existing progress stay under the native engine's control. Objects in the Studio layer are visual to those systems.

## Export and Marketplace

The Add menu supports AI model generation, existing generated assets and procedural Jotcade v1 model JSON. Imported rigged GLB models use the existing Art Studio slots. See [Blender export and conversion](blender.md) for static GLB, the local Blender kit and optional server setup. A browser GLB is a static model of the added layers. The Blender kit includes lighting and supports animated export. The first two seconds of a custom pose loop are sampled for that export.

Use Marketplace inside Layers to list a public release's object hierarchy, material or scene. Import a purchase in Library. Keep version and license references intact. A refund revokes future imports and publication rights in the app. Existing public versions aren't automatically taken down. Staging uses test payments.

## Local verification

Build the site and both local Worker bundles before running the browser flows.

```sh
npm run build:staging
node node_modules/wrangler/bin/wrangler.js deploy --dry-run --outdir .tmp/worker-ai --config wrangler.ai.jsonc
node node_modules/wrangler/bin/wrangler.js deploy --dry-run --outdir .tmp/worker --config wrangler.staging.jsonc
npm run test:studio3d
npm run test:studio3d:map
node scripts/studio3d-staging.mjs --local
npm run test:studio3d:gpu
npm run test:studio3d:blender
```

The browser flows run against local Workers and provider fixtures. The hardware test needs Chrome with a working hardware WebGL driver. The Blender check uses BLENDER_BIN or Blender on PATH. It validates the local process, reloads its GLB and probes a loopback service with synthetic content.

Run `npm run staging:studio3d` to exercise a temporary private Frostveil account on staging. Add `-- --live` for one paid OpenAI edit and `-- --cloud` for three real Blender exports, a local Blender 4.2 edit, stale-version rejection, reimport, undo, redo and an unchanged second import. The test removes its disposable account on completion. No game is published.

After the cloud test, run `node scripts/verify-blender-export.mjs` with Blender 4.2 on PATH or BLENDER_BIN configured. It reopens the native map and checks the geometry and position of the blue mid tower.
