# Arena simulation

The Studio editor, offline matches, balance worker and multiplayer room share the same TypeScript simulation. The public entry point is [index.ts](index.ts). The only creator input required by the engine is a validated `ArenaSpec`. It contains data and references to built-in mechanics. It cannot load external code.

```ts
import {createArena, defaultArena, stepArena, viewArena, validArena} from './index'

const spec = defaultArena()
spec.teamSize = 3
spec.rules = {towerHp: 1800, creeps: 6}
if (!validArena(spec)) throw Error('Invalid arena')

// Seat 0 is human. The remaining five heroes are bots.
const state = createArena(spec, 24, {0: 'flint'})
stepArena(state, {0: {buy: 'armor-1'}})
stepArena(state, {0: {move: {x: 500, y: 500}}})
const picture = viewArena(state, 0)
```

## Generating a 3D arena in Studio

Use **Auto** or **3D Game** with an explicit MOBA brief, or select **Creative → MOBA**. Start with **Generate game** in Auto or **Build** in Creative. For example, try either prompt.

> Design an original 5v5 forest MOBA with three lanes, fog of war, changing light and rain. Create ten unique heroes, including a dragon with poison and meteor, and an automaton with stun and dash. Add a shield to the shop.

> Vreau un MOBA ca Frostveil, 4v4, pe două culoare, într-o pădure la apus cu ploaie. Creează opt eroi originali, inclusiv un dragon și un automat. Adaugă un scut în magazin.

Studio saves the first build privately. Request a change in chat or open **Arena editor** to change weather, lighting, lane layout and hero models. Review and apply the edit to save the next version. Launch the preview and choose **Play 3D solo**. Publish to unlock online multiplayer. Both public and unlisted links support guests. WebGL 2 is required for 3D. The 2D view remains available throughout online matches.

The director returns data validated by `validArena`. Each hero has a role, a color and four skills. The optional `growth`, `regen`, `attack` and `portrait` change levels, recovery, weapon powers and the drawn portrait. Leave them out for the ordinary values. The optional `cast` holds a title and a story for each hero, which only the selection screen shows. The [painter](paint) writes it together with the paintings. The optional `appearance` selects one of 12 animated rigs, independently of the role. Omit it for deterministic selection based on role and ID. The shared assets, combat rules, bot tactics and in-memory replay player ship with Jotcade. A generation does not download additional models, music or scripts.

### Art direction and visual review

> Generează un MOBA 3D original 5v5 ca Frostveil, cu trei culoare, zece eroi, ceață de război și ploaie la apus. Vreau relief Highlands, citadele, animale, poduri destructibile, un boss neutru și încetinire pe vreme rea. Primul erou este Orin, un automat în armură de plăci cu ciocan și mantie.

**Arena editor → Art direction** edits the validated data used by the same renderer as Frostveil. `art` controls style, accent, intensity, landscape, settlement and world events. A hero's `design` selects armor, weapon, cape, scale and accent. A reference image contributes a locally sampled accent. Art Studio can bind up to three custom models to heroes through `modelSlots`. Asset files stay in the artwork store. A module JSON export alone does not transfer private GLBs to another project.

Highlands has waterfalls. Valley and Ruins can have a two-way cave passage when the layout leaves space. The 3D practice engine and new online matches can apply weather slowdown, route around temporary bridge damage and spawn Crownmaw.

Preview a 3D match, then reopen **Art direction**. Exposure and label overlap are corrected locally. The most recent sampled frame is held in memory. Sharing it with Game Director requires an explicit opt-in per review. The structured visual correction can change palette, intensity and time of day. It leaves mechanics untouched and requires **Apply changes** to save.

Run `npm run test:arena:3d` after building dist-staging and both dry-run Worker bundles in .tmp/worker and .tmp/worker-ai. The default test uses a local provider fixture. Explicit `--staging --generate` uses up to two real generation requests on staging. It creates a temporary creator, builds in Romanian, edits, publishes an unlisted release, opens it in clean phone and desktop contexts and removes the test account. `--full-team` tests a single 5v5 generation. `--review` adds one image review of the synthetic battle and checks that discarding the correction leaves the draft intact.

