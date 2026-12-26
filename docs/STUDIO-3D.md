# Jotcade 3D games

## Iron Bunker Maze

In [Studio](https://staging.jotcade.com/studio) choose **Try Iron Bunker Maze** to save a private example without a generation request. For a new mission choose **3D Game** and **Bunker FPS prompt** or type your own idea, then select **Generate game**. Auto mode recognizes requests for a maze, FPS or labirint.

> Build Iron Bunker Maze, a first-person shooter in a 17×17 metal bunker. Add three locked doors and matching keycards, four sentries, 48 rounds and a green exit.

To convert an existing 3D platform game, ask for a first-person maze and use **Generate changes**. Inspect the map and play it before choosing **Apply changes**. The new version has a single mission. Platform jumps, quests, shops, bosses and the old course stay in the previous version. You can restore that version later. Publishing a new version is a separate step.

The generator builds connected rooms and branching passages. **Game settings** lets you pick an odd grid size from 11×11 through 25×25, 1–3 matching cards and doors, 0–8 guards and 12–96 starting rounds. Change the map seed for another layout. Lighting and accent color are cosmetic. The map is procedural and supports a single player with a five-minute clock.

- Use WASD to walk and strafe. Click inside the scene to capture the mouse and fire. Use the mouse or arrow keys to aim. Hold the primary button or F to fire and press R to reload. Escape releases the pointer and P pauses the run.
- On touchscreens use the left stick, drag across the scene to look around and tap **Fire** or **Reload**.
- On the radar, rings are keycards, colored squares are locked doors, red dots are sentries and green marks the exit. Walk over a card to open its matching door. Walls and closed doors block movement and shots. Sentries can only shoot when they see you. Pick up ammo near the entrances.
- Each saved tick uses three URL-safe symbols for movement, aim, firing and reload. Replaying those inputs on the same seed rebuilds the doors, inventory, health, targets and score. Changing the seed, dimensions, starting ammo, sentries or key count creates a separate save slot.

Run `npm run staging:test`, then `npm run test:maze` for local browser checks with simulated OpenAI responses. The checks cover aim, firing, reloading, a key pickup, touch input, guest resume, server-verified completion and Studio generation and edits. The optional `node scripts/studio-3d.mjs --maze --staging` uses a disposable creator and one billable generation. Add `--sample` to skip billing. Neither staging check publishes a game.

### Patrols and pursuit

Open your maze in Studio. Type the request below and choose **Generate changes**. Select **Play preview** to test it and **Apply changes** to save a new draft. On the Iron Bunker Maze example you can also choose **Add patrols and pursuit** to fill in the request.

> Have the guards patrol the hallways, detect me and chase me. Keep the current map and guard count.

For a manual edit, open **Game settings → Guard behavior**. Choose **Stationary** or **Patrol and pursue**. All guards share this setting. Select at least one guard to enable it. The original example and earlier releases keep their fixed sentries. Publishing a change to guard behavior starts a separate save slot. Restoring the previous gameplay settings makes the earlier slot available again.

| Alert | Guard behavior |
| --- | --- |
| On patrol | Purple arrows follow local routes and show where the guards face. They can spot you ahead or at close range. |
| Detected | At least one guard sees you. The direction indicator points to the nearest visible pursuer. Break contact before the guard fires. |
| Pursuit | Guards have lost sight and are heading for the last position where they saw you. They can pass through unlocked doors. |
| Searching | A guard scans the area for two seconds before rejoining its patrol. Move out of sight to avoid detection. |

Walls and locked doors block movement, sight and shots. A guard that takes a hit can turn toward the shooter. Guard decisions run in the game simulation. Playing and restoring a chase use no AI calls.

After building the local Workers, run `npm run test:patrol` for the Chat edit, preview, version, mobile and chase recovery checks. Run `npm run test:patrol:simulation` to replay the reference game and 240 generated missions. The optional `node scripts/studio-3d.mjs --patrol --staging` makes a single billable edit on a disposable creator’s private example.

## Creating and editing

Open Studio. Choose **3D Game** to create a maze or jumping adventure, **2D Game** for the existing rules engine, or **Auto** to infer the mode. For a first playthrough, **Try Giovanni 3D** saves a private copy with 15 stages and uses no generation credit. Existing games remain untouched.

**Send** discusses an idea. **Generate game** builds a private draft. **Generate changes** previews an edit. Check the preview and choose **Apply changes** to save a new version. Publishing remains a separate action. An unlisted play link works for guests without a Studio login. Guests can play scripted quests and use local saves. Cloud sync and free-form AI guide chat require a player account.

Example requests

- Build an original fantasy platform adventure with a knight, a castle in moonlight, five stages, double jump and a boss at the last gate.
- Transform this platformer into a 3D adventure. Keep its worlds, shop, quests and abilities.
- Switch to first person, use a sunset sky and redesign the coins as blue crystals.
- Give the second world moving platforms and a boomerang. Give the last stage a 75-second timer.

The platform adventure follows a continuous route across 1–15 stages, grouped into worlds of up to five maps. Other genres, multiplayer matches, vehicles and open-world terrain are outside these two 3D modes. Converting a two-dimensional platformer rebuilds screen-sized maps as scrolling routes. Existing scrolling routes can retain their geometry. Restore the previous revision to return to the original 2D game.

## Platform adventure controls and customization

| Input | Action |
| --- | --- |
| W/S or Up/Down | Forward or backward along the route |
| A/D or Left/Right | Move across the platforms |
| Space | Jump or double jump when enabled |
| C | Switch between first and third person |
| Shift or X | Dash when available |
| F | Fire while equipped |
| B / I | Shop / inventory |
| E / Q | Talk / quest log |
| P | Pause |

Mobile uses a virtual stick and separate action buttons. A camera button switches views. The Studio tabs separate Chat and Preview. Playing a 3D scene requires WebGL 2.

- **Game settings** lets creators choose the starting camera, route and map seed. In a scrolling stage, expand **Edit platform layout** to select a ledge and adjust its position or the hazard after it. In boss arenas the last four ledges share one elevation.
- **Assets** includes low poly, cartoon, fantasy and sci-fi styling, three lighting choices, landmarks, hero options, platform materials and a 12×12 three-color collectible editor. A generated collectible is part of the versioned game. It retains the same value and collision area.
- **Story paths** is available in adventures with AI guides. A player can help villagers, scout or take a guide mission. A completed stage objective or completed chain grants one point of trust. At victory the largest group of completed paths decides the ending. Guide missions take priority in a tie, followed by scouting. Skipping all quests gives the solitary ending. Choices come from the recorded quest actions and payouts.

## Runtime

The private generator uses the existing OpenAI Responses integration and a strict scene and stage schema. The model never supplies application code, URLs, shaders or unbounded assets. Existing stage validation, play checks, usage tracking and version ownership apply. Non-scrolling games keep their existing behavior.

Three.js loads on demand. Procedural models, sky, materials, lighting, shadows and effects run on the client. The renderer builds the active stage and limits detail and drawing distance, reuses geometry and adjusts resolution on slow frames. It needs no external model host or paid asset storage.

Collision checks, depth, hazards, pickups, abilities, rewards and stage transitions run in the same 30 Hz integer simulation used for verified progress. Packed movement inputs keep the existing tape and reserve separate codes for shop and quest choices. Simultaneous jump, dash and fire gives priority to jump and dash. Camera, scenery and collectible artwork are cosmetic. Switching between 2D and 3D, changing routes, seeds or gameplay creates a separate compatible save slot. Reverting the release can recover a previous slot.

## Verification

Run `npm run check` and `npm run staging:test`. The latter produces both local Workers and the staging browser bundle. Then run `npm run test:3d`, `npm run test:performance:3d` and `npm run test:chains`. These checks use simulated provider responses or require no provider. The CPU benchmark records frame snapshot and replay timing separately from WebGL rendering.

The optional `node scripts/studio-3d.mjs --staging` smoke test uses a temporary private creator and two real OpenAI generation requests. Use `--sample` as well to skip those calls. The staging test never publishes the creator's games.
