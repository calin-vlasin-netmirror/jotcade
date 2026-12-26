# AI Environment Generator

Open a saved 3D platform adventure and choose **Environment** beside Art Studio. Choose **Stage**, **World**, or **All stages**. Type a description or edit one of the three example prompts. **Generate environment** requests a preview using one paid OpenAI call. The preview opens at the first affected stage. Press Play to see weather and moving details, then **Apply changes** to save a new draft version. Publish separately when ready.

In chat, press **Generate changes** to build a preview. **Send** discusses ideas. For a precise selection, use the Environment dialog. Its selector takes precedence over numbers in the description. A world covers its existing stages, up to five. World 2 covers stages 6 through 10 in a full campaign.

- Try “Stage 3 should be a moonlit forest with glowing mushrooms, a waterfall, fireflies and light rain.”
- Try “În lumea 2 vreau tundră, brazi, ninsoare și cristale turcoaz la răsărit.”
- To change just one effect, try “Make the rain heavier on stage 3. Keep everything else.”
- Use **Reset to default** to preview restoring the selected stages without an AI call. Apply the preview to save the reset.

## What changes

The engine supports eight biomes, five lighting modes, seven vegetation choices including bare terrain, and eight weather settings including clear skies. Each stage can combine one weather setting with mist, up to four decorative details, a platform surface, a landmark and an accent color. The renderer places details along the route and animates effects locally.

An explicit stage environment takes precedence over the shared sky image and platform texture. Resetting it reveals those shared assets again. Custom models stay active. The generator uses validated scene parameters stored in the versioned game configuration. It uses no new image, R2 object, third-party asset, shader or script from the model. Environments do not alter collision geometry, abilities, save compatibility or the route. Combined requests that also edit mechanics can change save compatibility.

## Iron Bunker Maze, Creative FPS and Creative 3D

Open **Environment** in a saved 3D game. Type a description in Romanian or English and select **Generate environment**. An environment-only edit takes one paid request. You can also ask in chat and use **Generate changes** for the classic maze or **Build** for Creative. To see a proposed result without saving, use **Play preview**. Choose **Apply changes** to save a revision, or discard the preview. **Reset to default** is free.

| Mode | Selection | Example |
| --- | --- | --- |
| Iron Bunker Maze | Entire maze | A neon bunker with violet emergency lights, metal panels, exposed pipes, hanging cables and sparks. |
| Creative FPS | Any named map or all maps | On map 2, turn the abandoned station into an overgrown lab with vines, bioluminescent mushrooms and fireflies. |
| Creative 3D | Entire 3D world | Add an icy mountain landscape with blue crystals, snowy pines and daylight. |

Creative FPS saves scenery by map ID. An isolated preview of a later map starts with a fresh inventory. Play from the first map to test the full mission. The saved project keeps its original starting map and transition rules. Scripted geometry and HUD drawing in a free 3D game may obscure distant scenery. Runner and 2D games retain their existing art tools.

The supported themes are bunker, neon, ice, volcanic, overgrown, ruins, desert and orbital. Each has a material, lighting, optional vegetation, mist, weather, an accent color and up to four details. These are procedural styles. The engine places decorations without adding collision geometry. Effects take priority over shared wall, background and surface textures for the affected map. Resetting exposes the shared artwork again. Models and gameplay are preserved. Combining mechanics and scenery in a regular build can also change the rules and save compatibility.

## Checks

Run the normal unit suite with `npm test`. Build staging and bundle the local site and AI Workers as in [Art Studio](art-studio.md). Run `npm run test:environments` to check generation, independent stage and world scopes, saving, public release compatibility, mobile layout and the free reset using a fixture. Run `npm run test:environments:render` for the WebGL checks.

The private staging check `node scripts/studio-environments.mjs --staging` creates and deletes a temporary creator. Add `--generate` for two billed requests. The staging test keeps the game private.

Run `npm run test:spatial` with both bundled Workers for the three additional modes. It covers chat, the map selector, the mobile interface, published version compatibility, and free resets. Run `npm run test:spatial:render` to exercise the WebGL renderers on desktop and emulated phones. The private smoke test `node scripts/studio-spatial.mjs --staging` opens the three dialogs in disposable drafts. The optional `--generate` flag allows at most three paid calls. Publication and reset checks run locally.