Pass `--full-team` for a single 5v5 build with ten original heroes and three lanes. Both cases export and reimport the project through **Arena editor → Files** before publishing. The exported modules and browser captures are in `.tmp/arena3d-*`.

## Running a match

New rooms run Arena engine v4 with a 50 ms step (20 Hz). Engine v2 and v3 rooms and their replays retain a 100 ms step (10 Hz). The server simulates all seats, bots, terrain, trades, weather mechanics, damage, deaths and victory. On wire 2 the browser numbers commands and the server acknowledges processed sequence numbers only to the sending socket. The client predicts the local hero's walk and reapplies unconfirmed orders after each packet. This pose is for display only. Corrections within 10 map units blend over 90 ms. Death, a teleport, a stun, a reconnect or a gap of 300 ms resets prediction. Extrapolation is capped at 150 ms. Both 3D and 2D views render the same team-filtered snapshots. Disconnecting hands a seat to a bot. Rejoining uses a fresh one-use ticket for the original player or guest identity. The render seed is shared via the room code and separate from the hidden match RNG. Completed replays and older rooms preserve the rules of their original engine version.

The built-in staging demo uses a reserved game identity with no creator project. Its room codes, search pool and ratings are isolated from user releases. Published games are resolved by release and version. A different release cannot take over an existing room.

After building staging and both Worker bundles, run `npm run test:arena:online` for a browser match with an original Studio export and the Frostveil demo. This uses temporary accounts and an unlisted test release. Run `npm run test:arena:online-load` for one 5v5 with ten guest WebSockets. Both default to Miniflare. Use `-- --staging` explicitly to target staging. Run `npm run test:arena:online-render` to measure rendering separately on a synthetic stream.

- Call `stepArena` at `state.hz ?? HZ` steps per simulated second. `HZ` remains the clock unit of 10 tenths per second. In new rooms `state.tick` advances by 0.5 each step. Replay orders can use half-integer timestamps. Each call mutates the state once. Persist a JSON checkpoint or replay the initial spec, original seed, initial seat choices, per-tick orders and connection changes. The random generator advances during drafting, so keep the original seed separately.
- Hero IDs equal seat numbers. Team 0 occupies seats `0` through `teamSize - 1`. Team 1 occupies the next `teamSize` seats. A seat with no draft pick defaults to bot control. Switch its `bot` flag at the start of a tick for handover.
- Use `viewArena(state, team)` to filter information before computing network changes. Enemy units leave the picture in fog. Look up heroes by ID in filtered views. Treat views as read-only and clone before retaining for later comparisons. Omitting the team requests a full spectator view.
- An attack order follows a visible target. A movement order cancels target lock. Heroes automatically attack enemies in reach when idle. Slots and inventory positions are zero based. Ability cooldowns in catalogs use seconds. Timers on live units use ticks.
- A core is protected while every tower on its side remains intact. Heroes deal reduced structural damage without a nearby allied wave. The first fallen core ends the match. The time limit uses a weighted score favoring remaining core health, towers, takedowns and hero progression. The deterministic random state resolves an exact tie.

## Editing a project

