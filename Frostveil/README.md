# Frostveil

Double-click **Frostveil.html** in Chrome or Edge with WebGL 2 enabled. The game contains its own artwork, 3D models, simulation and sound effects. It runs offline without a Jotcade account. Sound starts after you interact. Closing the page ends the match.

For a different match, open **Ember-Crown-38.html**. This is a 5v5 volcanic arena generated from a Romanian prompt by a temporary Studio creator. It includes ten heroes, three lanes, rain at dusk, breakable bridges and a neutral boss. Choose Azur to inspect the dragon or Orin to see the heavy hammer and plate armor. The 5v5 and 4v4 JSON exports here are the first builds, before any chat edits. Import them under **Arena editor → Files** to continue editing. Temporary test links were removed with the test accounts.

[Play 5v5 on staging](https://staging.jotcade.com/play/frostveil?online=1) or see the [20 Hz multiplayer results](Performance-41.md) and [previous GPU benchmark](Performance-40.md). Online play uses the hosted runtime. The standalone HTML files are offline snapshots.

## Your first battle

Pick Vaeli, select Bottom and start on Normal. You have four AI teammates and five AI opponents. Both sides have a ranger, warden, mage, assassin and support.

1. Press **I** at your core. Buy a River Bow and River Blade. Owned components count toward the price of compatible upgrades.
2. Press **A** to advance with your lane. Click the ground to take control. Stay behind your soldiers near a tower.
3. Cast **W** on a group to slow it. Press **Q** and choose a target for a direct hit. Use **E** on open ground to escape. At level 3, **R** unlocks an area attack.
4. Return home with **B** to heal or buy gear. You can also trade near either gold diamond on the minimap. Neutral camps award gold and experience.
5. Destroy a red tower to expose the northeast core. Destroy that core to win. If both survive ten minutes, the game weighs core health, tower health, kills and hero strength.

## Controls

| Action | Input |
|---|---|
| Move or attack | Click or tap the field or a visible enemy |
| Advance and attack in the selected lane | A or Push |
| Stop or walk home | S or B |
| Cast spells | Q, W, E, R or tap the icons |
| Cancel aiming | Esc, right-click or Cancel |
| Shop or use active gear | I, then 1–6 during play |
| Travel or scout | Click or right-click the minimap |
| Pan, follow, zoom | Arrow keys or Shift-drag, Space, mouse wheel |
| Scores, pause, guide | Tab, P, H |
| Mute or unmute sound | M or the speaker icon |

Menus pause the solo match. Phones are easiest to play in landscape.

## Play online

Open [Frostveil Online 5v5](https://staging.jotcade.com/play/frostveil?online=1) in a browser. Pick a hero, then choose **Quick match** or **Private room**. For a private match, choose **Copy invite** and share the link with up to nine friends. Each guest chooses a hero and presses **Join room**. The host presses **Start match**. Bots take empty seats. A guest can play without a Jotcade account. Only eligible signed-in quick matches count toward ratings.

Tap the battlefield to move or attack, use **Q W E R** for spells, **B** for the shop, **T** for the scoreboard and **Space** to follow your hero. Open the scoreboard by tapping the score. Use the minimap to scout. The **2D** and **3D** buttons change your view while you keep your seat and inventory. Online matches keep running when a menu is open.

If a connection drops, a bot takes over. Reconnect from the same signed-in account or the same browser tab for guests. **Enter code** also offers **Watch** with a 15-second delay and **Replay** for completed matches. Room codes expire after six hours. The standalone HTML files are for offline solo play.

## Meet your hero

Select **Inspect 3D** before the match to turn the model and try an attack. In a replay, choose **Cinema** to follow the action, then **Follow hero** to return. The optional voice setting uses a local English voice when the device provides one.

Look for the **crown** on the map. Crownmaw wakes after 30 seconds. Dodge the ground warning before the blast, and bring allies. Defeating Crownmaw grants gold, experience and shields. Meteors can break a bridge for 18 seconds. Watch the weather when leaving the road.

## The changing pass

The forest goes from daylight to moonlight in 168 seconds. Snow and wind vary with the match seed. Select **Graphics settings** before a match or use **Pause** to change quality during play. Low trades shadows for speed. Medium adds dynamic shadows. High and Ultra add depth-based ambient occlusion, bloom and light from spells.

Trees and rocks block vision and projectiles. Tap a pine to walk over and cut it down, or clear a group with a meteor. Step out of a warning circle, sidestep a projectile or interrupt a spell with a stun. The flag below Push shows your allies’ current plan.

| Combo | Setup | Follow-up |
|---|---|---|
| Shatter | Slow an enemy | Bolt, stun or meteor deals 35% extra damage and briefly stuns |
| Wildfire | Poison an enemy | Nova or meteor deals 35% extra damage and spreads through nearby poisoned targets |
| Rupture | Stun an enemy | Dash or drain deals 45% extra damage |

**Watch replay** is available from Pause and the results screen. Use the speed button to cycle between 1×, 2× and 4×. Pan the camera or use the minimap to scout. **Back to match** restores your paused battle. Replays stay in memory for the current match and disappear when you leave, start another match or reload.

## Jotcade

Choose **Play demo** on the Jotcade staging homepage, or open the [Frostveil demo](https://staging.jotcade.com/play/frostveil) directly. The demo and Explore work without an account or staging password. The staging homepage and Studio remain protected.

The local application includes a dedicated **/frostveil** route. The Studio source adds **Creative → MOBA → Try Frostveil**. Use **Frostveil 3D · solo** in the arena picker for the custom 3D version.

You can also [generate your own arena](../src/arena/README.md#generating-a-3d-arena-in-studio) in Studio. Each generated game has **Play 3D solo** for practice against bots. The roster, map, weather, lighting, rules and shop belong to your game. Publish it and open the shared link to access online rooms in 3D or 2D.

For a copy in another compatible Arena editor, start a private MOBA project and use **Arena editor → Files → Import all** with **Frostveil.arena-modules.json**. Preview and apply the changes. This file carries the map, rules, heroes and shop. The custom 3D visuals are included in the HTML and the updated application. An older editor can run the configuration in its standard Arena view.

Frostveil keeps its paired hero draft when the ice biome, three lanes, team size and original roster are intact. Editing those settings gives you a custom arena with its own 3D solo mode. In **Arena editor → Art direction**, choose the terrain, architecture, palette, weather effects, boss and costumes. A reference image contributes one accent color, sampled in your browser.

Run a 3D preview, then return to **Art direction** to see the sampled frame. **Open in Game Director** lets you send that frame for review. **Preview visual fix** only affects the palette, intensity and time of day. Review it before saving a new version.

## Rebuild

Run these commands from the repository root with dependencies installed. The browser check uses Playwright Chromium.

~~~sh
node scripts/build-frostveil.mjs
node scripts/build-frostveil.mjs --arena Ember-Crown-38 "Ember Crown"
node scripts/check-arena-export.mjs --offline Frostveil/Ember-Crown-38.arena-modules.json Frostveil/Frostveil.arena-modules.json
node scripts/check-frostveil.mjs
node scripts/check-frostveil-end.mjs
node scripts/arena-graphics-benchmark.mjs --combat
node src/arena/frostveil-balance.mjs 60
node node_modules/vitest/vitest.mjs run src/arena src/development
~~~

The arena builder reads a validated `<name>.arena-modules.json` export from this directory. It excludes games with private artwork bindings. The offline check runs a complete seeded match, verifies the replay, and checks a browser launch with external requests blocked. [See performance measurements and test conditions](../src/arena/README.md#performance-measurements).
