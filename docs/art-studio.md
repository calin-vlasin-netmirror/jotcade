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

## Paint the heroes of a MOBA

Open a saved MOBA and choose **Paint heroes** above the preview, or type “paint my heroes” or “heroes like in Frostveil” in the chat. **Arena editor → Heroes** and Art Studio lead to the same window. When a longer request mentions painted heroes, the AI makes the other changes and shows this button next to the wish.

1. Pick a look. The samples are real paintings: the first is the cover of Frostveil, and this window painted the other five. If all heroes share something, say it in one line, for example “Forest spirits with antlers and glowing green stones”. Open a hero to describe that one alone, for example “An old blind man with a crow on his shoulder”. Every hero keeps its own line until it has a painting that was made with it, so you can describe several and press the button once.
2. **Paint … heroes** writes a title and a short story for every hero, then paints one wide picture and a row of four ability icons for each. The first painting sets the brushwork and the others follow it. The window can be closed while the painter works. The page has to stay open. If it closes too early, or the connection drops, the next visit finds what was finished in the meantime, and only that is paid. The same happens when somebody presses the button again: nothing new is ordered as long as an earlier order can still arrive. Icons that are there already are not ordered again.
3. Choose a hero to change the words, to describe a change (“A red cloak and a longer beard”), to get new icons or to go back to an earlier painting. A change keeps the look of its picture, whatever is chosen for the others by then. Tap the face in the painting when the small picture shows the wrong part. Earlier paintings and a new cut of the face are free, and an earlier painting brings its icons along when the hero has none.
4. **Preview changes** opens the game with the paintings. **Apply changes** saves them as a new version.

A hero without a painting keeps the figure from the battlefield, so a roster can be painted one hero at a time. A change to a hero in chat keeps the paintings. A hero that leaves the roster loses them in the game, and they stay in the library.

| What | Size | Slot |
| --- | --- | --- |
| Painting | 2048 × 1152 | `splash-` and the hero |
| Small picture, cut from the painting | 384 × 384 | `portrait-` and the hero |
| Four ability icons in a row | 1520 × 512 | `skills-` and the hero |

What it costs, measured with the real service on 1 January 2027. The window shows the usual price and the most that an order can cost, and only what was used is paid.

| What | Usual price | At most |
| --- | --- | --- |
| Titles, stories and notes for the painter | 8 coins, and one more for each hero | 16, and 3 more for each hero, 42 for ten |
| First painting, every next one that follows it | 24, 30 | 35 |
| Row of four icons | 10 | 20 |
| Change to a painting, in words | 28 | 35 |
| New cut of the face | free | free |
| Three heroes, complete | 123, in 1 minute 40 seconds | 190 |
| Ten heroes, complete (calculated from the lines above) | about 420 | 592 |

The painter often puts a head close to the upper edge. The selection screen then moves the painting down a little, so that the name of the game does not cover a crown or a hat (`src/arena/paint/painting.ts`).

Titles, stories and the place of the face are `cast` in the arena settings. They change no rule of the battle. The window and its queue are in `src/arena/paint/`, the orders in `server/staging/heroOrders.ts` and the requests to the writer and the painter in `server/staging/heroArt.ts`. The window appears once the AI service answers `painter` on `/api/preview`, so the site can be published first. After that, do not go back to an AI service from before the painter: it refuses changes to an arena that has titles and stories.

`GET /api/art-orders/<number>` tells what became of an order. The page chooses the number itself and keeps it in the browser until it has the answer, so an answer that got lost is found again and nothing is paid twice. The server remembers the order of a painting as long as the painting is in the library, and the titles and stories for a month. Two tabs of one game agree with a Web Lock on which of them paints, and words typed in the other one stay. A page follows the versions that its own build in the background saves, and an unsent chat message stays where it is. When such a build changes a hero before its turn comes, that hero is left out and says so, because its texts and its price were for the earlier one. When a newer version came from another tab or computer, the page orders nothing and asks for a reload. Words that were saved on another computer go before the ones that the painter wrote here, and words that somebody typed here go before both.

Up to three orders for heroes run at the same time. They do not wait for a chat message or a build, and those do not wait for them. In production, they have their own count of requests in a minute.

Texts that people type are checked before they reach the writer or the painter. The writer turns every hero into a description of what can be seen, and the painter works from that. Every picture carries the mark for pictures made with AI.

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

Run `node scripts/hero-art-local.mjs` after a staging build and both bundles to paint the heroes of a MOBA in the real Studio with a stand-in painter. It needs no key and costs nothing. `--screenshots` keeps pictures of every step in `.tmp/hero-art`.

1. Run `npm run build:staging` and bundle both Workers as in `staging:test` into `.tmp/worker-ai` and `.tmp/worker`.
2. Run `npm test`, `npm run test:art` and `npm run test:artwork:render`. These use local fixtures. The two storage tests cover private drafts, ownership, image validation, reuse, publishing, unpublishing, rollback, and account deletion.
3. Run `node scripts/studio-art.mjs --staging` for a private UI smoke test with no image charge. Add `--generate` only to authorize one paid image request. Both modes use a disposable creator, leave games unpublished and delete the account in a finally block.
4. Run `npm run test:models` for local model generation and release checks with SQLite and R2. Run `node scripts/studio-models.mjs --staging` for a private UI check. Adding `--generate` enables up to three billed model calls, one for each role, with no automatic retries.