- [spec.ts](spec.ts) validates bounds, allowed keys, IDs, recipes and references. [types.ts](types.ts) contains optional tuning fields and defaults. Edit a copied spec between matches so a running simulation keeps a fixed ruleset.
- [catalog.ts](catalog.ts) supplies 20 heroes and ten equipment upgrade paths with ten tiers each. Custom records with matching IDs override the catalog within a project. New hero IDs must also appear in `spec.heroes` to become selectable. A fourth skill opens at level 3. The hero level cap is 20.
- [world.ts](world.ts) builds a 1,000-unit square with one lane (Mid), two lanes (Top and Bottom) or all three. Use `laneNames(spec)` for the labels in path order. Each side can have one to five heroes, independently of lane count.
- `roads` chooses the route of each lane: `top`, `upper`, `windingTop`, `diagonal`, `winding`, `windingBottom`, `lower`, `bottom` or one to four points. `roadsFit` names the pairs that leave no room for each other and `arrangeRoads` swaps them for a free one. Without it the lanes follow the landscape. `withRoads(spec, roads)` sorts the routes and forgets positions that belonged to the old ones. `fitMap(spec)` does the same after a change of lanes or towers. `rules.towersPerLane` places up to three towers on each side of a lane.
- Use **Map → Move** in the Arena editor or select a native feature in 3D Studio. Cores determine the spawn, healing and shopping areas and every lane endpoint. The towers defend their assigned lanes. Moving a bend changes the path of waves and the river crossing. Each road must cross the river once, and the crossings need room between them. Cores, towers and lane bends can move. The number of each follows the lane layout.
- [mapEdit.ts](mapEdit.ts) exposes `mapObjects(spec)` and `editMap(spec,change)`. Positions in `map.json` use arena units from the northwest corner, with x east and y south. The optional `mapEdits` record stores overrides such as `tower-0-1` for the first team's middle tower on a three-lane map. A tower follows the opening segment of its lane until explicitly moved. Object IDs for trees, rocks, camps and shops include their coordinates and change after a move. Use the new spec for the next edit. Start a new match to use the saved positions. Replays keep their original map.
- `terrain` places custom scenery first. `removed` suppresses default objects at matching coordinates. Compare the result of `arenaMap` with proposed edits to report conflicts to creators. Map generation reserves clear lane and base approaches. Movement uses an obstacle grid with a fallback breadth-first route search. The river slows movement.
- The shared 3D renderer uses [biomes.ts](frostveil/biomes.ts) for terrain, vegetation and lighting. Set `weather` and `timeOfDay` independently. Dynamic weather follows the biome. The `fog` setting controls tactical vision in both solo and online matches.
- [units.ts](units.ts) creates components and updates stats, waves, inventory and XP. [combat.ts](combat.ts) resolves targeting, abilities, projectiles, damage and rewards. [ai.ts](ai.ts) handles local decisions, wave formations, retreat and purchases. [spatial.ts](spatial.ts) derives proximity buckets for larger matches. [simulation.ts](simulation.ts) orders these systems. Keep runtime caches out of saved state and cover new systems with checkpoint parity tests.

## Offline checks

- `npx vitest run src/arena/engine.test.ts src/arena/balance.test.ts` covers the catalog, route safety, visibility, objectives, checkpoint parity, mirrored drafts, timed initiative, economy, bot escapes and late waves.
- `npx vitest run server/staging/arena.test.ts` covers local matchmaking, fog-filtered updates, replays and full 4v4 and 5v5 WebSocket rooms. `node src/arena/ui/rating-browser.mjs` checks the client with simulated network responses in Chromium and WebKit.
- `node src/arena/frostveil/biomes-browser.mjs` renders all five 3D environments in Chromium and verifies WebGL resource cleanup.
- `node src/arena/performance.mjs` measures normal 5v5 and artificially stacked waves. It reports local CPU latency for simulation and team views separately. The timings exclude rendering, persistence and network transport.
- `node src/arena/performance.mjs --balance` adds 50 pairs of matches with the default roster. Use the Studio balance worker to evaluate a specific project.

## Performance measurements

### Version 0.1.69 online measurements

See the [20 Hz report](../../Frostveil/Performance-41.md) for prediction, reconciliation and throughput tests, including the comparison with 10 Hz.

### Version 0.1.68 online measurements

See [hardware and multiplayer results](../../Frostveil/Performance-40.md) for the matched WebGL2 test on an RTX 3060 Laptop GPU, ten concurrent renderers and multi-room staging measurements. The following numbers describe the older build.

### Version 0.1.67 online sample

One private Frostveil room on Cloudflare staging had ten guest WebSocket clients on one test machine. The clients submitted 332 commands, exercised shop purchases, a shield, tree removal, bot takeover, reconnect and fog checks. The steady 16.01 second window recorded 1,600 updates with zero missing ticks. These measurements apply to one test location and one room.

