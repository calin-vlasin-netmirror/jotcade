# AI Art Studio on staging

For local GLB, embedded glTF and sprite relief imports, see [Production tools](production-studio.md). The AI generation constraints below apply to generated models.

Open a saved game, enter a description in the chat composer and choose **Art Studio**. You can also type directly in the dialog. Pick one supported element, choose a style and select **Generate image**. Regeneration makes a new library item. Switching to an existing item, trying poses and using **Remove** are free. Select **Preview changes**, test the result and use **Apply changes** to create a revision. Publishing remains a separate step.

## Keep a consistent look across levels and games

Open **Visual brief & collections** in a saved game. Enter a short description of the palette, silhouette, materials and light, or pick **Lagoon**, **Twilight** or **Foundry** as an editable starting point. For a recurring character, describe the same proportions, clothing and two or three distinctive details. Each new image or model request includes the brief. The combined prompt can have up to 800 characters, including up to 240 for the brief.

Select assets for the slots you want, name the collection and choose **Save collection**. Each game can have one private collection. Reopening that game restores its brief. Select a collection to load the brief and its compatible assets into the editor. Other slots stay unchanged. Saving a collection leaves the game and any published version untouched.

To keep a character identical, reuse the same library asset. One assigned character slot applies across all levels that support it. A brief can guide variations, but generating a new image or model can change the design. A custom stage environment can take priority over the shared backdrop or texture.

## Import illustrations and textures

Choose **Import your own** in Background, Texture, Enemy, Pickup, Platform or Decoration. Supply a PNG or JPEG up to 8 MB and 4096 pixels per side. The browser crops opaque backgrounds to 1536 × 1024 and opaque textures to 1024 × 1024. For textures, **Mirror edges** repeats the center crop with horizontal and vertical reflections. Clear the checkbox for a tile that already repeats seamlessly. The other slots fit the full image inside a transparent 1024 × 1024 square. A transparent PNG works best for a cutout.

The browser sends a resized WebP to the private library. It discards the source file and its metadata. Imported images and model variants share a 150-item local storage limit. Imports and collection saves use no generation credits. For a hero use the [four-pose sheet importer](art-kits.md). For characters and animated props see the [GLB and glTF guide](CREATIVE-MODELS.md).

## Export a promotional image

Choose an asset and optionally assign a background. Pause a hero pose, rotate a model or scrub to an animation frame. Open **Promotional image** and choose **Create image**. The composer uses the game title and captures the current view. A selected background or texture fills the frame on its own. The 3D preview is rendered again at 1024 × 1024 for export. Choose **Refresh image** after changing the pose, then **Save PNG**.

| Format | PNG size |
| --- | --- |
| Link preview | 1200 × 630 |
| Square post | 1080 × 1080 |
| Vertical story | 1080 × 1920 |

The PNG is generated locally. It contains no playable link or private asset URL. Saving it does not publish the game, upload the poster or change its gallery cover.

## What the player displays

- Runner can replace its background, hero, collectible, platform and a decorative prop.
- Custom 2D offers slots for objects in the game. The hero uses one transparent 2×2 sheet with idle, running, jumping and attack poses in reading order. Each engine plays only the poses that correspond to its actions. The artwork does not add abilities or change collision shapes. Patrols can use the enemy slot. Bosses and special items keep their own sprites.
- 3D platform games can change their sky and platform material. Maze FPS and Creative FPS use a wall texture. Choose one of the 3D slots to change the geometry itself.
- Free Creative 2D can replace named hero, enemy and collectible sprites, plus scenery. Free Creative 3D supports a backdrop and a material on broad box surfaces. Custom drawing commands can obscure scenery. Scripts cannot read image bytes, IDs or prompts.

## Generate a 3D model

Open a saved 3D game and choose **Art Studio** beside the chat composer. Describe one subject, its silhouette, colors, materials and distinguishing details. For example, try “A small explorer robot with a round teal body, a warm yellow headlamp and two articulated copper legs.” Choose a style and generate. Drag the preview or press the arrow keys to turn it. Try **Walk** on a character, then **Preview changes** to check the result in the game. **Apply changes** saves a draft version. Publish separately to update the playable link.

| Game | Hero 3D | Enemy 3D | Object 3D |
| --- | --- | --- | --- |
| 3D adventure | Player in third person | Patrols and bosses | Collectible coins |
| Maze FPS | — | Guards | Keys |
| Creative FPS | NPCs | Guards | One existing prop type |
| Creative 3D | Hero, robot, car or ship | Enemy | One existing prop type |

Studio offers only targets it recognizes in the current game. Every instance of the selected type uses the new model. Other object types keep their existing art. A first-person camera cannot show the full player. In Giovanni’s sample campaign, check stage 2 for enemies.

The existing OpenAI text model returns a constrained list of solids, colors, transforms and joints. Mirrored pieces share a design. The server checks all parts and stores at most 40 per model as JSON. The browser validates the file again and builds meshes with Three.js, grouping geometry by joint. Generated models use procedural poses. For a skeletal animation, import a rigged file with clips. The preview can draw on a 2D canvas when WebGL is unavailable. Actual 3D games still require WebGL.

## Storage and privacy

The site checks the creator session before reserving the operation. Only the private AI Worker sends the description to OpenAI. The game revision holds a map of slot to asset ID, outside the gameplay fingerprint. Public releases expose the IDs they use and omit the library prompts. A read of the private image endpoint requires either its creator or a current, playable public or unlisted release referencing the asset. A downloaded image may remain with the person who saved it.

Starting with staging v0.1.5, new images go to the private Standard R2 bucket `jotcade-art-staging`. The site Worker binds it as `ART_BUCKET` in `wrangler.staging.jsonc`. Keep that binding in every deployment and leave public bucket access disabled. The Worker uses the binding directly without S3 credentials. A deployment profile that cannot list buckets can still deploy the existing binding. Check that the deployed binding targets this bucket if Wrangler skips automatic provisioning.

Earlier images stay in Studio's SQLite database and remain readable. There is no automatic migration. A local environment without the binding can store images in 512 KiB chunks. If a bound R2 write fails, the save fails and the creator can check the library before retrying. Deleting a creator removes metadata and local chunks. A Durable Object alarm removes queued R2 objects.

Each generation sends one paid request. Images use the Images API and appear as **AI art** in Super Admin. Geometry uses structured output through the Responses API and appears as **3D model** with text token prices. A reservation prevents duplicate charges with the same request ID. Missing receipts retain the hold for review. Test mode retains accounting even with limits disabled.

## Verification

Run `npm run test:art:studio` directly from source for an offline Chromium test with an isolated SQLite StudioStore. It exercises imported illustrations, texture channels, motion bindings, private collection conflicts, mobile layout and all three PNG downloads. It does not need Worker builds, user credentials or an AI binding.

1. Run `npm run build:staging` and bundle both Workers as in `staging:test` into `.tmp/worker-ai` and `.tmp/worker`.
2. Run `npm test`, `npm run test:art` and `npm run test:artwork:render`. These use local fixtures. The two storage tests cover private drafts, ownership, image validation, reuse, publishing, unpublishing, rollback, and account deletion.
3. Run `node scripts/studio-art.mjs --staging` for a private UI smoke test with no image charge. Add `--generate` only to authorize one paid image request. Both modes use a disposable creator, leave games unpublished and delete the account in a finally block.
4. Run `npm run test:models` for local model generation and release checks with SQLite and R2. Run `node scripts/studio-models.mjs --staging` for a private UI check. Adding `--generate` enables up to three billed model calls, one for each role, with no automatic retries.
