# Studio chat

Open [Studio](https://staging.jotcade.com/studio) while signed in, or select **Create game → Open Studio chat** on the homepage. The idea is editable in both places. Opening Studio, typing and switching tabs make no paid requests.

## From idea to release

1. Type in your own language. Try “I want to protect a garden at night. What could a one-button game look like?” **Send** asks for advice. On desktop Enter sends and Shift+Enter inserts a line break.
2. Select **Generate game** with a specific request or leave the field empty immediately after a discussion to build from the plan. New games use the single-player Custom 2D engine. The first successful build saves a private draft and moves the discussion to that project. If the save fails, **Retry save** reuses the preview.
3. Select **Play preview**. Desktop shows the game beside the conversation. On phones switch between **Chat** and **Preview**. Leaving Preview on a phone ends the preview run. The chat and draft remain available. Preview runs are temporary.
4. Open any saved project in **My Games** to resume its discussion. **Generate changes** creates a proposal using the current saved version. Try it in the preview before selecting **Apply changes** to create a version or **Discard** to keep the previous draft. A pending proposal only exists in this tab. Existing Runner games keep their engine, including its limits on controls and scenery.
5. **Game settings** opens the manual editor. Use **Back to chat** to save and return. **Versions** lets you restore a draft. **Publish** or **Publish update** is a separate decision. Player links serve the published game without the private conversation.

## Art styles

In a saved Custom 2D game, choose **Smooth HD** or **Pixel art** above the preview. On a phone, use **Preview** to compare styles and **Chat** to review the proposal. Select **Apply changes** to save a new version or **Discard** to return to the saved one. The public link changes only after you publish the update.

You can also type “Make the graphics less pixelated” or “Vreau o grafică mai bună. Mi se pare tot prea pixelat.” Select **Generate changes** directly, or **Send** to discuss it first and then **Generate changes** with an empty field. A recognized style-only edit uses the built-in artwork without another OpenAI request. A discussion still uses OpenAI. A combined request such as changing both the artwork and the jump height uses the generator.

Smooth HD redraws the scene, characters and objects at higher resolution. Switching only the style keeps the level geometry, rules and save compatibility. Games without a saved style still use Pixel art.

## Music and effects

Open a saved Custom 2D draft. Try “Adaugă muzică și efecte sonore la sărituri și monede.” Choose **Generate changes**, or use **Send** first and then **Generate changes** with the input empty. For a recognized audio-only edit, Studio previews the new setting without another OpenAI request. The preview lists the audio change. **Play preview** starts playback and **Apply changes** saves the version. To set both options manually, open **Game settings** and use the **Music** and **Sound effects** switches.

Music is a built-in ambient loop. Effects respond to gameplay events such as a jump, pickup, loss of a life or the end of a round. Both are synthesized in the browser. The speaker button mutes playback on the player's device without modifying the game. A paused game is quiet. Earlier versions have audio off by default. Audio-only updates preserve player saves.

## Platform campaigns

In a Custom 2D game with platforms and a jump, type “Fă-mi la Giovanni 5 stagii diferite, cu dificultate progresivă.” Select **Generate changes** or discuss the plan with **Send** and then select **Generate changes** with an empty input. The built-in campaign generator supports two to fifteen stages. It replaces the original single route with a sequence of new routes using the campaign jump physics and coin objectives. The title, hero appearance, starting lives, drawing style and sound settings carry over. The original draft stays in version history.

Use the numbered stage selector above the preview to test a later stage in isolation. Select stage 1 and **Play preview** to play the whole campaign. Saving the proposal with **Apply changes** saves all stages together. Publishing is separate.

| Default route from a garden game | Coins required | Time | Spikes |
| --- | ---: | ---: | ---: |
| Moonflower Rise | 2 | 45 s | 0 |
| Coral Crossing | 3 | 40 s | 1 |
| Ember Gorge | 4 | 35 s | 2 |
| Neon Switchbacks | 6 | 30 s | 3 |
| Starlight Citadel | 8 | 25 s | 4 |

Collect the indicated number of coins and enter the gate. The final objective is the heart. Each coin adds 10 points, and completing each stage adds 100. Score and remaining lives carry over. A fall costs a life and keeps collected coins. Running out of time or lives ends the run.

Try “Fă stagiul 3 mai ușor” or “Set stage 2 to 30 seconds”. Clear count and difficulty requests can use the built-in generator directly. More detailed edits use the model to choose bounded changes to names, themes, time, targets, platform width, mirrored routes, shared lives, graphics or audio. Use **Game settings** for stage coin targets and timers and **Assets** for individual stage themes.

Published games save at stage transitions and when paused. On resume the worker replays the input history to restore the exact stage, clock, lives, score and objects. Changing gameplay starts a separate save slot when published. A theme, name, sound or art change alone leaves saves compatible.

### Scrolling worlds

In an existing jumping game, try “Fă-mi la Giovanni 15 niveluri în 3 lumi, cu hărți mari cu scrolling și dificultate progresivă.” Choose **Generate changes**. This command builds a preview locally in the Jotcade service and consumes no OpenAI request. With **Send**, Studio discusses the plan first. The earlier five small routes are replaced in the proposed version.

| World | Stages | Coin targets | Time limits |
| --- | --- | --- | --- |
| Moonlit Vale | 1–5 | 9–13 | 84–76 s |
| Sunken Coast | 6–10 | 14–18 | 74–66 s |
| Starfall Heights | 11–15 | 19–23 | 64–56 s |

Choose a world and stage in **Preview**. Stage 1 starts the full campaign. Later stages run in isolation in Studio. Two flags in each route record progress when the player lands. After a fall the player respawns at the latest flag with the same coins and time remaining. **Apply changes** saves a new draft. Publish separately when ready.

Scrolling campaigns use a camera on both axes and a fixed 800 × 480 game viewport. The simulation runs at 30 steps per second. The renderer interpolates motion between steps, batches visible sprites with WebGL and can fall back to Canvas 2D. The server verifies the input history through each gate. Subsequent saves can send only the new inputs relative to the last confirmed revision. The server replays the active stage from a verified gate when the prefix matches. Guest imports and diverging histories use full verification.

### Enemies and world bosses

Open a jumping game and use **Generate changes** with “Adaugă la Giovanni inamici care se mișcă, platforme mobile și câte un boss la finalul fiecărei lumi.” For a small platformer this proposes a 15-stage scrolling campaign. Existing scrolling maps keep their routes, with the last four ledges of each boss stage forming a flat arena. Choose a world, select a stage marked with a crown, and play it in isolation. **Apply changes** saves the whole proposal as a new draft. Publishing a gameplay change starts a new progress slot.

Try “Scoate inamicii din nivelul 15.” or “Add moving platforms in world 2.” The three switches in **Game settings** edit the selected stage. A boss can only guard the final stage in a world. The built-in commands work in English and Romanian. **Send** discusses the idea. **Generate changes** can pick up the last request from chat.

Land on an enemy from above for 25 points. Side contact costs a life. A moving ledge carries Giovanni until he walks or jumps off. Jump on the boss for 50 points per hit and steer during the bounce. Watch for the charge and jump over the ground wave. A hit in the arena costs one life and grants a brief shield. The boss keeps its remaining health. The exit needs both the coin target and the defeat of the boss.

| Stage | Guardian | Hits | Pattern |
| --- | --- | ---: | --- |
| 5 | Mossback | 3 | Steady patrol with slow waves |
| 10 | Tideclaw | 4 | Reverses after a hit |
| 15 | Nova Warden | 5 | Accelerates at two remaining health points |

[Try the offline campaign](Giovanni-Guardians.html) with all three mechanics enabled. A perfect run collects 289 coins, defeats 45 patrols and lands 12 boss hits across 15 stages for 6,115 points.

### Power-ups, weapons and abilities

Open Giovanni in **My Games**. Type “Adaugă la Giovanni power-ups, arme și abilități speciale, double jump și dash.” or “Add power-ups, weapons, double jump and dash.” Choose **Generate changes**. To discuss the idea first, choose **Send**, then use **Generate changes** with an empty input. Studio handles these commands directly. Discussion and more complex edits use OpenAI.

The proposal gives Giovanni a blaster, double jump and dash, and places shield and magnet pickups along the route. A small platformer gets 15 scrolling stages across three worlds. An existing scrolling campaign keeps its routes, enemies, moving platforms and bosses. Test a stage in **Preview** and choose **Apply changes** to save the proposal as a new draft. Publishing it starts a separate player save slot.

| Action | Keyboard | Touch | What to expect |
| --- | --- | --- | --- |
| Double jump | Space or ↑ | **Jump** | Release and press again in midair for one more jump. Landing restores it. |
| Dash | Shift or X | **Dash** | Burst in the direction Giovanni faces. Dash recharges in one second. Hazards can still damage him. |
| Fire | Hold F or ↓ | Hold **Fire** | Collect coins, defeat patrols or hit a boss at range. The blaster fires straight ahead. The boomerang returns and can hit several enemies, but each boss takes at most one hit per throw. |

Walk into a **Shield** to block one hit from a spike or enemy. Falling still costs a life. A **Magnet** collects nearby coins automatically for eight seconds. Watch the indicators above the game for active pickups and when you can dash or jump again.

Try “Switch to a boomerang in world 2” to equip stages 6–10, “Schimbă arma în bumerang în nivelul 15.” to change only the final stage, or “Remove dash in world 2” to keep the other abilities. For manual edits, select a scrolling stage in **Game settings**. Under **Player abilities**, toggle **Double jump** or **Dash** and choose **Weapon** and **Power-ups** for that stage.

[Play Giovanni with power-ups offline](Giovanni-Power-Ups.html). Start in world 1 with a blaster, try the boomerang in world 2 and switch back to the blaster in world 3.

In the staging check, the first edit equipped the [blaster across all 15 stages](giovanni-abilities-studio.png). After saving and reloading, the second edit switched [only stage 15 to a boomerang](giovanni-abilities-mobile.png). Both previews used built-in commands, with zero model requests. The test removed its private project and creator account. The local test used a simulated discussion, restored a saved battle with three of Nova Warden's five health points remaining and verified the final score of 6,115 on the server.

### Shop, inventory and upgrades

Open Giovanni in Studio, type “Adaugă la Giovanni un inventar, un shop și upgrade-uri pe care să le cumpăr cu monedele colectate.” and choose **Generate changes**. Try the proposal in **Preview**, then choose **Apply changes** to save a new draft. To remove the shop and inventory, ask “Scoate magazinul și inventarul din Giovanni.”

Try [Giovanni’s Market](Giovanni-Market.html) offline. Choose **Play all 15 stages** to carry coins and upgrades through gates. Selecting a single stage starts a separate run with an empty wallet.

1. Collect coins. Each coin adds one to your wallet. Spending it leaves the stage counter and score unchanged.
2. Press **B** or tap the storefront icon beside your balance to open **Shop**. The game pauses while you choose an item. If you need more coins, the buy button shows how many.
3. Press **I** or tap the backpack icon to open **Inventory** and check your gear. Press **Esc** or close the panel to return to play. If you opened it while paused, the game stays paused.

| Item | Cost in coins | Effect |
| --- | --- | --- |
| Shield | 4 | Blocks one hit from an enemy or spike. A purchased shield carries through gates until used. You can have one shield at a time. |
| Extra life | 8 | Adds one life immediately. Buy up to three per run. |
| Coin magnet | 6, then 12 | Collects coins within 84 pixels for the rest of the run. The second purchase increases the range to 128 pixels. |
| Wing boots | 10 | Adds one extra midair jump for the rest of the run. A character with double jump can now jump three times before landing. |

The staging check used a private project and bought a magnet with [six coins collected in stage 10](giovanni-shop-desktop.png). It verified the inventory, saved version and [empty wallet in a fresh stage preview on mobile](giovanni-shop-mobile.png). The creator and project were removed afterwards. The local cloud test bought [wing boots and a life](giovanni-inventory-mobile.png) during stage 12, reloaded the exact save and verified the inventory again during the final boss battle. All 15 stages finished with 6,115 points.

### NPC guides and quests

Open Giovanni in **My Games** and type “Adaugă la Giovanni NPC-uri cu care să pot discuta, misiuni și recompense.” or “Add NPCs I can talk to, quests and rewards.” Select **Generate changes**. If you discussed the idea with **Send** first, leave the input empty and choose **Generate changes**. Test the proposal in **Preview**, then choose **Apply changes** to save a new version. Publishing is separate.

Each scrolling stage gets one optional mission. Existing routes, enemies, abilities and shop settings stay as they are. A small jumping game gets a proposed campaign of 15 scrolling stages. To enable the shop at the same time, try “Add a shop, NPCs, quests and rewards.” To remove only the guides and missions, type “Scoate NPC-urile și misiunile din Giovanni.”

| World | Radio guide | Stages | Points per quest | Bonus coins with shop |
| --- | --- | --- | ---: | ---: |
| Moonlit Vale | Pip, a woodland owl | 1–5 | 50 | 3 |
| Sunken Coast | Nori, a sea otter | 6–10 | 75 | 4 |
| Starfall Heights | Lux, a star robot | 11–15 | 100 | 5 |

1. Press **E** or tap the guide’s portrait to open **Talk** by radio from anywhere in the stage. The game pauses. Ask for a hint, listen to the guide’s story or choose **Accept quest**. These built-in choices work without OpenAI.
2. Press **Q** or tap **Quest log** to check the objective and see earlier quests marked **Claimed** or **Skipped**. You may need to collect coins, reach a checkpoint flag, defeat a patrol or beat a boss. The game counts progress made in the current stage even before acceptance.
3. Accept and finish the mission before leaving the stage. Choose **Claim reward** or let the game pay out automatically at the exit. Each quest pays once. Points add to the score. Bonus coins go to the wallet only when the shop is enabled. You can skip a quest and still finish the stage.

[Play Giovanni with quests offline](Giovanni-Quests.html). In stage 1, gather three coins before calling Pip. Accept **Light the lanterns** and check that your earlier coins count toward the reward.

The private staging test explored both dialogue choices with [Nori in stage 6](giovanni-quests-desktop.png), collected the reward and bought a magnet. It also accepted [Lux’s final mission on mobile](giovanni-quests-mobile.png). The account and project were removed after testing. The local mobile test saved an accepted mission, restored it from the cloud, [claimed it through the quest log](giovanni-quest-log.png) and verified that the final stage retained the claim. The full campaign benchmark earned 7,240 points across all 15 missions. See [all three guides and their markers](giovanni-guides.png).

## Privacy and limits

The temporary conversation URL contains a random ID in its fragment. Keep the URL to resume the discussion before the first build. Conversation reads require the creator’s authenticated session. After a successful save, use the project URL. Chat messages belong to the project owner and are removed with their account.

Studio displays the latest 100 completed exchanges per thread. In open staging you can keep writing as older messages leave the display. Each message can contain up to 500 characters. The server sends OpenAI the current request, game context if applicable, and up to five complete recent exchanges within 5,000 UTF-8 bytes. Discussion uses a summary of the current game. Edits use its saved configuration. The Responses request disables provider-side response storage. Avoid putting credentials in a prompt.

**Open staging** lets creators from before the [public opening](../STAGING.md#open-to-everyone) send unlimited discussions and generations without a Jotcade spending cap. OpenAI still bills the account. Super Admin tracks costs and can pause generation. Provider limits, login checks, suspension, duplicate protection and simulation constraints still apply. The server sends `unlimited: true` in this mode. Numeric remaining values are compatibility placeholders for older clients.

To restore the saved quota policy, set `STAGING_TEST_MODE` to `metered` on both Workers in `wrangler.ai.jsonc` and `wrangler.staging.jsonc`, then deploy both. The mode is a server setting. The user cannot select it from the browser. Previous usage continues to count for the current periods. In metered mode, the shared limit, 10 discussion attempts per creator per UTC day, 100 exchanges per thread, creator generation credits and budget limits apply again.

The ledger reserves up to $0.01 for a discussion or Runner chat edit and $0.05 for a Custom 2D generation or edit. Measurement replaces the reservation when token counts are available. Saving, publishing and playing a preview do not submit a generation. Studio never automatically retries an AI request.

## OpenAI guide conversations

To enable free-form dialogue on an existing campaign, open its saved draft in Studio and enter “Activează la Giovanni conversații libere cu NPC-urile prin OpenAI, cu memorie și misiuni personalizate.” Choose **Generate changes**, then **Apply changes**. The **AI guide chat** setting enables it too. This also enables guides and quests. “Dezactivează conversațiile AI cu NPC-urile din Giovanni.” keeps the built-in dialogue and quests. A saved draft is private until you publish a release.

1. Choose **Play preview** and press **E** or tap the guide. Open **AI chat**. You need a signed-in Jotcade account and private staging access to use this tab. Guest play and scripted dialogue remain available through shared links.
2. Tell Pip “Spune-mi FulgAzur. Prefer misiuni simple, cu o singură monedă.” On a phone, use the arrow to send. On a keyboard, Enter sends and Shift+Enter adds a line. Each message can contain up to 300 characters.
3. Reload the game, reopen Pip’s chat and ask “Cum mă cheamă? Dă-mi o misiune pe gustul meu.” Look for an offer matching your preference. You can discuss alternatives before accepting one quest or one chain of up to three quests per stage. Check **Quest log** for objectives, progress and payouts.
4. Choose **Forget** and confirm. The next conversation starts empty for this guide in this game. Your accepted quest and earned rewards stay in the current run.

In the staging check, Pip recalled the player's nickname after a reload and [offered a one-coin mission](giovanni-ai-guide.png). Clearing the chat left the mission active. [The quest log](giovanni-ai-reward.png) recorded 50 points and 3 bonus coins after one pickup.

Each guide remembers the last 10 exchanges per account and game. Game versions share the conversation. Offers apply only to the stage and version that produced them. Publishing a version with AI chat switched on or off changes the gameplay compatibility key, so players start a separate run on that release. Deleting the account or project removes the associated conversations. Game links, saved input tapes and Super Admin usage reports omit conversation text.

Opening the tab reads the saved conversation from Jotcade. Sending a message passes it, recent exchanges that fit the input budget, the guide profile, eligible objectives and current quest details to OpenAI with response storage disabled. Each send is billable and appears as **NPC chat** in Super Admin. It uses no generation credit. The open staging setting still respects pause and duplicate-request checks. Metered mode reserves $0.01 and allows 10 NPC sends per account per UTC day, separate from Studio discussion attempts.

### Linked quests from a conversation

Games with **AI guide chat** enabled already support this feature. Refresh the page to load the updated player. To enable it on a different scrolling adventure, ask Studio “Adaugă la Giovanni lanțuri de câte trei misiuni generate din conversația cu NPC-urile.” Choose **Generate changes** and **Apply changes**. Use **Play preview**, then open the guide with **E** or the portrait. Choose **AI chat** before accepting the built-in quest.

Tell Pip “Aș vrea să ajut licuricii să își găsească drumul spre casă.” Then try “Creează trei misiuni legate prin povestea de care ți-am spus. În ordine, strâng 2 monede, ajung la primul steag, apoi ating 10 monede în total.”

The staging test started on desktop and continued after a reload on a phone. Pip used the earlier firefly story to [create a three-step chain](giovanni-chain-accepted.png). Claiming **Scântei pe potecă** unlocked [**Steagul răsăritului**](giovanni-chain-progress.png). The tenth coin completed **Drumul spre casă**. The [final log](giovanni-chain-rewards.png) shows all three rewards. The two OpenAI messages cost an estimated $0.002918 in that run. Other conversations can produce different stories and costs.

Each step gets an original title, a line of story and a playable objective. Ask for another plan if you want to change the order, theme or difficulty. Choose **Accept quest chain** when ready. Press **Q** or tap **Quest log** to check current, locked and completed steps. **Claim reward** pays the current step once and unlocks the next one. In the first world, a three-step chain pays up to 150 points and 9 bonus coins with the shop enabled.

- Targets use cumulative totals within a stage. In the example the first two coins count toward ten even if you spend them. Repeated targets of the same type must increase. Checkpoint goals refer to the first or second flag.
- Guides can also use the number of patrols defeated or the map’s boss. A boss can only appear as the final objective. The game checks each target against the actual map and controls all rewards. A simple request can still use an existing mission.
- Each stage allows one accepted plan. Leaving pays earned rewards in order until the first unmet objective. Unfinished quests never block the exit. Each stage starts with a fresh choice.
- The save records the ordered goals and claim decisions. Verified replay restores progress without an OpenAI call. Titles and story come from the private conversation when still available. Clearing the conversation leaves a playable plan with descriptive titles. Saved games using the previous single-quest format remain compatible.
- If a guide cannot reply, continue via **Talk** or **Quest log**. The game stays paused while you read.

## Automated checks

- After `npm run staging:test`, run `npm run test:chains` for an end-to-end story, three ordered claims, wallet updates and cleared history. `node scripts/npc-chat.mjs --chains --staging` runs this check in a disposable private draft with two billable messages to OpenAI.
- After `npm run staging:test`, run `npm run test:npc` for the Studio prompt, two simulated messages, mobile reload, quest acceptance, memory deletion and reward checks.
- `node scripts/npc-chat.mjs --staging` uses two billable guide messages in a temporary private draft on staging. It removes the test account afterwards.

- Run `npm run staging:test` before `npm run test:quests` to build the local app and Workers for the Studio dialogue, quest progress and reward checks.
- `node scripts/studio-stages-staging.mjs --quests` exercises NPCs and quests in a private Studio project on live staging using a temporary creator account.
- Run `npm run staging:test` before `npm run test:shop` to build the local app and Workers for the Studio shop and inventory checks.
- `node scripts/studio-stages-staging.mjs --shop` exercises the shop in a private Studio project on live staging using a temporary creator account.
- `npm run test:abilities` uses the local app and Worker bundles built by `npm run staging:test`. A simulated Romanian discussion leads to an equipment proposal across 15 stages. The test checks that existing encounters survive the edit, exercises **Jump**, **Fire** and **Dash** on a phone viewport, saves a new version and publishes an unlisted game locally. It checks the shield and boss health after resuming a saved fight and verifies the final victory on the local server.
- `node scripts/studio-stages-staging.mjs --abilities` uses the staging login and makes temporary writes to a private test project. It checks the campaign-wide edit and a second request to change only stage 15 to a boomerang. The test uses a disposable creator and removes the account afterwards.
- `npm run test:encounters` uses the local staging build and both local Workers. A simulated discussion leads to the Romanian edit, a new private version, local unlisted publication, a verified cloud save with three of five boss health points remaining and a victory checked against the input tape.
- `node scripts/studio-stages-staging.mjs --encounters` creates a private staging fixture, tests the two local edits and the stage 10 fight, checks stage 15 on a phone viewport and removes the test account.

- `npm run test:performance` compares 15-stage simulation and full and incremental replay for the base scrolling campaign, a campaign with encounters, and the same encounters with a blaster, both pickups, double jump and dash. It also measures a 61-object collision scenario and Chromium rendering in both graphics styles. Rendering uses simulated camera motion and includes a WebGL context loss check. Results vary by machine.
- `npm run test:worlds` uses the local staging build and Worker bundles from `npm run staging:test`. It tests generation, mobile stage selection, saving, unlisted local publication, cloud resume in stage 12, and a server-verified victory. It uses prerecorded movement to skip waiting through earlier stages.
- `node scripts/studio-stages-staging.mjs --worlds` exercises an authenticated temporary account on staging. It upgrades a private five-stage fixture, verifies camera movement and sound, saves, reloads, discards a targeted edit and plays stage 15 at phone width. It deletes its test account at the end.

- `npm run check` builds the app and runs Vitest and the cross-browser regression suite.
- `npm run staging:test` builds the staging app and both Workers locally. The chat browser test uses disposable Miniflare storage and intercepts the Responses API. It checks discussion, reload, context, a failed save and retry, inline gameplay, discarded and applied edits, remaining credits, private access and responsive layout.
- `node scripts/studio-chat-local.mjs` repeats that browser test against the existing local staging build. Add `--open` to exercise open mode.
- `node scripts/studio-style-local.mjs` checks the Romanian conversation, the visual change, manual comparison, versioning and guest resume using local Workers and a simulated OpenAI reply.
- `node scripts/studio-audio-local.mjs` checks a Romanian discussion followed by a local sound edit. It measures browser audio during play, individual effects, mute, pause, resume and exit across Studio and the mobile player.
- `node scripts/studio-stages-local.mjs` checks generation from a simulated discussion, standalone preview, versioning, an unlisted local release, guest resume in stage two and a server-verified five-stage win on mobile. It supplies a fixed input sequence to the simulation worker.
- `node scripts/studio-stages-staging.mjs` submits two deterministic edits to a temporary private project, verifies a later stage on desktop and phone, checks save and discard, and removes the account.
- `node scripts/studio-style-staging.mjs --audio` submits a single audio edit on a temporary staging project, verifies local processing, saves a private version and measures preview output after reloading. It removes the temporary creator afterwards.
- `node scripts/studio-style-staging.mjs` checks style selection, private version saving, reload, play and mobile discard with a disposable creator on staging. It blocks generation by default and removes the test account afterwards. Add `--chat` to submit the Romanian style-only request once and assert that the server handled it locally.
- `node scripts/studio-staging.mjs` checks deployed screens, prompt handoff, private history access, mobile tabs, manual edits, versioning and sharing with disposable users. The browser blocks AI generation requests. This test requires the local staging login and makes temporary writes to staging.