| Metric | Result |
| --- | ---: |
| Slowest client update rate | 9.99 Hz |
| Update interval p50 / p95 | 99.6 / 105.4 ms |
| WebSocket ping p50 / p95 | 25.8 / 31.2 ms |
| Reconnect | 288.9 ms |
| Mean received application payload per player | 15.17 KiB/s |

The separate Chromium rendering benchmark uses local simulated server snapshots and Low graphics on SwiftShader. It measured 13.66 FPS at 1280×720 and 17.61 FPS at 390×844. That test did not measure physical GPUs, multi-region latency or simultaneous rooms.

Two rendered guest sessions on opposite teams played in Frostveil and in an unlisted copy of the generated Ember Crown export. The Frostveil spectator joined with a delayed view. Multiple simultaneous software-rendered sessions on one computer showed occasional client ping readings above 500 ms. Those readings include browser scheduling under load. Use the in-match 2D switch on constrained devices. The [network sample](../../Frostveil/Online-performance.json) measures WebSockets separately. For local guest matchmaking and simulated WebGL context loss run `npm run test:arena:online -- --local-quick`.

### Earlier solo rendering sample

For release 38 the standalone renderer was measured with Playwright Chromium, WebGL 2 via SwiftShader, Low quality, reduced motion, fixed seed 74 and a 48-frame sample following warm-up. The old build used fixed resolution. The new renderer adapts internal resolution while the interface keeps its original size. The 390×844 viewport simulates phone dimensions. These numbers do not establish device performance.

| Viewport and scene | Mean FPS | p95 frame interval | Final resolution scale |
| --- | ---: | ---: | ---: |
| 1280×720 previous opening | 10.20 | 112.1 ms | fixed |
| 1280×720 new opening | 14.22 | 96.7 ms | 0.55 |
| 1280×720 mid lane after tick 145 | 18.37 | 59.5 ms | 0.55 |
| 390×844 previous opening | 15.55 | 67.3 ms | fixed |
| 390×844 new opening | 19.97 | 60.9 ms | 0.63 |
| 390×844 mid lane after tick 145 | 22.04 | 50.3 ms | 0.55 |

Run `node scripts/build-frostveil.mjs`, then `node scripts/arena-graphics-benchmark.mjs` and repeat with `--combat`. Use `--baseline` with an older standalone copy at `.tmp/frostveil-before38.html`. The comparison measures the full adaptive experience. A graphic quality or frame-rate guarantee still requires physical device tests. WebGPU is optional for the final pass on Ultra. The scene uses WebGL 2.

On the same machine `node src/arena/performance.mjs` measured the shared simulation separately. A 5v5 run reached 59 units over 2,400 ticks with a 0.81 ms p99 step and 0.55 ms p99 for both team views. The stress run reached 262 units over 2,234 ticks with a 1.44 ms p99 step and 2.25 ms p99 for both views.

### Earlier simulation sample

Each scenario ran 2,400 ticks on the development machine. The two-view measurement includes visibility filtering for both teams. These older offline measurements used a 100 ms tick interval.

| Scenario | Peak units | Median step | p99 step | p99 both team views |
| --- | ---: | ---: | ---: | ---: |
| 5v5 bot game | 60 | 0.203 ms | 1.469 ms | 0.846 ms |
| Synthetic stacked waves | 262 | 0.677 ms | 6.999 ms | 8.079 ms |

The timing sample was collected while two other bot evaluations were running. Use the [paired balance report](BALANCE.md) for reproducible comparisons between drafts.

### Scope and limitations

The Arena runtime is specialized for two-team lane battles. Creator modules combine existing movement, targeting, combat and economy rules. Adding another skill behavior, a new objective or a different topology requires an engine update. Existing Creative and Classic game types keep their own runtimes.

Sight uses allied vision radii. Advanced solo matches also check line of sight through trees and rocks. Mobile units can overlap during combat. Navigation reserves passable lanes and uses a coarse grid for detours. Bots follow role and lane heuristics and may miss strategies a human would use.

The benchmark tests one local simulation at a time. It cannot establish the number of simultaneous networked matches, available server CPU, browser frame rate, bandwidth or regional latency. Test these separately on the deployment target.
