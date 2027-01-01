# MOBA creator guide

Open [Creative → MOBA](https://staging.jotcade.com/studio?mode=creative&format=arena) with your creator account. **Try Riftbound** saves a private starter without using OpenAI. The arena format is a separate game engine. Existing FPS, Creative 2D and 3D, and classic projects keep their original engines.

## Create and edit

1. Use **Discuss** for ideas or **Plan** for a brief. Choose **Build** to generate a playable version from the conversation. The first build creates a private draft. Further builds are previews until you choose **Apply changes**.
2. Open **Play preview**, select a hero and choose **Play in 3D**. **Play the simple flat map** below it suits a slow device, and a device without 3D graphics shows **Practice vs bots** instead. Move or attack with a tap, drag to pan, use the minimap to scout, and press V to switch between angled and overhead views. The controls panel lists shortcuts. Buy equipment and craft upgrades in shop range. Push with the next wave and break the opposing core.
3. Open **Arena editor** from chat. In **Match**, open a group to change towers and cores, soldiers, camps and the boss, gold, or levels and fights. The groups show the ordinary value next to every number you change, and one button brings them back. **Names** renames the two sides and the boss. In **Map**, choose the route of each lane or draw your own with up to four bends, pick one, two or three towers for each lane, then use the terrain tools to add or remove obstacles, shops and neutral camps. Erasing a tower takes the same one off every lane on both sides, and the others stay where they are. Placement keeps lanes clear. In **Heroes**, change health, damage, armor, speed, growth, weapon powers, the four abilities, the portrait and the 3D costume of a hero, or start a new one from it. In **Shop**, change an item or add your own with extra stats, an active power and a recipe. Preview your edits and apply them as a version.
4. **Publish** as public or unlisted, then open the play link for multiplayer. Only published releases host matches. An unlisted link can be used by anyone who has it. See the [room guide](arena-network.md) for invitations, matchmaking, ranking, reconnection, expiration and replays.

## Cover and map pictures

The cover with the heroes and the picture of the map are drawn by the browser from the same terrain, towers and heroes as a match (`src/arena/frostveil/poster.ts`, in a worker). They cost no AI and follow every edit. A finished picture is kept in the browser, so it is drawn once. **Arena editor → Match** saves both as large pictures. A device without 3D graphics keeps the plain plan of the map. Raise `version` in `src/arena/posters.ts` after a visible change to the heroes or the terrain.

On the hero selection of the 3D battle the chosen hero stands on a plinth as a live model (`src/arena/frostveil/HeroStand.tsx`) in front of the land of the game. Each weapon has its own stances (`heroStance.ts`), and heroes with the same weapon take turns, so a roster does not repeat one pose. A device without 3D graphics gets a sharp still portrait in the same stance.

A painted hero fills the whole selection screen instead, with a title, a story and own ability icons, as in Frostveil. **Paint heroes** above the preview makes them for the whole roster. See [painting the heroes](art-studio.md#paint-the-heroes-of-a-moba). A roster can mix painted heroes and figures. A published game whose chosen hero is painted opens on this screen. **Exit** leads to the page of the game, with the shop, the rankings and the flat map.

After a change in chat, the answer starts with every setting that changed, with its old and new value, and then names each wish that it left out. A build in the background lists those under **Not done**, in the chat and in its details. The reason next to each wish says whether **Paint heroes** makes it, with that button below it, the battle engine cannot do it yet, or the change only missed it. Towers and lane bends that were moved by hand stay where they are as long as all of them fit the lanes. When one does not, the towers go back to their usual places first and the bends after them, so both sides stay equal, and the answer in the chat says how many moved back. An arena holds up to ten new or changed heroes. Those that are switched off make room for new ones first, and the answer names them.

`node scripts/arena-cover-local.mjs` checks them in the list, in Studio and in the game, and `--plain` checks a device without 3D graphics.

## Prompts

- “Create a 3v3 MOBA called Aurora Bastion with three lanes, snow, 600 starting gold, five units per wave and an eight-minute time limit.”
- “Add two original heroes. One support heals nearby allies and freezes a target area. One assassin dashes and poisons enemies. Keep the economy and map.”
- “Give towers 25% more health, set XP gain to 125% and gold gain to 110%. Leave hero abilities intact.”
- “Add a shop item called Tide Band. Give it 22 armor, an active shield and a total cost of 720 gold. Require armor-1 for the recipe.”
- “Two lanes along the edges and one straight diagonal. Two towers on each lane. Name the sides Rangers and Outlaws.”
- “Sable: 140 attack damage, 60 armor, 35% critical hits, arrows that poison. Half-figure portrait at sunset with a gold frame.”
- “Simulează 100 de meciuri și verifică echilibrul.”

The AI director compiles a structured change to the map, match, roster and shop. The server checks supported fields, repairs blocked terrain placements when possible, then runs a short opening simulation. The opening test cannot predict late-game behavior or verify every detail of a natural-language request. A **Build** uses one metered generation. Playing a match and running bot simulations make no model calls.

## Balance

Use **Arena editor → Balance** to run 1, 10 or 100 complete bot matches with reproducible drafts on your device. Use one match for a quick check. The longer runs swap the lineups between Tide and Ember for the second match of each pair. If the same side wins both games, inspect the map and starting positions. If the same lineup wins both, check its heroes, items and opponents. Run the same batch after a change so the drafts stay comparable.

The **Stop** button ends the simulation. Leaving the tab or editor also stops it. The report shows team wins, matches reaching the time limit, mean duration, picks, win rate and kills/deaths. Check the number of picks before drawing conclusions about a hero. On a saved draft, **Use results in chat** prepares an editable summary. Choose Discuss to get feedback.

## Matchmaking

Open a published play link and select **Quick match**. With a player account, your search starts within 100 rating points. The range expands every five seconds. The server fills empty seats with bots after 20 seconds. Both teams need the same positive number of signed-in players for a rated match. Check the result screen for the change, then **Rankings** to see your standing on this release. Guests can still play in a separate pool. **Private room** is always unranked. See [how ratings work](arena-network.md#how-matching-and-ratings-work).

## Modules

**Files** exports a JSON bundle with four editable modules. Load each edited module before switching files. Import the bundle into another arena draft to reuse it. The version history stores the assembled rules. A public release includes game data, so keep private notes out of module values.

| File | Contents |
| --- | --- |
| match.json | Team size, time limit, difficulty, visibility, waves, economy, names and rule overrides |
| map.json | Region, lanes, routes, moved objects, new terrain and removed default features |
| heroes.json | Active hero IDs, additions and overrides, titles and stories |
| shop.json | Item additions and overrides |

The runtime uses built-in combat behaviors and procedural 2.5D art. The 20 starter heroes have four slots each, composed from 12 ability types. Up to 10 hero definitions and 20 item definitions can be added or overridden. The map has one to three lanes. Each follows one of six routes or a route you draw, mirrored so both sides walk the same distance. A side can have one to five heroes, always blue against red. Limits for every number are in [spec.ts](../src/arena/spec.ts) and [types.ts](../src/arena/types.ts). Match timers range from 5 to 45 minutes. The [engine notes](../src/arena/README.md) describe simulation and performance.

## Verification

See [arena load tests](arena-scale.md) for the repeatable multiplayer workloads, measurements and limitations. Run `npm run test:arena:balance` for a local 50-pair comparison sample and `npm run test:arena:rating-ui` to exercise queue, results and the balance report in browsers.

For the multiplayer smoke test run `node scripts/studio-arena.mjs --starter --full-room`. Append `--staging` to exercise a temporary unlisted release on Cloudflare. The script uses ten separate browser contexts, waits for movement and simulation updates, connects a delayed spectator, then reloads a mobile viewport and rejoins its seat. It checks the opening of one match. Use the offline balance suite for complete simulated matches.

Run npm test, build staging and bundle the two Workers as in the [environment guide](environment-studio.md). Run npm run test:arena, npm run test:arena:performance and node src/arena/ui/arena-browser.mjs. The integration test uses an isolated database and a simulated OpenAI response by default. The --staging option uses a temporary creator and an unlisted game on staging and deletes the account in cleanup. Add --generate only for a billed generation. The script never sends a room invitation to another person.
