# Jotcade Creative modules and hybrid games

## Try a combined game

Open **Duskline Outpost** in Studio. Drive the rover north to connect the relay. Get out next to the blue crystals. Mine three and use them to power the beacon. Stay near it and fire at both waves of raiders. The project is an editable [Creative 3D program](../src/creative/free/expeditionDrive.ts) using the same APIs available to the generator. You can change its modules independently.

| Action | Keyboard | Touch |
| --- | --- | --- |
| Board or exit the rover | E | B |
| Move, steer, accelerate | WASD or arrows | Direction pad |
| Gather or shoot | Space or F | A |
| Power the beacon | Q | C |

The rover uses swept planar collisions. On foot, this example constrains movement to the arena limits. Scenery inside the arena is decorative. Combat uses automatic targeting and a cooldown. A fresh run with B for one tick, Up for 35, B for one, A for 27, C for one and then held A wins with 990 points. Doing nothing after building loses.

## Mechanics in Creative 2D and 3D

Use plain state records. These calls work in `init` and `update`. Only `dayPhase` also works during drawing. Each player's input must be routed to the right actor by the game. These functions run in the existing deterministic interpreter and count toward its work limits.

| Call | Behavior |
| --- | --- |
| `boardVehicle(p,car,reach)` | Use distinct nonempty string IDs on `p.id` and `car.id`. A living on-foot player can board a free vehicle in range. Sets `p.vehicle` and `car.pilot`. |
| `pilotVehicle(p,car,throttle,steer,speed,walls)` | Only the current rider can drive. Use signed inputs from −1 to 1 and a positive top speed per second. Zero yaw heads up or toward negative Z. Both positions follow the car. A collision sets `car.hit` and stops the car. |
| `leaveVehicle(p,car,walls)` | Checks the right, left, forward-axis positive and forward-axis negative sides in order. Returns false and keeps the seat occupied if all four are blocked. |
| `harvestNode(p,node,bag,'ore',1,3,12)` | Collect one ore from `node.stock` within three units. A site-wide 12-tick cooldown prevents duplicate collection. Requires an on-foot player. |
| `fortify(p,base,bag,{ore:3},4,5)` | Spend three ore to repair up to four health within five units. Initialize `hp` and `maxHp`. A base can be built from zero. An out-of-range, unaffordable or full-health attempt spends nothing. |
| `dayPhase(900)` | Return dawn, day, dusk or night over a repeating 900-tick day. |
| `advanceTurn(turn,seat,players,actions)` | Start with `turn={}`. Allows only the active zero-based seat. Each successful call spends one action and advances `turn.seat` when `turn.left` reaches zero. `turn.round` counts completed rotations from round one. Use for hot-seat, computer rivals or a game with its own network input mapping. |

Use `x,y,w,h` minimum corners for 2D cars and walls. For a 3D ground plane use `x,y,z,w,d` for the car and `x,z,w,d` for walls. Set rider `w,h` or `w,d` for exit clearance, otherwise the rider occupies a tiny point. These checks use fixed, axis-aligned footprints regardless of yaw. Board range is measured between actor positions. Game scripts decide when to draw or hide the rider. Use the separate rigid-body tools for full suspension or tumbling.

## Build and share a plugin

In a programmable Creative project open **Project files → Reusable modules**. Select **Score streak** and **Review hooks**. Inspect its functions and choose **Install & connect**. Two increases to the player's score less than three seconds apart show a streak meter. Check your preview before saving.

A module is a group of named functions in the [Creative language](../src/creative/free/README.md). It has no direct access to the DOM, network or timers. Declare optional hook comments in the file to expose zero-argument functions to the installer.

```js
// @jotcade-hook init resetMarker
// @jotcade-hook update markAction
// @jotcade-hook draw drawMarker
function resetMarker(){s.lastAction=-90}
function markAction(){if(i.pressA)s.lastAction=tick}
function drawMarker(){
  if(tick-s.lastAction<15)text('Action',480,66,20,'#78ffee','center')
}
```

**Add functions only** leaves the core scripts untouched. **Install & connect** appends calls to the ends of the selected scripts in file order. An early return can skip a hook. Use the source editor to change ordering. Removing a module removes its unchanged installer calls. Manual calls and edited wiring must be removed by hand. Existing code with a conflicting filename is never overwritten.

**Export pack** bundles all helper files. The export button beside one file includes only that file and its module dependencies. **Import pack** accepts UTF-8 JSON up to 260 KiB. The envelope consists of `kind` set to `jotcade.modules`, numeric `version` set to 1 and a `files` array of `{id,source}` records. Use 1–32 files with lowercase identifiers starting with a letter, up to 24 characters. Core scripts, title and project memory are outside the envelope. Keep each helper independent of locals declared in core scripts. Document any required state or resources in comments. Review any code before connecting it.

The pack compiler checks the declarations and allowed operations. The project must still pass its own combined source, startup and simulation checks. These checks cannot establish that arbitrary game-specific assumptions hold in every level. Test controls, HUD placement and endings after installation.

To sell original functions, publish the intended version and choose **Logic modules** in the existing [Marketplace](marketplace-31-32.md). New pack listings must compile with the files included in the offer. **My purchases** uses the same installer. Original licenses, attribution and refund handling still apply. Only share code you own or have permission to share.

## AI edits and regression checks

The AI can replace selected top-level functions by starting the returned module source with `// @jotcade-patch` on its own line. Names and argument counts are checked. Untouched functions and file comments remain byte-for-byte unchanged. The resulting program must pass the normal compiler and checks. This protocol applies to module edits. Adding or removing a function still uses a complete module replacement.

Run from the repository root.

```sh
node node_modules/vitest/vitest.mjs run src/creative/free/expeditionDrive.test.ts src/creative/free/moduleSdk.test.ts src/creative/free/mechanics.test.ts server/creative.test.ts server/staging/games.test.ts
node src/creative/free/mechanics-performance.mjs
node src/creative/free/sdk-browser.mjs
node src/creative/free/duskline-browser.mjs
```

The benchmark counts CPU simulation, draw command construction and deterministic replay. The two browser scripts test local Chromium at selected widths. Duskline samples WebGL frames with synthetic controls. They do not establish device frame rates or paid provider reliability.
