# Jotcade

Jotcade lets creators build, test and share browser games from a prompt. For an offline example, download [Desert Chase](docs/examples/desert-chase.html) and open it in your browser. Use the arrow keys to change lanes and Space to jump. The [editable project](docs/examples/desert-chase.json) can also be imported into Studio.

[Formats, contests and the public market](docs/contests-and-market.md) covers the ten ready game formats, branded contests with scores checked on the server, and product pages for creator offers.

[Creative cloud builds, stages 50–56](docs/creative-cloud-builds.md) explains Studio's build modes, editable designs, game memory, checkpoint reviews, Quality Lab and staging tests.

[Stages 27–34](docs/launch-27-34.md) covers Game Director, visual workflows, verified playtest metrics, community sharing, marketplace licensing and partner splits, offline releases and operational safeguards. Read the pilot limits before scheduling a launch.

[Production tools](docs/production-studio.md) covers the Creative engine modules, FPS editor, model import, AI reviewers, two-player rooms and the test marketplace. It includes a feature matrix, current limitations and repeatable checks.

**Creative → Build** runs [automatic playtests](docs/CREATIVE.md#automatic-playtests) for 2D, 3D and FPS games. Open the report above the preview to inspect the simulated controls, prompt checks and any automatic repair.

[Creative Studio](docs/CREATIVE.md) builds and edits original 2D and 3D games from prompts, including first-person projects with multiple scenes and programmable Jot rules. **Creative → Auto** can choose a format. Try **Orbit**, **Rally** or **Blackout** without using OpenAI. The guide covers game programs, import and export, publishing, verified challenges and creator support.

[3D games](docs/STUDIO-3D.md) in Studio include first-person bunker mazes and platform adventures. Choose **Try Iron Bunker Maze** or **Try Giovanni 3D** for a free private example. Use **3D Game** and **Generate game** to build from a prompt. See the guide for supported mechanics, controls, editing, progress compatibility and offline tests.

The [staging app](https://staging.jotcade.com/) includes creator accounts, Studio, My Games, Runner and [Custom 2D](docs/qa/CUSTOM-2D.md). [Explore](https://staging.jotcade.com/explore) and play links work without an account or staging password. The [local demo](http://127.0.0.1:5174/play/rooftop-rush) runs without Cloudflare. See the [MVP plan](docs/MVP.md) and the [first milestone test report](docs/qa/MILESTONE-1.md).

## Play and continue on another device

[Bunker guards](docs/STUDIO-3D.md#patrols-and-pursuit) can patrol, detect players, pursue them through open doors and search the last known location. Ask Studio to add patrols to your maze or select **Patrol and pursue** under **Guard behavior**.

[Play Rooftop Rush](https://staging.jotcade.com/play/rooftop-rush) or open any shared game. Pause and select **Save & exit**. Reopen the same game and choose **Continue game** and **Resume**. Guest runs stay in the current browser. To sync, choose **Sign up to sync** or **Log in**, then confirm **Import guest save** if you want that run on your account. Wait for **Saved to cloud** before switching devices.

Creators can open **Studio → Game settings → Releases** for private release notes, play counts, comparison, duplication, restoration and rollback. See the [release and progress guide](docs/qa/RELEASES-AND-PROGRESS.md).

## Manage your games

Open [My Games](https://staging.jotcade.com/my-games) and choose **…** on a game, or **Select** to manage several at once.

- **Rename** creates a new draft version. Publish the update to change the live title. **Duplicate** creates an independent private copy of your current draft.
- **Archive** moves a game out of your main list. Published links keep working. You can still edit the game under **Archived**.
- **Move to Trash** immediately takes the game offline and frees a project slot. **Trash** shows the deletion date in your local time. Choose **Restore** within 30 days to recover the game as a private draft, including its versions, conversations, reviews and cloud saves. You decide when to publish again.
- **Delete permanently** in Trash requires typing `DELETE`. This erases the selected games and their associated data immediately. The same removal runs automatically after 30 days. Usage accounting, administrative audit records and saves stored on players’ devices are separate.

Run `npm run staging:test` to build and exercise the local Workers, then `npm run test:manage` for the desktop and mobile management flow. Both use local fixtures. The integration suite in `npm test` also covers ownership, bulk conflicts, recovery and scheduled deletion.

## Personal account

Open [Dashboard](https://staging.jotcade.com/dashboard) to sign in or create an account. [My profile](https://staging.jotcade.com/profile) has six avatars, a display name, a bio and sign-in settings. [My Library](https://staging.jotcade.com/library) shows favorites, recent activity and cloud saves. See the [account and library guide](docs/qa/IDENTITY-AND-LIBRARY.md) for email verification, password recovery, Google sign-in and test coverage.

## Super Admin on staging

Open [Super Admin](https://staging.jotcade.com/admin) for creator access, release moderation, OpenAI budgets and the audit log. The first owner must pair an authenticator using a private invitation. See the [staging setup](docs/STAGING.md#activate-super-admin) and [verification notes](docs/qa/SUPER-ADMIN.md).

## Create and share a game on staging

**Staging is open to everyone, without a staging login.** Creators from before the opening can use OpenAI without Jotcade request or spending caps. New accounts have the limits set in Super Admin. See [Open to everyone](docs/STAGING.md#open-to-everyone). API usage remains billable and is recorded in Super Admin. See the [test mode settings](docs/qa/STUDIO-CHAT.md#privacy-and-limits) before changing environments.

Play [Giovanni in Rescue](docs/qa/Giovanni-in-Rescue.html) offline. This 60-second platformer was generated in a fresh Studio conversation. Move left or right and jump with Up or Action to reach the friend marked by a heart.

Try [the same level in Smooth HD](docs/qa/Giovanni-in-Rescue-HD.html) or [preview the artwork](docs/qa/Giovanni-in-Rescue-HD.png). The two editions share the same rules and controls.

[Play Giovanni with music and sound effects](docs/qa/Giovanni-in-Rescue-Audio.html) or [listen to a winning run](docs/qa/Giovanni-audio.wav). The audio sample uses a higher listening volume than the game.

[Play Giovanni through five stages](docs/qa/Giovanni-5-Stages.html) offline. Each stage has its own scenery, route, coin target and clock. Score and lives carry over. Collect every coin for a perfect score of 800.

[Play the 15-stage campaign offline](docs/qa/Giovanni-15-Stages.html). Travel through Moonlit Vale, Sunken Coast and Starfall Heights. Try a specific stage or play from the start for a perfect score of 4,390. See [Studio campaign controls and tests](docs/qa/STUDIO-CHAT.md#scrolling-worlds).

[Play Giovanni with patrolling enemies, moving platforms and three world bosses](docs/qa/Giovanni-Guardians.html). Defeat the guardians protecting the exits on stages 5, 10 and 15. See [combat controls and chat commands](docs/qa/STUDIO-CHAT.md#enemies-and-world-bosses).

[Play Giovanni with power-ups and weapons](docs/qa/Giovanni-Power-Ups.html) offline. Jump again in midair, press Shift or X to dash, and hold F or ↓ to fire. Try the blaster in worlds 1 and 3 and the returning boomerang in world 2. Pick up a shield to absorb a hit or a magnet to collect nearby coins. See [Studio commands and touch controls](docs/qa/STUDIO-CHAT.md#power-ups-weapons-and-abilities).

[Play Giovanni’s Market](docs/qa/Giovanni-Market.html) offline. Collect coins and press **B** to buy a shield, an extra life, a magnet upgrade or wing boots. Press **I** to check your inventory. On touchscreens, tap the shop or inventory button. See [Studio commands and prices](docs/qa/STUDIO-CHAT.md#shop-inventory-and-upgrades).

[Play Giovanni with quests offline](docs/qa/Giovanni-Quests.html). Press **E** to talk to Pip, Nori or Lux by radio. Each stage has an optional mission. Press **Q** to check your progress. See [Studio commands and quest rewards](docs/qa/STUDIO-CHAT.md#npc-guides-and-quests).

Enable [AI guide chat](docs/qa/STUDIO-CHAT.md#openai-guide-conversations) in a saved scrolling campaign to speak freely with each guide and ask for missions based on your conversation. Signed-in staging testers can use **E → AI chat**. Each guide remembers up to 10 exchanges. **Forget** clears them. Sending a message uses OpenAI and is recorded in Super Admin.

Ask a guide to [create a story with up to three linked quests](docs/qa/STUDIO-CHAT.md#linked-quests-from-a-conversation) before accepting a mission. Collect a reward in **Quest log** to unlock the next step. Active chains resume from saved progress.

Open [Studio chat](https://staging.jotcade.com/studio) to plan a game in your language. **Send** discusses the idea. **Generate game** builds a private Custom 2D draft from your prompt and recent conversation. Use **Play preview** to test it. Phones have separate **Chat** and **Preview** tabs. Read the [Studio chat guide](docs/qa/STUDIO-CHAT.md) for usage limits and automated tests.

Try [three games created from real prompts](docs/qa/jotcade-games.html) offline. The [Custom 2D verification report](docs/qa/CUSTOM-2D.md) covers the live results and the automated win checks available through `npm run test:world`.

See the [accounts and publishing test report](docs/qa/ACCOUNTS-AND-PUBLISHING.md) for the live checks and known limitations.

1. Open the creator homepage. Log in with your existing Jotcade account or choose **Sign up**. Your username appears on published games. Verify your email in **My profile** to enable password recovery.
2. Describe the controls and goal, then choose **Create game**. Choose **Custom 2D** to invent rules or **Runner** for a rooftop course. Both example games and the manual Runner preview are free. **Generate with OpenAI** uses credits and requires a signed-in creator.
3. Choose **Save game** on the preview. Edit the title, description, gameplay and artwork under **Game settings** in Studio. Manual changes save automatically. **My Games** reopens your drafts. **Versions** restores an earlier revision as a new draft.
4. Choose **Publish** and select **Unlisted** for a shareable link or **Public** to also appear in Explore. Copy the link after publishing. A new draft stays private until **Publish update**.
5. In **Share**, replace an unlisted link or withdraw the game with **Unpublish**. Previously loaded rounds may finish.

## Edit a saved game with OpenAI

Open [My Games](https://staging.jotcade.com/my-games) and choose a game to resume its chat. For a 2D game try “Make the ship faster and turn it pink. Keep the same scoring rules.” **Generate changes** uses one creator credit for a successful proposal, including proposals you discard. Review the changes, play the private preview, then choose **Apply changes** or **Discard**. Applying saves a draft version. Choose **Publish update** separately when you want players to see it. See the [Runner editing guide](docs/qa/AI-EDITING.md) and [Custom 2D guide](docs/qa/CUSTOM-2D.md).

## Run locally

Use Node 22.11 or newer and npm. For a fresh clone, install dependencies once.

```sh
npm ci
npm run dev -- --port 5174 --strictPort
```

Open the address printed by Vite. For a production bundle, run `npm run build` and `npm run preview`. A static host must serve the contents of `dist/` and fall back to `index.html` for direct game links. The static build supports manual previews only.

For private testing on Cloudflare, follow the [staging runbook](docs/STAGING.md). It covers account selection, deployment, temporary passwords, Cloudflare Access and an optional paid OpenAI test.

## Try it

- Open **Play demo → Play now**. The fox runs automatically. Follow each arc of coins across the gap. Tap the field, tap **Jump** or press Space, ↑ or W. Hold ← or A to slow down and → or D to speed up. Pause with P, Escape or the on-screen button.
- The reference run takes 60 seconds at normal speed. Extra jumps are enabled in Blossom Leap and Moonlit Run. **Play again** starts a clean round. Sharing a link works for built-in levels. Loopback links only resolve on the computer running the server.
- **Surprise me** selects a preset. **Create game → Preview settings** uses free manual settings. Custom text is interpreted only when explicitly generating with OpenAI. A draft prompt is kept in session storage for this tab. A preview lasts until you return home or reload.
- To try a paid local generation, follow the [server-only setup](server/README.md). The adapter is off by default and excluded from the site bundle. Accounts, publishing, [ratings and reviews](docs/GAME-REVIEWS.md) and Super Admin require the Workers build. Payments are a separate milestone.

## Run the checks

```sh
npx playwright install chromium firefox webkit
npm run check
```

On Linux CI use `npx playwright install --with-deps chromium firefox webkit`. To keep browser downloads inside the project on Windows, set `$env:PLAYWRIGHT_BROWSERS_PATH = '0'` before the install. Running `npm ci` again replaces that local cache.

| Command | Checks |
| --- | --- |
| `npm run build` | TypeScript and the Vite release bundle |
| `npm test` | Simulation, assets, fixtures, HTTP boundary and mocked OpenAI adapter |
| `npm run test:e2e` | Playwright against the built site and intercepted AI flows in development and staging modes |
| `npm run test:email` | [Four account email previews](docs/qa/IDENTITY-AND-LIBRARY.md#account-email-previews) at phone, tablet and desktop widths with offline fixtures |
| `npm run staging:reviews` | [Read-only checks](docs/qa/GAME-REVIEWS.md) of public reviews and the issue form on staging, on desktop and phone |
| `npm run check` | All three in order. A failure stops the pipeline. |
| `npm run staging:test` | Separate staging build and local integration tests for both Workers with a simulated provider |
| `npm run test:abilities` | After `npm run staging:test`, check a [Studio equipment edit](docs/qa/STUDIO-CHAT.md#power-ups-weapons-and-abilities), touch controls and saved progress locally |
| `npm run test:shop` | After `npm run staging:test`, check the [shop and inventory](docs/qa/STUDIO-CHAT.md#shop-inventory-and-upgrades) in the local staging build |
| `npm run test:performance` | Compare simulation and replay across three campaign configurations and measure browser rendering |
| `node scripts/studio-stages-staging.mjs --abilities` | Check private equipment edits and controls on live staging using a temporary account |
| `node scripts/studio-stages-staging.mjs --shop` | Check the shop in a private Studio project on live staging using a temporary account |
| `npm run test:quests` | After `npm run staging:test`, check [NPC dialogue, quest progress and rewards](docs/qa/STUDIO-CHAT.md#npc-guides-and-quests) locally |
| `npm run test:npc` | After `npm run staging:test`, check [AI guide memory and adaptive quests](docs/qa/STUDIO-CHAT.md#openai-guide-conversations) locally with a simulated provider |
| `npm run test:chains` | Check [generated quest chains](docs/qa/STUDIO-CHAT.md#linked-quests-from-a-conversation) locally across desktop and mobile using the same Worker builds |
| `node scripts/studio-stages-staging.mjs --quests` | Check quests in a temporary private Studio project on live staging |
| `npm run staging:evaluate` | Repeat the 10 creation and 10 editing cases locally against both Worker bundles after `staging:test`. No API key or network required. |
| `npm run staging:studio` | Runs against live staging. Creates a temporary creator, briefly publishes a fixture, checks guest play and removes the test account. No OpenAI generation. |
| `npx playwright show-report` | Screenshots, jump timings and failure traces from the last browser run |

The browser suite reserves local port 4175 by default. Set `JOTCADE_TEST_PORT` to change it. The CI workflow runs without API credentials when the repository is pushed to GitHub with Actions enabled. It never deploys.

## Code map

- [Home](src/Home.tsx), [catalog](src/catalog.ts) and [runner setup](src/Create.tsx) are React components and data. [Player](src/Player.tsx) handles controls and round lifecycle. [Design assets](docs/design/PLAY-ASSETS.md) are served locally.
- [Game rules](src/game/engine.ts) run at 60 fixed steps per second. [Phaser rendering](src/game/scene.ts) loads only after starting a game. [Validation](src/game/validator.ts) has to finish a new candidate with normal inputs.
- The local `jotcade:round` event is for browser diagnostics. On public games the Worker issues a separate round ticket and replays the final checkpoint before allowing a rating.
- [Preview middleware](server/preview.ts) is loopback-only. The [staging site](server/staging/site.ts) protects the [private AI service](server/staging/ai.ts). Both environments use the same [generation adapter](server/openai.ts). See the [admin and budget plan](docs/ADMIN-AND-OPENAI.md).
